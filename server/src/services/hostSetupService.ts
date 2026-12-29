import fs from 'node:fs';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { HttpError } from '../utils/asyncHandler.js';

export type LinuxFamily = 'debian' | 'fedora' | 'arch' | 'other';
export function linuxFamily(release: string): LinuxFamily {
  const value = (key: string) => release.match(new RegExp(`^${key}=["']?([^"'\\n]+)`, 'm'))?.[1]?.trim() ?? '';
  const ids = `${value('ID')} ${value('ID_LIKE')}`.split(/\s+/);
  if (ids.some(id => ['debian', 'ubuntu', 'linuxmint'].includes(id))) return 'debian';
  if (ids.some(id => ['fedora', 'rhel', 'centos', 'rocky', 'almalinux'].includes(id))) return 'fedora';
  if (ids.some(id => ['arch', 'manjaro', 'endeavouros'].includes(id))) return 'arch';
  return 'other';
}
export function hostFamily() { try { return process.platform === 'linux' ? linuxFamily(fs.readFileSync('/etc/os-release', 'utf8')) : 'other'; } catch { return 'other'; } }
export interface HostCommand { file: string; args: string[] }
export type HostRunner = (command: HostCommand, privileged?: boolean) => Promise<string>;
export const runHostCommand: HostRunner = (command, privileged = false) => new Promise((resolve, reject) => {
  const useSudo = privileged && process.platform !== 'win32' && process.getuid?.() !== 0;
  const child = execFile(useSudo ? '/usr/bin/sudo' : command.file, useSudo ? ['-n', '--', command.file, ...command.args] : command.args, { cwd: PROJECT_ROOT, timeout: 20 * 60_000, maxBuffer: 2 * 1024 * 1024, windowsHide: true, env: { ...process.env, LC_ALL: 'C', LANG: 'C', DEBIAN_FRONTEND: 'noninteractive' } }, (error, stdout, stderr) => {
    if (error) reject(new HttpError(503, `${useSudo ? 'The service account needs noninteractive sudo permission for the displayed command. ' : ''}${(stderr || error.message).slice(-3000)}`));
    else resolve(`${stdout}${stderr}`.trim());
  });
  child.stdin?.end();
});
function alternatives(family: LinuxFamily) { return family === 'debian' ? '/usr/bin/update-alternatives' : fs.existsSync('/usr/sbin/alternatives') ? '/usr/sbin/alternatives' : '/usr/bin/alternatives'; }
export function parseJavaChoices(family: LinuxFamily, output: string) {
  if (family === 'arch') return output.split(/\r?\n/).map(s => s.trim().replace(/\s+\(default\)$/, '')).filter(s => /^[a-zA-Z0-9_][\w.+-]*(?:\/jre)?$/.test(s) && !['Available', 'None'].includes(s));
  return [...new Set(output.split(/\r?\n/).map(line => family === 'debian' ? line.trim() : line.match(/^\s*(\/\S+\/bin\/java)\s+-\s+/)?.[1] ?? '').filter(s => /^\/[^\x00-\x1f]*\/bin\/java$/.test(s)))];
}
export async function systemJava(family = hostFamily(), run: HostRunner = runHostCommand) {
  if (family === 'other') return { supported: false, family, choices: [] as string[], current: '', error: 'System defaults are supported on Debian, Fedora and Arch families on Linux.' };
  try {
    const file = family === 'arch' ? '/usr/bin/archlinux-java' : alternatives(family);
    const text = await run({ file, args: family === 'arch' ? ['status'] : family === 'debian' ? ['--list', 'java'] : ['--display', 'java'] });
    const choices = parseJavaChoices(family, text);
    let current = '';
    try { current = family === 'arch' ? (await run({ file, args: ['get'] })).trim() : fs.realpathSync('/usr/bin/java'); } catch { /* no default yet */ }
    return { supported: true, family, choices, current, error: null };
  } catch (error) { return { supported: true, family, choices: [] as string[], current: '', error: error instanceof Error ? error.message : 'Unable to inspect system Java alternatives' }; }
}
export async function setSystemJava(choice: unknown, family = hostFamily(), run: HostRunner = runHostCommand) {
  const state = await systemJava(family, run);
  if (!state.supported || typeof choice !== 'string' || !state.choices.includes(choice)) throw new HttpError(400, 'Choose one of the currently registered system Java environments');
  const command = family === 'arch' ? { file: '/usr/bin/archlinux-java', args: ['set', choice] } : { file: alternatives(family), args: ['--set', 'java', choice] };
  await run(command, true); return command;
}
const PROJECT_ROOT = fileURLToPath(new URL('../../../', import.meta.url));
