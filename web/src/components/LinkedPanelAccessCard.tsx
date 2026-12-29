import { useEffect, useState } from 'react';
import { api, ApiError } from '../api/client.js';
import { useConfirm } from './ConfirmDialog.js';
import { useToast } from './Toast.js';
import { Badge, Button, Card, CardTitle } from './ui.js';

/** Whether panels holding this host's node key may see its metrics and administer it. */
export function LinkedPanelAccessCard() {
  const toast = useToast();
  const confirm = useConfirm();
  const [allowed, setAllowed] = useState<boolean | null>(null);
  useEffect(() => {
    api.get<{ enabled: boolean }>('/host/remote-access').then((r) => setAllowed(r.enabled)).catch(() => setAllowed(null));
  }, []);

  async function change(enabled: boolean) {
    if (enabled) {
      const ok = await confirm({
        title: 'Allow access from linked panels?',
        message:
          'Administrators of panels this host trusts with its node key will be able to see its metrics and use its host administration API. Changes still need Admin Mode (this host’s sudo password) and are audited on both panels. If Outpost runs as root here, they get root without a password.',
        confirmLabel: 'Allow',
      });
      if (!ok) return;
    }
    try {
      setAllowed((await api.put<{ enabled: boolean }>('/host/remote-access', { enabled })).enabled);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Couldn’t change the setting');
    }
  }

  if (allowed === null) return null;
  return (
    <Card className="p-5">
      <CardTitle action={<Badge tone={allowed ? 'yellow' : 'neutral'}>{allowed ? 'Allowed' : 'Off'}</Badge>}>Access from linked panels</CardTitle>
      <div className="flex flex-wrap items-center gap-3 text-sm text-ink-300">
        <p className="flex-1">Lets administrators of Outpost panels that have this host’s node key pick this host on their Metrics page.</p>
        <Button variant={allowed ? 'outlined' : 'default'} onClick={() => void change(!allowed)}>{allowed ? 'Turn off' : 'Allow'}</Button>
      </div>
    </Card>
  );
}
