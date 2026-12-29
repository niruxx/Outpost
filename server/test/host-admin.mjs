// Host administration regression test: settings, TLS, metrics history and administration of linked hosts. Uses an isolated database and recorded tool
// output, so it runs on any OS without changing the host.
//   npm run build && node server/test/host-admin.mjs
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import express from 'express';

const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'outpost-host-admin-'));
process.env.OUTPOST_DATA_DIR = path.join(dir, 'data');
const source = process.env.OUTPOST_TEST_SOURCE === '1';
const ext = source ? 'ts' : 'js';
const load = (file) => import(new URL(`../${source ? 'src' : 'dist'}/${file}.${ext}`, import.meta.url));
const { db } = await load('db/db');
const users = await load('services/userService');
const { createToken } = await load('auth/tokens');
const { createKey } = await load('services/apiKeyService');
const { requireAuth, requireRole } = await load('auth/middleware');
const set = await load('services/hostSettingsOps');
const setSvc = await load('services/hostSettingsService');
const sec = await load('services/hostTlsOps');
const tls = await load('services/tlsService');
const metrics = await load('services/hostMetricsHistoryService');
const jobs = await load('services/hostJobs');
const hostFiles = await load('services/adminModeService');
const nodes = await load('services/nodeService');
const { setSetting } = await load('services/systemSettingsService');
const { hostAdminApi, hostLocalOnly, localHostContext, REMOTE_ADMIN_SETTING } = await load('routes/hostAdmin.routes');
const { remoteHostRouter } = await load('routes/remoteHost.routes');
const { nodeLinkRouter } = await load('routes/nodeLink.routes');
let server;
try {
  // --- settings ---
  assert.equal(set.assertHostname('game-01.example.com'), 'game-01.example.com');
  for (const bad of ['-bad', 'a_b', 'a..b', 'x'.repeat(64)]) assert.throws(() => set.assertHostname(bad), { status: 400 }, bad);
  assert.deepEqual(set.assertNtpServers(['time.cloudflare.com', '192.168.1.1', '2001:db8::1']), ['time.cloudflare.com', '192.168.1.1', '2001:db8::1']);
  assert.throws(() => set.assertNtpServers(['time.example.com; rm -rf /']), { status: 400 });
  assert.throws(() => set.assertTimezone('../../etc/passwd'), { status: 400 });
  assert.equal(set.chronySourceDir('pool 2.pool.ntp.org iburst\nsourcedir /etc/chrony/sources.d\n'), '/etc/chrony/sources.d');
  const tuned = setSvc.parseTunedList('Available profiles:\n- balanced                    - General non-specialized tuned profile\n- throughput-performance      - Broadly applicable tuning\nCurrent active profile: balanced\n');
  assert.deepEqual(tuned, { profiles: [{ name: 'balanced', description: 'General non-specialized tuned profile' }, { name: 'throughput-performance', description: 'Broadly applicable tuning' }], active: 'balanced' });
  assert.equal(setSvc.parseTunedList('Current active profile: No current active profile.').active, null);
  const sched = setSvc.parseScheduledShutdown('USEC=1700000000000000\nWARN_WALL=1\nMODE=reboot\nWALL_MESSAGE=Maintenance\n');
  assert.deepEqual(sched, { at: new Date(1700000000000).toISOString(), mode: 'reboot', message: 'Maintenance' });
  assert.equal(setSvc.parseScheduledShutdown(''), null);
  assert.deepEqual(setSvc.parseKeyValues('Timezone=Europe/Berlin\nNTP=yes\nPRETTY_NAME="Debian GNU/Linux 13"\n'), { Timezone: 'Europe/Berlin', NTP: 'yes', PRETTY_NAME: 'Debian GNU/Linux 13' });

  // --- certbot deploy hook ---
  assert.match(sec.deployHook('/var/lib/outpost/tls', 'outpost'), /install -D -m 600 -o outpost "\$RENEWED_LINEAGE\/privkey.pem" \/var\/lib\/outpost\/tls\/key.pem/);
  assert.throws(() => sec.deployHook('/tmp/x; rm -rf /', 'outpost'), { status: 400 });
  assert.throws(() => sec.deployHook('/tmp/x', 'root;id'), { status: 400 });

  // --- panel TLS ---
  assert.throws(() => tls.validatePair('nope', 'nope'), /certificate isn’t valid/);
  const openssl = spawnSync('openssl', ['version'], { encoding: 'utf8' });
  if (openssl.status === 0) {
    const info = await tls.generateSelfSigned(['panel.test']);
    assert.ok(info.names.includes('panel.test'));
    assert.equal(info.selfSigned, true);
    assert.ok(info.daysLeft > 800);
    const status = tls.tlsStatus();
    assert.equal(status.source, 'self-signed');
    assert.equal(status.enabled, false);
    const cert = await fs.readFile(path.join(tls.TLS_DIR, 'cert.pem'), 'utf8');
    const key = await fs.readFile(path.join(tls.TLS_DIR, 'key.pem'), 'utf8');
    assert.equal(tls.validatePair(cert, key).fingerprint, info.fingerprint);
    const otherKey = (await import('node:crypto')).generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey.export({ type: 'pkcs8', format: 'pem' });
    assert.throws(() => tls.validatePair(cert, otherKey), /doesn’t match/);
    console.log('TLS with openssl: ok');
  } else {
    console.log('TLS with openssl: skipped (openssl not found)');
  }
  assert.throws(() => tls.setTlsOptions({ port: 70000 }), { status: 400 });

  // --- metrics history ---
  assert.deepEqual(metrics.parseIoStat('8:0 rbytes=100 wbytes=50 rios=1\n8:16 rbytes=10 wbytes=5\n'), { read: 110, write: 55 });
  assert.equal(metrics.parseCpuStat('usage_usec 123456\nuser_usec 1\n'), 123456);
  const cg = path.join(dir, 'cgroup');
  await fs.mkdir(path.join(cg, 'system.slice', 'nginx.service'), { recursive: true });
  await fs.writeFile(path.join(cg, 'cgroup.controllers'), 'cpu io memory\n');
  await fs.writeFile(path.join(cg, 'system.slice', 'nginx.service', 'cpu.stat'), 'usage_usec 5000000\n');
  await fs.writeFile(path.join(cg, 'system.slice', 'nginx.service', 'memory.current'), '10485760\n');
  await fs.writeFile(path.join(cg, 'system.slice', 'nginx.service', 'io.stat'), '8:0 rbytes=1 wbytes=2\n');
  assert.deepEqual(metrics.readServiceCgroups(cg).get('nginx.service'), { cpuUsec: 5000000, memBytes: 10485760, ioRead: 1, ioWrite: 2 });
  const rows = Array.from({ length: 120 }, (_, i) => ({ at: i * 60_000, cpu: i === 100 ? 95 : 5 + (i % 3) }));
  const ds = metrics.downsample(rows, 0, 120 * 60_000, ['cpu']);
  assert.equal(ds.length, 120);
  assert.deepEqual(metrics.anomalies(ds, 'cpu', 20), [100 * 60_000]);
  const [detail] = metrics.anomalyDetails(ds, 'cpu', 20);
  assert.equal(detail.at, 100 * 60_000);
  assert.equal(detail.value, 95);
  assert.equal(detail.samples, 120);
  assert.ok(detail.value > detail.threshold && detail.standardDeviations > 3);
  assert.ok(Math.abs(detail.threshold - (detail.mean + 3 * (detail.value - detail.mean) / detail.standardDeviations)) < 1e-8);
  assert.deepEqual(metrics.anomalyDetails(ds, 'cpu', 100), [], 'minimum threshold suppresses small spikes');
  assert.deepEqual(metrics.anomalyDetails(Array.from({ length: 30 }, (_, at) => ({ at, cpu: 5 })), 'cpu'), [], 'constant values are not unusual');
  assert.deepEqual(metrics.anomalies(ds.slice(0, 20), 'cpu'), [], 'too few points to judge');
  assert.ok(metrics.downsample(Array.from({ length: 2000 }, (_, i) => ({ at: i * 60_000, cpu: 1 })), 0, 2000 * 60_000, ['cpu']).length <= 360);
  const history = metrics.metricsHistory('1h');
  assert.equal(history.range, '1h');
  assert.ok(Array.isArray(history.host));

  // --- generic host jobs ---
  const j = jobs.startHostJob('t', 'Test', 'tester', async (p) => { p('hello\n'); return { file: 'x' }; });
  assert.throws(() => jobs.startHostJob('t', 'Again', 'tester', async () => 1), { status: 409 });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(jobs.getHostJob('t').state, 'succeeded');
  assert.deepEqual(jobs.getHostJob('t').result, { file: 'x' });
  assert.equal(j.output, 'hello\n');

  // --- the helper validates every new operation before running anything ---
  const helperPath = fileURLToPath(new URL(`../${source ? 'src' : 'dist'}/services/adminModeHelper.${ext}`, import.meta.url));
  const helper = spawn(process.execPath, [...process.execArgv, helperPath], { stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = readline.createInterface({ input: helper.stdout });
  const replies = [];
  const waiters = [];
  lines.on('line', (line) => (waiters.length ? waiters.shift()(JSON.parse(line)) : replies.push(JSON.parse(line))));
  const next = () => (replies.length ? Promise.resolve(replies.shift()) : new Promise((resolve) => waiters.push(resolve)));
  assert.equal((await next()).ready, true);
  const cases = [
    ['settings.hostname', { hostname: '-x' }],
    ['settings.ntpServers', { servers: ['$(id)'] }],
    ['power.schedule', { action: 'explode' }],
    ['tuned.profile', { profile: '../x' }],
    ['tls.certbot', { domain: 'localhost', email: 'a@b.c', targetDir: '/tmp', owner: 'x' }],
  ];
  for (const [i, [op, args]] of cases.entries()) {
    helper.stdin.write(`${JSON.stringify({ id: i + 1, op, args })}\n`);
    const r = await next();
    assert.equal(r.ok, false, op);
    assert.ok(r.status === 400 || r.status === 409, `${op} → ${r.status} ${r.error}`);
  }
  // Operations that aren't on the list, including the removed host tools, are refused.
  for (const op of ['__proto__', 'unit.action', 'pkg.run', 'account.create', 'net.apply', 'list']) {
    helper.stdin.write(`${JSON.stringify({ id: 99, op, args: {} })}\n`);
    assert.equal((await next()).error, 'Unknown operation', op);
  }
  helper.stdin.end();
  assert.equal(await new Promise((resolve) => helper.once('exit', resolve)), 0);

  // --- routes: local, node link and the proxy to a linked host ---
  const admin = users.createUser('host-admin', 'test-password-123', 'admin');
  const viewer = users.createUser('host-viewer', 'test-password-123', 'viewer');
  const adminToken = createToken(admin.id, admin.username, 'admin');
  const viewerToken = createToken(viewer.id, viewer.username, 'viewer');
  const app = express();
  app.use(express.json());
  app.use('/api/host', requireAuth, requireRole('admin'), localHostContext, hostLocalOnly, hostAdminApi);
  app.use('/api/remote-host', requireAuth, requireRole('admin'), localHostContext, remoteHostRouter);
  app.use('/api/node-link', nodeLinkRouter);
  app.use((error, _req, res, _next) => res.status(error.status ?? 500).json({ error: error.message }));
  server = http.createServer(app);
  server.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const req = (route, token, init = {}) => fetch(origin + route, { ...init, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json', ...(init.headers ?? {}) } });

  assert.equal((await req('/api/host/settings')).status, 401);
  assert.equal((await req('/api/host/settings', viewerToken)).status, 403);
  for (const route of ['/api/host/settings', '/api/host/metrics?range=24h', '/api/host/tls', '/api/host/admin-mode']) {
    const r = await req(route, adminToken);
    assert.equal(r.status, 200, `${route}: ${await r.clone().text()}`);
  }
  const privileged = hostFiles.adminModeStatus(adminToken).admin.alwaysOn;
  if (!privileged && process.platform === 'linux') {
    for (const [route, body] of [['/api/host/settings/hostname', { hostname: 'x' }], ['/api/host/settings/power', { action: 'reboot', delayMinutes: 60 }], ['/api/host/tls/acme', { domain: 'panel.example.com', email: 'a@example.com' }]]) {
      const r = await req(route, adminToken, { method: 'POST', body: JSON.stringify(body) });
      assert.ok([403, 409].includes(r.status), `${route} without Admin Mode → ${r.status}`);
    }
  }
  const apiKey = createKey(admin.id, { name: 'Not a host admin login', readOnly: false }).key;
  assert.equal((await req('/api/host/settings', apiKey)).status, 403);
  for (const gone of ['services', 'packages', 'accounts', 'network', 'security', 'diagnostics']) assert.equal((await req(`/api/host/${gone}`, adminToken)).status, 404, gone);

  // Remote administration is off by default.
  assert.deepEqual(await (await req('/api/host/remote-access', adminToken)).json(), { enabled: false });
  const key = nodes.getLocalNodeKey();
  const nodeHeaders = { 'x-outpost-node-key': key, 'x-outpost-host-session': 'a'.repeat(43), 'x-outpost-acting-user': 'alice', 'x-outpost-origin': 'central' };
  assert.equal((await req('/api/node-link/host/admin-mode', null, { headers: { 'x-outpost-host-session': 'a'.repeat(43) } })).status, 401);
  assert.equal((await req('/api/node-link/host/admin-mode', null, { headers: nodeHeaders })).status, 403);
  assert.equal((await req('/api/host/remote-access', adminToken, { method: 'PUT', body: JSON.stringify({ enabled: true }) })).status, 200);
  const remoteStatus = await (await req('/api/node-link/host/admin-mode', null, { headers: nodeHeaders })).json();
  assert.equal(remoteStatus.remote, true);
  assert.equal((await req('/api/node-link/host/admin-mode', null, { headers: { ...nodeHeaders, 'x-outpost-host-session': 'short' } })).status, 400);
  // The local-only switch isn't reachable over the node link.
  assert.equal((await req('/api/node-link/host/remote-access', null, { headers: nodeHeaders, method: 'PUT', body: '{"enabled":false}' })).status, 404);

  // Proxy: register this same panel as a linked node and go through /api/remote-host.
  const { node } = await nodes.addNode('loopback', origin, key);
  const proxied = await req(`/api/remote-host/${node.id}/admin-mode?token=${adminToken}`, adminToken);
  assert.equal(proxied.status, 200);
  assert.equal((await proxied.json()).remote, true);
  assert.equal((await req(`/api/remote-host/${node.id}/settings`, adminToken)).status, 200);
  assert.equal((await req(`/api/remote-host/${node.id}/settings`, viewerToken)).status, 403);
  assert.equal((await req(`/api/remote-host/nope/settings`, adminToken)).status, 404);
  setSetting(REMOTE_ADMIN_SETTING, '0');
  assert.equal((await req(`/api/remote-host/${node.id}/settings`, adminToken)).status, 403);
  // A rejected node key must not sign the browser out (401 would).
  db.prepare('UPDATE nodes SET api_key = ? WHERE id = ?').run('mcn_wrong', node.id);
  assert.equal((await req(`/api/remote-host/${node.id}/settings`, adminToken)).status, 502);
  const audited = db.prepare("SELECT action FROM audit_log WHERE action LIKE 'host.remote%'").all().map((r) => r.action);
  assert.ok(audited.includes('host.remote.allow'));

  console.log('host-admin: ok');
} finally {
  hostFiles.stopAdminModeSessions();
  tls.stopTls();
  server?.close();
  db.close?.();
  await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
}
