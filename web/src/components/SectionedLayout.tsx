import { useEffect, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Icon, type IconName } from './icons.js';
import { t } from '../i18n/index.js';

export interface Section {
  id: string;
  label: string;
  icon: IconName;
  description?: string;
  /** Rendered with a red label and kept last — for irreversible actions. */
  danger?: boolean;
  content: ReactNode;
}

/**
 * Long settings pages split into sections: a side menu next to the content on wide screens, and a list that
 * opens each section as its own page on phones and small tablets. The active section lives in `?section=` so it can be linked and survives reloads. Every
 * section stays mounted and is only hidden, so unsaved edits survive switching between them.
 */
export function SectionedLayout({ sections }: { sections: Section[] }) {
  const [params, setParams] = useSearchParams();
  const requested = params.get('section');
  const active = sections.find((s) => s.id === requested) ?? sections[0];

  // Jump to the top of the content when the section changes, not when the page first opens.
  useEffect(() => {
    if (requested) document.querySelector('.ui-main')?.scrollTo({ top: 0 });
  }, [requested]);

  function choose(id: string | null) {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      if (id === null) next.delete('section');
      else next.set('section', id);
      return next;
      // Opening a section from the list is a step the browser's Back button should undo.
    }, { replace: !!requested });
  }

  if (!active) return null;

  return (
    <div className="lg:flex lg:items-start lg:gap-8">
      <nav
        aria-label={t('Sections')}
        className={`ui-section-nav lg:sticky lg:top-6 lg:block lg:w-56 lg:shrink-0 ${requested ? 'hidden' : 'max-lg:divide-y max-lg:divide-surface-700 max-lg:overflow-hidden max-lg:rounded-2xl max-lg:bg-surface-850'}`}
      >
        {sections.map((s) => {
          const isActive = s.id === active.id;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => choose(s.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`ui-section-item state-layer relative flex w-full items-center gap-3 px-4 py-3.5 text-left text-sm font-medium lg:rounded-lg lg:px-3 lg:py-2.5 ${s.danger ? 'text-red-400 lg:mt-3' : 'text-ink-200'}`}
            >
              <Icon name={s.icon} className="h-[1.125rem] w-[1.125rem] shrink-0" />
              <span className="min-w-0 flex-1">
                {t(s.label)}
                {s.description && <span className="mt-0.5 block text-xs font-normal text-ink-400 lg:hidden">{t(s.description)}</span>}
              </span>
              <Icon name="chevronRight" className="h-4 w-4 shrink-0 text-ink-400 lg:hidden" />
            </button>
          );
        })}
      </nav>

      <div className={`min-w-0 flex-1 lg:block ${requested ? '' : 'hidden'}`}>
        <button type="button" onClick={() => choose(null)} className="state-layer -ml-2 mb-3 inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm text-ink-300 lg:hidden">
          <Icon name="back" className="h-4 w-4" /> {t('All sections')}
        </button>
        {sections.map((s) => (
          <section key={s.id} hidden={s.id !== active.id} aria-label={t(s.label)}>
            {s.id === active.id && (
              <header className="mb-4">
                <h2 className={`text-xl font-semibold ${s.danger ? 'text-red-400' : 'text-ink-50'}`}>{t(s.label)}</h2>
                {s.description && <p className="mt-1 text-sm text-ink-400">{t(s.description)}</p>}
              </header>
            )}
            <div className="stagger space-y-5">{s.content}</div>
          </section>
        ))}
      </div>
    </div>
  );
}
