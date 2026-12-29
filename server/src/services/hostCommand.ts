/**
 * Runs host commands with argument arrays, never through a shell. Free of panel imports, because
 * the privileged Admin Mode helper loads it too.
 */
import { spawn } from 'node:child_process';

export type Emit = (chunk: string) => void;

export interface CommandResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

const MAX_CAPTURE = 4 * 1024 * 1024;

/** Runs a command without a shell. `onOutput` receives stdout and stderr as they arrive. */
export function runCommand(
  cmd: string,
  args: string[],
  opts: { timeoutMs?: number; env?: Record<string, string>; onOutput?: Emit; input?: string } = {}
): Promise<CommandResult> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, {
      env: { ...process.env, LC_ALL: 'C', LANG: 'C', SYSTEMD_COLORS: '0', SYSTEMD_PAGER: '', ...(opts.env ?? {}) },
      stdio: [opts.input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
    });
    if (opts.input !== undefined && child.stdin) {
      child.stdin.on('error', () => undefined);
      child.stdin.end(opts.input);
    }
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => child.kill('SIGKILL'), opts.timeoutMs ?? 60_000);
    child.stdout!.on('data', (d: Buffer) => {
      const s = d.toString();
      if (stdout.length < MAX_CAPTURE) stdout += s;
      opts.onOutput?.(s);
    });
    child.stderr!.on('data', (d: Buffer) => {
      const s = d.toString();
      if (stderr.length < MAX_CAPTURE) stderr += s;
      opts.onOutput?.(s);
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ code: null, stdout, stderr: err.message });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });
}
