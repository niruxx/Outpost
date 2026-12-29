import { useEffect, useState, type ReactNode } from 'react';
import { Layout } from './Layout.js';
import { Select } from './ui.js';
import { api } from '../api/client.js';
import { t } from '../i18n/index.js';
import type { SystemInfo } from '../api/types.js';
import { setHostTarget, useHostTarget } from '../state/hostTarget.js';

interface NodeSummary {
  id: string;
  name: string;
  url: string;
}

/** Picks the host the Metrics page shows: this one or a linked node. */
function HostSwitcher() {
  const target = useHostTarget();
  const [nodes, setNodes] = useState<NodeSummary[] | null>(null);
  useEffect(() => {
    api
      .get<{ nodes: NodeSummary[] }>('/nodes')
      .then((r) => setNodes(r.nodes))
      .catch(() => setNodes([]));
  }, []);
  if (!nodes?.length && !target.nodeId) return null;
  return (
    <Select
      aria-label="Host"
      className="!w-auto min-w-[10rem]"
      value={target.nodeId ?? ''}
      onChange={(e) => {
        const node = nodes?.find((n) => n.id === e.target.value);
        setHostTarget(node ? { nodeId: node.id, name: node.name } : { nodeId: null, name: null });
      }}
    >
      <option value="">This host</option>
      {(nodes ?? []).map((n) => (
        <option key={n.id} value={n.id}>
          {n.name}
        </option>
      ))}
    </Select>
  );
}

/** Shell for the Metrics page: title, which host is shown, and page actions. */
export function HostLayout({ children, action }: { children: ReactNode; action?: ReactNode }) {
  const target = useHostTarget();
  const [system, setSystem] = useState<SystemInfo | null>(null);
  useEffect(() => {
    api.get<SystemInfo>('/system').then(setSystem).catch(() => setSystem(null));
  }, []);
  return (
    <Layout>
      <div className="ui-page">
        <header className="ui-page-header mb-5">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <div className="min-w-0">
              <h1 className="ui-page-title text-[1.75rem] leading-9 text-ink-50">{t('Metrics')}</h1>
              <p className="mt-1 break-words text-sm text-ink-400">{target.name ?? system?.hostname ?? t('This host')}</p>
            </div>
            <div className="ml-auto flex flex-wrap items-center gap-2">
              {action}
              <HostSwitcher />
            </div>
          </div>
        </header>
        {/* Re-mount on host change so the page reloads its data for the new target. */}
        <div key={target.nodeId ?? 'local'} className="space-y-5">
          {children}
        </div>
      </div>
    </Layout>
  );
}

export function formatBytes(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  let x = n;
  while (x >= 1024 && i < units.length - 1) {
    x /= 1024;
    i++;
  }
  return `${x.toFixed(x < 10 && i ? 1 : 0)} ${units[i]}`;
}

export function fmtTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
}
