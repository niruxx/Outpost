import { useCallback, useEffect, useRef, useState } from 'react';
import { fmtTime } from './HostLayout.js';
import { Badge, Button, Card, CardTitle, ErrorText, Field, Input, Modal, Notice, Spinner } from './ui.js';
import { useToast } from './Toast.js';
import { api, ApiError, type UploadProgress } from '../api/client.js';
import type { SystemInfo } from '../api/types.js';
import { UploadTracker } from './UploadTracker.js';
import { useAdminMode } from '../state/adminMode.js';

interface CertInfo {
  subject: string;
  issuer: string;
  names: string[];
  validFrom: string;
  validTo: string;
  daysLeft: number;
  selfSigned: boolean;
  fingerprint: string;
}

interface Tls {
  enabled: boolean;
  listening: boolean;
  port: number;
  redirect: boolean;
  source: 'custom' | 'self-signed' | 'acme' | null;
  domain: string | null;
  cert: CertInfo | null;
  error: string | null;
  lastError: string | null;
}

interface Job {
  state: 'running' | 'succeeded' | 'failed';
  output: string;
  error: string | null;
  label: string;
}

/** The panel's own HTTPS: certificate, port and redirect. */
export function PanelHttpsCard() {
  const adminMode = !!useAdminMode()?.admin.active;
  const [linux, setLinux] = useState(false);
  const [tls, setTls] = useState<Tls | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try {
      setTls(await api.get<Tls>('/host/tls'));
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Couldn’t load the HTTPS settings');
    }
  }, []);
  useEffect(() => {
    void load();
    api.get<SystemInfo>('/system').then((s) => setLinux(s.platform === 'linux')).catch(() => undefined);
  }, [load]);
  if (!tls) return <Card className="p-5"><CardTitle>Panel HTTPS</CardTitle>{error ? <ErrorText>{error}</ErrorText> : <Spinner />}</Card>;
  return <TlsCard tls={tls} adminMode={adminMode} linux={linux} onChanged={load} />;
}

function TlsCard({ tls, adminMode, linux, onChanged }: { tls: Tls; adminMode: boolean; linux: boolean; onChanged: () => Promise<void> }) {
  const toast = useToast();
  const [port, setPort] = useState(String(tls.port));
  const [upload, setUpload] = useState(false);
  const [acme, setAcme] = useState(false);
  const [job, setJob] = useState<Job | null>(null);
  const jobRef = useRef(job);
  jobRef.current = job;

  useEffect(() => {
    api
      .get<Tls & { job: Job | null }>('/host/tls')
      .then((r) => setJob(r.job))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (job?.state !== 'running') return;
    const t = window.setInterval(async () => {
      try {
        const r = await api.get<Tls & { job: Job | null }>('/host/tls');
        setJob(r.job);
        if (r.job?.state === 'succeeded') {
          toast.success('Certificate issued');
          void onChanged();
        } else if (r.job?.state === 'failed') toast.error(r.job.error ?? 'Certificate request failed');
      } catch {
        // keep polling
      }
    }, 1500);
    return () => window.clearInterval(t);
  }, [job?.state, onChanged, toast]);

  async function post(path: string, body: unknown, done: string, onProgress?: (progress: UploadProgress) => void) {
    try {
      if (onProgress) await api.uploadJson(`/host${path}`, body, onProgress);
      else await api.post(`/host${path}`, body);
      toast.success(done);
      await onChanged();
      return true;
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'The change failed');
      return false;
    }
  }

  const httpsUrl = `https://${window.location.hostname}:${tls.port}`;
  return (
    <Card className="p-5">
      <CardTitle action={<Badge tone={tls.listening ? 'green' : tls.enabled ? 'red' : 'neutral'}>{tls.listening ? `HTTPS on ${tls.port}` : tls.enabled ? 'Not listening' : 'HTTP only'}</Badge>}>
        Panel HTTPS
      </CardTitle>
      {tls.lastError && tls.enabled && <Notice tone="error">HTTPS couldn’t start: {tls.lastError}</Notice>}
      {tls.cert ? (
        <div className="mb-4 space-y-1 text-sm">
          <p className="text-ink-100">
            {tls.cert.names.join(', ') || tls.cert.subject}{' '}
            <Badge tone={tls.cert.daysLeft < 14 ? 'red' : tls.cert.daysLeft < 30 ? 'yellow' : 'green'}>{tls.cert.daysLeft} days left</Badge>{' '}
            {tls.cert.selfSigned && <Badge tone="yellow">Self-signed</Badge>}
            {tls.source === 'acme' && <Badge tone="blue">Let’s Encrypt · renews automatically</Badge>}
          </p>
          <p className="text-xs text-ink-500">
            Issued by {tls.cert.issuer} · valid until {fmtTime(tls.cert.validTo)}
          </p>
        </div>
      ) : (
        <p className="mb-4 text-sm text-ink-400">No certificate yet. The panel is only served over plain HTTP, so passwords cross the network unencrypted unless a reverse proxy adds HTTPS.</p>
      )}
      <div className="flex flex-wrap gap-2">
        {linux && (
          <Button onClick={() => setAcme(true)} disabled={!adminMode || job?.state === 'running'} title={adminMode ? undefined : 'Turn on Admin Mode first'}>
            Get a Let’s Encrypt certificate
          </Button>
        )}
        <Button variant="outlined" onClick={() => setUpload(true)}>
          Upload certificate
        </Button>
        <Button variant="ghost" onClick={() => void post('/tls/self-signed', { names: [window.location.hostname] }, 'Self-signed certificate created')}>
          Create self-signed
        </Button>
      </div>
      {tls.cert && (
        <div className="mt-4 flex flex-wrap items-end gap-3 border-t border-surface-700 pt-4">
          <Field label="HTTPS port">
            <Input type="number" className="w-28" value={port} onChange={(e) => setPort(e.target.value)} />
          </Field>
          <Button variant={tls.enabled ? 'outlined' : 'primary'} onClick={() => void post('/tls/options', { enabled: !tls.enabled, port: Number(port) }, tls.enabled ? 'HTTPS off' : 'HTTPS on')}>
            {tls.enabled ? 'Turn HTTPS off' : 'Turn HTTPS on'}
          </Button>
          {tls.enabled && Number(port) !== tls.port && <Button onClick={() => void post('/tls/options', { port: Number(port) }, `HTTPS moved to ${port}`)}>Change port</Button>}
          {tls.listening && (
            <label className="flex items-center gap-2 text-sm text-ink-300">
              <input type="checkbox" checked={tls.redirect} onChange={(e) => void post('/tls/options', { redirect: e.target.checked }, e.target.checked ? 'Browsers are sent to HTTPS' : 'Redirect off')} /> Send browsers on HTTP to HTTPS
            </label>
          )}
          {tls.listening && window.location.protocol === 'http:' && (
            <a className="text-sm text-accent-400 hover:underline" href={httpsUrl}>
              Open {httpsUrl}
            </a>
          )}
        </div>
      )}
      {job && (job.state === 'running' || job.state === 'failed') && (
        <pre className="mt-4 max-h-60 overflow-auto whitespace-pre-wrap rounded-2xl bg-surface-1000 p-3 font-mono text-xs text-ink-300">{job.output || job.label}</pre>
      )}

      {upload && <UploadCertModal onClose={() => setUpload(false)} onSave={async (cert, key, onProgress) => (await post('/tls/custom', { cert, key }, 'Certificate saved', onProgress)) && setUpload(false)} />}
      {acme && (
        <AcmeModal
          onClose={() => setAcme(false)}
          onStart={async (domain, email, staging) => {
            try {
              const r = await api.post<{ job: Job }>('/host/tls/acme', { domain, email, staging });
              setJob(r.job);
              setAcme(false);
            } catch (err) {
              toast.error(err instanceof ApiError ? err.message : 'Couldn’t start certbot');
            }
          }}
        />
      )}
    </Card>
  );
}

function UploadCertModal({ onClose, onSave }: { onClose: () => void; onSave: (cert: string, key: string, onProgress: (progress: UploadProgress) => void) => Promise<unknown> }) {
  const [cert, setCert] = useState('');
  const [key, setKey] = useState('');
  const [progress, setProgress] = useState<UploadProgress | null>(null);
  const [busy, setBusy] = useState(false);
  const close = () => { if (!busy) onClose(); };
  async function save() {
    if (busy) return;
    setBusy(true);
    try { await onSave(cert, key, setProgress); }
    finally { setBusy(false); setProgress(null); }
  }
  const area = 'ui-input h-36 w-full rounded-lg border border-surface-500 bg-transparent px-3 py-2 font-mono text-xs text-ink-100';
  return (
    <Modal open onClose={close} title="Upload certificate" size="lg">
      <div className="space-y-4">
        <Field label="Certificate chain (PEM, server certificate first)">
          <textarea className={area} value={cert} onChange={(e) => setCert(e.target.value)} placeholder="-----BEGIN CERTIFICATE-----" spellCheck={false} />
        </Field>
        <Field label="Private key (PEM, unencrypted)">
          <textarea className={area} value={key} onChange={(e) => setKey(e.target.value)} placeholder="-----BEGIN PRIVATE KEY-----" spellCheck={false} />
        </Field>
        <UploadTracker progress={progress} />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" disabled={busy} onClick={close}>
            Cancel
          </Button>
          <Button variant="primary" disabled={busy || !cert || !key} onClick={() => void save()}>
            {busy ? 'Uploading…' : 'Save'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function AcmeModal({ onClose, onStart }: { onClose: () => void; onStart: (domain: string, email: string, staging: boolean) => Promise<void> }) {
  const [domain, setDomain] = useState(/^[\d.:[\]]+$|^localhost$/.test(window.location.hostname) ? '' : window.location.hostname);
  const [email, setEmail] = useState('');
  const [staging, setStaging] = useState(false);
  return (
    <Modal open onClose={onClose} title="Let’s Encrypt certificate">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void onStart(domain, email, staging);
        }}
      >
        <Notice tone="info">
          certbot proves you control the domain over HTTP: the domain must point at this host and <b>port 80</b> must be reachable from the internet and free while it runs. Install the certbot package on the host first. Renewals happen automatically through certbot’s timer.
        </Notice>
        <Field label="Domain">
          <Input value={domain} onChange={(e) => setDomain(e.target.value.trim())} placeholder="panel.example.com" required />
        </Field>
        <Field label="Email for expiry notices">
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value.trim())} required />
        </Field>
        <label className="flex items-center gap-2 text-sm text-ink-300">
          <input type="checkbox" checked={staging} onChange={(e) => setStaging(e.target.checked)} /> Test against the staging server (untrusted certificate, no rate limits)
        </label>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={!domain || !email}>
            Request certificate
          </Button>
        </div>
      </form>
    </Modal>
  );
}
