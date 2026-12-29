import { useEffect, useState } from 'react';
import { api } from '../api/client.js';
import { Button, Field, Input } from './ui.js';
import { useConfirm } from './ConfirmDialog.js';

type Match = { path: string; size: number; line?: number; preview?: string };
type Trash = { id: string; path: string; deletedAt: number; expires: number; directory: boolean };
/** The search and recycle bin panels of the file browser. */
export function FileWorkspaceTools({ serverId, tab, canWrite, onOpen, onChanged }: { serverId: string; tab: 'search' | 'trash'; canWrite: boolean; onOpen: (entry: Match) => void; onChanged: () => void }) {
  const [query, setQuery] = useState(''); const [name, setName] = useState(''); const [ext, setExt] = useState('');
  const [matches, setMatches] = useState<Match[]>([]); const [items, setItems] = useState<Trash[]>([]); const [error, setError] = useState(''); const [notice, setNotice] = useState(''); const [busy, setBusy] = useState(false);
  const confirm = useConfirm(); const prefix = `/servers/${serverId}/files`;
  async function loadTrash() { try { setItems((await api.get<{ items: Trash[] }>(`${prefix}/recycle`)).items); setError(''); } catch (e) { setError((e as Error).message); } }
  useEffect(() => { setError(''); if (tab === 'trash') void loadTrash(); }, [tab, serverId]);
  async function search() {
    setBusy(true); setError('');
    try { const r = await api.get<{ matches: Match[]; truncated: boolean }>(`${prefix}/search?${new URLSearchParams({ q: query, name, extension: ext })}`); setMatches(r.matches); setNotice(r.truncated ? 'Search limit reached. Narrow the filename or type filter.' : `${r.matches.length} results. Content search skips binary files and files over 1 MiB.`); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function act(item: Trash, purge: boolean) {
    if (purge && !await confirm({ title: 'Delete permanently', message: `Permanently delete ${item.path}? This cannot be undone.`, confirmLabel: 'Delete permanently', tone: 'danger' })) return;
    setBusy(true); try { if (purge) await api.delete(`${prefix}/recycle/${item.id}`); else await api.post(`${prefix}/recycle/${item.id}/restore`); await loadTrash(); onChanged(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return <section aria-label={tab === 'search' ? 'Search files' : 'Recycle bin'} className="space-y-3 border-b border-surface-700 p-4">
    {tab === 'search' && <>
      <form className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_10rem_auto]" onSubmit={e => { e.preventDefault(); void search(); }}>
        <Field label="Containing text"><Input aria-label="Search file contents" value={query} onChange={e => setQuery(e.target.value)} /></Field>
        <Field label="File name"><Input aria-label="Filename filter" value={name} onChange={e => setName(e.target.value)} /></Field>
        <Field label="File type"><Input aria-label="File type filter" placeholder="properties" value={ext} onChange={e => setExt(e.target.value)} /></Field>
        <Button type="submit" variant="primary" disabled={busy}>Search</Button>
      </form>
      {notice && <p className="text-xs text-ink-400">{notice}</p>}
      {matches.length > 0 && <div className="max-h-80 overflow-y-auto">{matches.map(m => <button type="button" key={m.path} className="block w-full break-all rounded-lg px-3 py-2 text-left text-sm text-ink-100 hover:bg-surface-800" onClick={() => onOpen(m)}>{m.path}{m.line ? `:${m.line}` : ''}{m.preview && <span className="block text-xs text-ink-400">{m.preview}</span>}</button>)}</div>}
    </>}
    {tab === 'trash' && <>
      <p className="text-xs text-ink-400">Deleted items are retained for 30 days. Restoring never overwrites an existing file.</p>
      {!items.length ? <p className="text-sm text-ink-300">The recycle bin is empty.</p> : <div className="max-h-80 divide-y divide-surface-700 overflow-y-auto">{items.map(item => <div key={item.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
        <span className="min-w-0 flex-1 basis-48 break-all text-ink-100">{item.path}<small className="block text-xs text-ink-400">Expires {new Date(item.expires).toLocaleString()}</small></span>
        {canWrite && <><Button disabled={busy} onClick={() => act(item, false)}>Restore</Button><Button variant="danger" disabled={busy} onClick={() => act(item, true)}>Delete permanently</Button></>}
      </div>)}</div>}
    </>}
    {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
  </section>;
}
