import assert from 'node:assert/strict';
import express from 'express';
import path from 'node:path';
import { once } from 'node:events';
import { runBrowser } from './browserHarness.mjs';
const app = express(); app.use(express.json());
const user = { id: 'browser-owner', username: 'owner', role: 'admin' }; let defaultJava = '/usr/lib/jvm/java-17/bin/java';
const info = { hostname: 'Fixture host', platform: 'linux', cpus: 8, totalMemoryMb: 65536, freeMemoryMb: 50000, reservedMemoryMb: 1024 };
app.get('/api/auth/status', (_req, res) => res.json({ setupRequired: false }));
app.get('/api/auth/me', (_req, res) => res.json({ user }));
app.get('/api/system', (_req, res) => res.status(503).json({ error: 'No host inventory in fixture' }));
app.get('/api/operations/fleet', (_req, res) => res.json({ nodes: [{ id: 'local', name: 'This host', url: '', policy: { enabled: true, reserveMemoryMb: 1024, maxInstances: 0, tags: ['games'] }, error: null, inventory: { info, servers: [], pools: [] } }], placements: [] }));
app.get('/api/operations/allocations/details', (_req, res) => res.json({ pools: [] }));
app.get('/api/operations/steam', (_req, res) => res.json({ accounts: [{ id: 'steam-fixture', username: 'Saved Steam user' }] }));
app.get('/api/operations/curseforge', (_req, res) => res.json({ packs: [{ id: 123, title: 'Fixture CurseForge pack', description: 'A test modpack' }] }));
const javaState = () => ({ supported: true, family: 'debian', current: defaultJava, choices: ['/usr/lib/jvm/java-17/bin/java', '/usr/lib/jvm/java-21/bin/java'], error: null });
app.get('/api/java/system-default', (_req, res) => res.json(javaState()));
app.put('/api/java/system-default', (req, res) => { assert.equal(req.body.choice, '/usr/lib/jvm/java-21/bin/java'); defaultJava = req.body.choice; res.json(javaState()); });
app.get('/api/java', (_req, res) => res.json({ runtimes: [], available: [], lts: [], jobs: [] }));
app.get('/api/servers', (_req, res) => res.json({ servers: [] }));
app.use('/api', (_req, res) => res.status(503).json({ error: 'Outside browser fixture scope' }));
app.use(express.static(path.resolve('web/dist'))); app.get('*', (_req, res) => res.sendFile(path.resolve('web/dist/index.html')));
const server = app.listen(0, '127.0.0.1'); await once(server, 'listening'); const origin = `http://127.0.0.1:${server.address().port}`;
try {
  await runBrowser(origin, async ({ evaluate, navigate, text, click, until, viewport }) => {
    await viewport(480, 900);
    const section = label => evaluate(`[...document.querySelectorAll('.ui-section-nav button')].find(e => e.textContent.trim().startsWith(${JSON.stringify(label)})).click()`);
    await navigate('/'); await text('Your instances');
    await evaluate("document.querySelector('button[aria-label=\"More\"]').click()");
    await text('Settings');
    assert.equal(await evaluate("!!document.querySelector('a[href=\"/docker\"], a[href=\"/libvirt\"], a[href=\"/firewall\"]')"), false);
    // HTTP LAN origins do not expose randomUUID. Exercise sidebar navigation in that environment.
    await evaluate("Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true })");
    // On a phone Settings and Operations open on a list of sections; each section is its own page.
    await click('Settings'); await text('Appearance'); await section('Appearance'); await text('System');
    await click('Operations'); await text('Host fleet'); await section('Host fleet'); await text('Provision an instance'); await text('Fixture host');
    assert.equal(await evaluate('location.pathname'), '/configuration/operations');
    await click('Start a different request'); await text('New request ID selected.');
    await section('IP / port pools'); await text('Local IP / port pools');
    await section('My Steam accounts'); await text('Saved Steam user');
    await section('CurseForge modpacks'); await text('Install a CurseForge server modpack'); await click('Search'); await text('Fixture CurseForge pack');
    await navigate('/operations'); await text('Host fleet'); await section('Host fleet'); await text('Provision an instance');
    assert.equal(await evaluate('location.pathname'), '/configuration/operations');
    await click('Settings'); await section('Host & runtimes'); await text('Default Java environment');
    await until(() => evaluate("[...document.querySelectorAll('select')].some(e => e.closest('label')?.textContent.includes('Installed system Java'))"), 'system Java choices loaded');
    await evaluate(`const select = [...document.querySelectorAll('select')].find(e => e.closest('label')?.textContent.includes('Installed system Java')); select.value = '/usr/lib/jvm/java-21/bin/java'; select.dispatchEvent(new Event('change', { bubbles: true }));`);
    await click('Set system default'); await text('Change the host’s default Java?'); await click('Confirm');
    await until(() => defaultJava.endsWith('java-21/bin/java'), 'system Java submission');
  });
  console.log('Browser operations tabs, Steam/CurseForge UI and system Java selection passed with simulated services');
} finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
