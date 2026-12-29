import os from 'node:os';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { asyncHandler, HttpError } from '../utils/asyncHandler.js';
import { logAudit } from '../services/userService.js';
import { getSetting, setSetting } from '../services/systemSettingsService.js';
import { adminModeStatus, disableAdminMode, enableAdminMode, hostAdminIdentity, isAdminModeActive, runHostSystemOp } from '../services/adminModeService.js';
import { hostOverview, listTimezones } from '../services/hostSettingsService.js';
import { TLS_DIR, generateSelfSigned, markAcme, saveCustomCertificate, setTlsOptions, applyTlsSettings, tlsStatus } from '../services/tlsService.js';
import { getHostJob, startHostJob } from '../services/hostJobs.js';
import { RANGES, metricsHistory } from '../services/hostMetricsHistoryService.js';

/**
 * The Host section: overview & settings, metrics and the
 * panel's HTTPS certificate.
 *
 * The same router serves two callers:
 *  - this panel's administrators (mounted at /api/host behind a normal sign-in; no API keys);
 *  - a linked Outpost panel administering this host (mounted under /api/node-link/host behind the
 *    node key, and only when "Allow linked panels to administer this host" is on).
 * Reads run as the Outpost service account. Every change needs Admin Mode for the caller's session
 * and is audited.
 */

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      hostCtx?: HostContext;
    }
  }
}

export interface HostContext {
  /** Admin Mode is keyed by this (a browser session, or a remote panel's session id). */
  token: string;
  actorId: string | null;
  actorName: string;
  identity: { id: string; username: string };
  remote: boolean;
}

export const REMOTE_ADMIN_SETTING = 'remote_host_admin';

function bearer(req: Request): string {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) return header.slice(7);
  return typeof req.query.token === 'string' ? req.query.token : '';
}

/** For this panel's own administrators (after requireAuth + requireRole('admin')). */
export function localHostContext(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = bearer(req);
    const identity = hostAdminIdentity(token); // real sign-in only: API keys are refused
    req.hostCtx = { token, actorId: req.auth!.sub, actorName: req.auth!.username, identity: { id: identity.id, username: identity.username }, remote: false };
    next();
  } catch (error) {
    next(error);
  }
}

/** For a linked panel (after requireNodeKey). */
export function remoteHostContext(req: Request, _res: Response, next: NextFunction) {
  try {
    if (getSetting(REMOTE_ADMIN_SETTING) !== '1') throw new HttpError(403, `${os.hostname()} doesn’t allow linked panels to administer it. Turn it on under Settings → Nodes & integrations on that host.`);
    const session = req.headers['x-outpost-host-session'];
    const user = req.headers['x-outpost-acting-user'];
    const origin = req.headers['x-outpost-origin'];
    if (typeof session !== 'string' || !/^[A-Za-z0-9_-]{20,128}$/.test(session)) throw new HttpError(400, 'Missing host session');
    const who = `${typeof user === 'string' ? user.replace(/[^\w.@-]/g, '').slice(0, 64) : 'unknown'}@${typeof origin === 'string' ? origin.replace(/[^\w.-]/g, '').slice(0, 64) : 'linked-panel'}`;
    req.hostCtx = { token: `node:${session}`, actorId: null, actorName: who, identity: { id: `node:${session}`, username: who }, remote: true };
    next();
  } catch (error) {
    next(error);
  }
}

const ctx = (req: Request) => req.hostCtx!;
const audit = (req: Request, action: string, detail: string) => logAudit(ctx(req).actorId, ctx(req).actorName, action, undefined, detail);
const run: typeof runHostSystemOp = (token, op, args, opts) => runHostSystemOp(token, op, args, opts);

function requireAdminMode(req: Request) {
  if (!isAdminModeActive(ctx(req).token)) throw new HttpError(403, 'Turn on Admin Mode to make changes to the host');
}

const linuxOnly = () => {
  if (process.platform !== 'linux') throw new HttpError(409, 'Only available on Linux hosts');
};

export const hostAdminApi = Router();

// ---------------------------------------------------------------------------
// Admin Mode for this caller
// ---------------------------------------------------------------------------

hostAdminApi.get('/admin-mode', (req, res) => {
  res.set('Cache-Control', 'no-store').json({ ...adminModeStatus(ctx(req).token), hostname: os.hostname(), remote: ctx(req).remote });
});

hostAdminApi.post(
  '/admin-mode',
  asyncHandler(async (req, res) => {
    try {
      const status = await enableAdminMode(ctx(req).token, ctx(req).identity, req.body?.password);
      audit(req, 'host.admin.enable', 'Administrative access turned on');
      res.set('Cache-Control', 'no-store').json({ ...status, hostname: os.hostname(), remote: ctx(req).remote });
    } catch (err) {
      audit(req, 'host.admin.denied', err instanceof Error ? err.message : 'Failed');
      throw err;
    }
  })
);

hostAdminApi.delete('/admin-mode', (req, res) => {
  const status = disableAdminMode(ctx(req).token);
  audit(req, 'host.admin.disable', 'Administrative access turned off');
  res.set('Cache-Control', 'no-store').json({ ...status, hostname: os.hostname(), remote: ctx(req).remote });
});

// ---------------------------------------------------------------------------
// Overview & settings
// ---------------------------------------------------------------------------

hostAdminApi.get(
  '/settings',
  asyncHandler(async (req, res) => {
    res.set('Cache-Control', 'no-store').json({ ...(await hostOverview()), remoteAdmin: getSetting(REMOTE_ADMIN_SETTING) === '1' });
  })
);

hostAdminApi.get(
  '/settings/timezones',
  asyncHandler(async (_req, res) => {
    res.json({ timezones: await listTimezones() });
  })
);

const settingsChange = (path: string, op: Parameters<typeof runHostSystemOp>[1], action: string, describe: (body: Record<string, unknown>) => string) =>
  hostAdminApi.post(
    path,
    asyncHandler(async (req, res) => {
      linuxOnly();
      requireAdminMode(req);
      const result = await run(ctx(req).token, op, (req.body ?? {}) as never);
      audit(req, action, describe(req.body ?? {}));
      res.json({ result, overview: await hostOverview() });
    })
  );

settingsChange('/settings/hostname', 'settings.hostname', 'host.settings.hostname', (b) => String(b.hostname));
settingsChange('/settings/timezone', 'settings.timezone', 'host.settings.timezone', (b) => String(b.timezone));
settingsChange('/settings/ntp', 'settings.ntp', 'host.settings.ntp', (b) => (b.enabled ? 'on' : 'off'));
settingsChange('/settings/ntp-servers', 'settings.ntpServers', 'host.settings.ntpServers', (b) => (Array.isArray(b.servers) ? b.servers.join(' ') : ''));
settingsChange('/settings/time', 'settings.time', 'host.settings.time', (b) => String(b.time));
settingsChange('/settings/tuned', 'tuned.profile', 'host.settings.tuned', (b) => String(b.profile ?? 'off'));
settingsChange('/settings/power', 'power.schedule', 'host.power', (b) => `${b.action}${b.delayMinutes ? ` in ${b.delayMinutes} min` : ' now'}`);

hostAdminApi.delete(
  '/settings/power',
  asyncHandler(async (req, res) => {
    linuxOnly();
    requireAdminMode(req);
    await run(ctx(req).token, 'power.cancel', {});
    audit(req, 'host.power.cancel', 'Scheduled shutdown cancelled');
    res.json({ overview: await hostOverview() });
  })
);

// ---------------------------------------------------------------------------
// Metrics history
// ---------------------------------------------------------------------------

hostAdminApi.get('/metrics', (req, res) => {
  const range = typeof req.query.range === 'string' && RANGES[req.query.range] ? req.query.range : '6h';
  res.set('Cache-Control', 'no-store').json(metricsHistory(range));
});

// ---------------------------------------------------------------------------
// The panel's own HTTPS certificate. Uploads and self-signed certificates need no root.
// ---------------------------------------------------------------------------

hostAdminApi.post(
  '/tls/custom',
  asyncHandler(async (req, res) => {
    const info = saveCustomCertificate(String(req.body?.cert ?? ''), String(req.body?.key ?? ''));
    audit(req, 'panel.tls.custom', `${info.subject} until ${info.validTo}`);
    res.json(tlsStatus());
  })
);

hostAdminApi.post(
  '/tls/self-signed',
  asyncHandler(async (req, res) => {
    const names = Array.isArray(req.body?.names) ? req.body.names.filter((n: unknown) => typeof n === 'string') : [];
    const info = await generateSelfSigned(names);
    audit(req, 'panel.tls.selfSigned', info.names.join(', '));
    res.json(tlsStatus());
  })
);

hostAdminApi.post(
  '/tls/options',
  asyncHandler(async (req, res) => {
    const b = req.body ?? {};
    setTlsOptions({ enabled: typeof b.enabled === 'boolean' ? b.enabled : undefined, port: b.port !== undefined ? Number(b.port) : undefined, redirect: typeof b.redirect === 'boolean' ? b.redirect : undefined });
    await applyTlsSettings();
    audit(req, 'panel.tls.options', JSON.stringify(b));
    res.json(tlsStatus());
  })
);

hostAdminApi.post(
  '/tls/acme',
  asyncHandler(async (req, res) => {
    linuxOnly();
    requireAdminMode(req);
    const { token, actorId, actorName } = ctx(req);
    const domain = String(req.body?.domain ?? '');
    const job = startHostJob(
      'tls',
      `Requesting a Let’s Encrypt certificate for ${domain}`,
      actorName,
      async (onProgress) => {
        const r = await run(token, 'tls.certbot', { domain, email: String(req.body?.email ?? ''), staging: req.body?.staging === true, targetDir: TLS_DIR, owner: os.userInfo().username }, { timeoutMs: 6 * 60_000, onProgress });
        markAcme(r.domain);
        return r;
      },
      (done) => logAudit(actorId, actorName, `panel.tls.acme${done.state === 'failed' ? '.failed' : ''}`, undefined, domain)
    );
    res.status(202).json({ job });
  })
);

hostAdminApi.get('/tls', (_req, res) => {
  res.set('Cache-Control', 'no-store').json({ ...tlsStatus(), job: getHostJob('tls') });
});

// ---------------------------------------------------------------------------
// Local-only: whether linked panels may administer this host
// ---------------------------------------------------------------------------

export const hostLocalOnly = Router();

hostLocalOnly.get('/remote-access', (_req, res) => {
  res.json({ enabled: getSetting(REMOTE_ADMIN_SETTING) === '1' });
});

hostLocalOnly.put('/remote-access', (req, res) => {
  const enabled = req.body?.enabled === true;
  setSetting(REMOTE_ADMIN_SETTING, enabled ? '1' : '0');
  logAudit(req.auth!.sub, req.auth!.username, enabled ? 'host.remote.allow' : 'host.remote.deny', undefined, 'Linked panels administering this host');
  res.json({ enabled });
});
