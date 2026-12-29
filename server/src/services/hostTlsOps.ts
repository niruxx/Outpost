/**
 * Let's Encrypt certificates for the panel's own HTTPS, through certbot. No panel imports; runs
 * inside Outpost when root or inside the Admin Mode helper.
 */
import fs from 'node:fs';
import path from 'node:path';
import { HostOpError } from './hostOpError.js';
import { runCommand } from './hostCommand.js';

const DOMAIN_RE = /^(?=.{1,253}$)(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$/;
const EMAIL_RE = /^[^\s@"'`$\\;]{1,64}@[A-Za-z0-9.-]{1,253}$/;

/** The certbot deploy hook that copies a renewed certificate where Outpost can read it. */
export function deployHook(targetDir: string, owner: string): string {
  if (!path.posix.isAbsolute(targetDir) || !/^[A-Za-z0-9/_.-]+$/.test(targetDir) || targetDir.includes('..')) throw new HostOpError(400, 'Invalid certificate folder');
  if (!/^[a-z_][a-z0-9_.-]{0,31}$/.test(owner)) throw new HostOpError(400, 'Invalid owner');
  const copy = (src: string, dst: string) => `install -D -m 600 -o ${owner} "$RENEWED_LINEAGE/${src}" ${targetDir}/${dst}`;
  return `${copy('fullchain.pem', 'cert.pem')} && ${copy('privkey.pem', 'key.pem')}`;
}

async function certbotIssue(a: { domain: string; email: string; staging?: boolean; targetDir: string; owner: string }, emit?: (s: string) => void) {
  if (typeof a.domain !== 'string' || !DOMAIN_RE.test(a.domain)) throw new HostOpError(400, 'Enter a public domain name, e.g. panel.example.com');
  if (typeof a.email !== 'string' || !EMAIL_RE.test(a.email)) throw new HostOpError(400, 'Enter a valid email address for expiry notices');
  const hook = deployHook(a.targetDir, a.owner);
  const args = [
    'certonly', '--standalone', '--non-interactive', '--agree-tos', '--keep-until-expiring', '--preferred-challenges', 'http',
    '-m', a.email, '-d', a.domain, '--deploy-hook', hook, ...(a.staging ? ['--staging'] : []),
  ];
  emit?.(`$ certbot ${args.filter((x) => x !== hook).join(' ')}\n`);
  const r = await runCommand('certbot', args, { timeoutMs: 5 * 60_000, onOutput: emit });
  if (r.code === null) throw new HostOpError(502, 'certbot isn’t installed — install the certbot package on the host first');
  if (r.code !== 0) throw new HostOpError(422, `certbot failed: ${(r.stderr || r.stdout).trim().split('\n').filter(Boolean).slice(-2).join(' ')}`);
  // --keep-until-expiring skips the deploy hook when the cert already exists: copy it now.
  const live = `/etc/letsencrypt/live/${a.domain}`;
  if (fs.existsSync(`${live}/fullchain.pem`)) {
    await runCommand('sh', ['-c', hook], { env: { RENEWED_LINEAGE: live }, timeoutMs: 30_000 });
  }
  return { domain: a.domain };
}

export const TLS_OPS = {
  'tls.certbot': certbotIssue,
};
