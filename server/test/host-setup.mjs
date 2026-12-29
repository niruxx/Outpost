import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { once } from 'node:events';
const root = await fs.mkdtemp(path.join(os.tmpdir(), 'outpost-host-setup-'));
process.env.OUTPOST_DATA_DIR = root;
const setup = await import('../dist/services/hostSetupService.js');
const { db } = await import('../dist/db/db.js');
const users = await import('../dist/services/userService.js');
const { createToken } = await import('../dist/auth/tokens.js');
const { javaRouter } = await import('../dist/routes/java.routes.js');
let server;
try {
  for (const [release, expected] of [["ID=ubuntu\nID_LIKE=debian\n", 'debian'], ['ID=fedora\n', 'fedora'], ['ID=rocky\nID_LIKE="rhel centos fedora"\n', 'fedora'], ['ID=endeavouros\nID_LIKE=arch\n', 'arch'], ['ID=unknown\n', 'other']]) assert.equal(setup.linuxFamily(release), expected);
  const java = '/usr/lib/jvm/java-21-openjdk/bin/java'; const calls = [];
  const run = async (command, privileged = false) => { calls.push({ command, privileged }); if (command.args[0] === '--list') return java; if (command.args[0] === '--display') return `java - status is auto.\n${java} - family java-21-openjdk priority 2100\n  slave javac: /not-a-choice`; if (command.args[0] === 'status') return 'Available Java environments:\n java-21-openjdk (default)\n java-8-openjdk/jre'; if (command.args[0] === 'get') return 'java-21-openjdk'; return ''; };
  assert.deepEqual((await setup.systemJava('debian', run)).choices, [java]);
  await setup.setSystemJava(java, 'debian', run); assert.deepEqual(calls.at(-1), { command: { file: '/usr/bin/update-alternatives', args: ['--set', 'java', java] }, privileged: true });
  await setup.setSystemJava(java, 'fedora', run); assert.equal(path.basename(calls.at(-1).command.file), 'alternatives'); assert.equal(calls.at(-1).privileged, true);
  assert.deepEqual((await setup.systemJava('arch', run)).choices, ['java-21-openjdk', 'java-8-openjdk/jre']);
  await setup.setSystemJava('java-8-openjdk/jre', 'arch', run); assert.deepEqual(calls.at(-1).command.args, ['set', 'java-8-openjdk/jre']);
  const before = calls.filter(c => c.privileged).length;
  await assert.rejects(setup.setSystemJava('/tmp/unregistered-java', 'debian', run), { status: 400 });
  await assert.rejects(setup.setSystemJava('../../bad', 'arch', run), { status: 400 });
  assert.equal(calls.filter(c => c.privileged).length, before);
  assert.equal((await setup.systemJava('other', run)).supported, false);

  const admin = users.createUser('setup-owner', 'test-password', 'admin'), viewer = users.createUser('setup-viewer', 'test-password', 'viewer');
  const adminToken = createToken(admin.id, admin.username, admin.role), viewerToken = createToken(viewer.id, viewer.username, viewer.role);
  const app = express(); app.use(express.json()); app.use('/api/java', javaRouter); app.use((err, _req, res, _next) => res.status(err.status ?? 500).json({ error: err.message }));
  server = app.listen(0, '127.0.0.1'); await once(server, 'listening'); const base = `http://127.0.0.1:${server.address().port}/api`;
  const request = (route, token, method = 'GET', body) => fetch(base + route, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  assert.equal((await request('/java/system-default', viewerToken, 'PUT', { choice: java })).status, 403);
  users.updateUserRole(admin.id, 'viewer');
  assert.equal((await request('/java/system-default', adminToken, 'PUT', { choice: java })).status, 403);
  console.log('Distro/default-Java command selection, registered-choice enforcement and current-admin authorization passed; no host packages/defaults changed');
} finally { if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); } db.close(); await fs.rm(root, { recursive: true, force: true }); }
