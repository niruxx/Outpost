import { useEffect, useState } from 'react';
import { api } from '../api/client.js';
import { setVisibleInterval } from '../lib/perf.js';
import { t } from '../i18n/index.js';
import { EventItem, type EventPage, type PanelEvent } from './EventList.js';
import { openNotifications } from './NotificationBell.js';
import { Card, CardTitle, Skeleton } from './ui.js';

/** The newest entries of the panel event log this account may see: starts, crashes, backups, updates. */
export function RecentEvents() {
  const [events, setEvents] = useState<PanelEvent[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    const load = () => api.get<EventPage>('/events?limit=8')
      .then((r) => { if (active) { setEvents(r.events); setFailed(false); } })
      .catch(() => active && setFailed(true));
    void load();
    const stop = setVisibleInterval(() => void load(), 30_000);
    return () => { active = false; stop(); };
  }, []);
  return (
    <Card className="p-4">
      <CardTitle action={<button type="button" onClick={openNotifications} className="state-layer rounded-full px-2 py-1 text-xs font-medium text-accent-400">{t('View all')}</button>}>Recent events</CardTitle>
      {failed && !events ? <p role="status" className="text-sm text-ink-400">{t('Recent events are unavailable. Trying again…')}</p>
        : !events ? <div className="space-y-2"><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" /></div>
        : !events.length ? <p className="text-sm text-ink-400">{t('Starts, stops, crashes, failed backups and updates will appear here.')}</p>
        : <ul className="-mx-3 divide-y divide-surface-700">{events.map((e) => <EventItem key={e.id} event={e} />)}</ul>}
    </Card>
  );
}
