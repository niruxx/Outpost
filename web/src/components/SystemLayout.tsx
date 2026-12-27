import type { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { Layout, PageHeader } from './Layout.js';

const PAGES = [
  { to: '/configuration', label: 'Settings', subtitle: 'Your preferences and panel-wide settings for this Outpost host.' },
  { to: '/configuration/operations', label: 'Operations', subtitle: 'Hosts, network assignments, Steam accounts and server modpacks.' },
] as const;

/** Page frame shared by Settings and Operations. */
export function SystemLayout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const current = PAGES.find((page) => page.to === pathname.replace(/\/$/, '')) ?? PAGES[0];
  return (
    <Layout>
      <div className="ui-page">
        <PageHeader title={current.label} subtitle={current.subtitle} />
        {children}
      </div>
    </Layout>
  );
}
