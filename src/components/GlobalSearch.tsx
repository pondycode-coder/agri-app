import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { useI18n } from '@/context/I18nProvider';
import { dbStore } from '@/services/store';
import { formatFCFA } from '@/types/database';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

interface SearchItem {
  label: string;
  sub: string;
  typeKey: string;
  route: string;
}

const normalize = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/**
 * Global search palette (sidebar button + Ctrl/Cmd+K): find any farm, plot,
 * crop cycle, worker, task, contact, inventory item or financial record by
 * name/keyword and jump to its module.
 */
export function GlobalSearch({ variant = 'sidebar' }: { variant?: 'sidebar' | 'icon' }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [, setVersion] = useState(0);

  useEffect(() => dbStore.subscribe(() => setVersion((v) => v + 1)), []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const items = useMemo<SearchItem[]>(() => {
    const farms = dbStore.getFarms();
    const farmName = (id?: string | null) => farms.find((f) => f.id === id)?.name || '';
    return [
      ...farms.map((f) => ({
        label: f.name,
        sub: f.location || '',
        typeKey: 'layout.sidebar.farms',
        route: '/dashboard/farms',
      })),
      ...dbStore.getPlots().map((p) => ({
        label: p.name,
        sub: farmName(p.farm_id),
        typeKey: 'layout.sidebar.plots',
        route: '/dashboard/plots',
      })),
      ...dbStore.getCropCycles().map((c) => ({
        label: c.crop_name,
        sub: [c.variety, c.season].filter(Boolean).join(' • '),
        typeKey: 'layout.sidebar.crops',
        route: '/dashboard/crops',
      })),
      ...dbStore.getWorkers().map((w) => ({
        label: w.name,
        sub: w.phone_number || '',
        typeKey: 'layout.sidebar.workers',
        route: '/dashboard/workers',
      })),
      ...dbStore.getTasks().map((task) => ({
        label: task.title,
        sub: task.status || '',
        typeKey: 'layout.sidebar.tasks',
        route: '/dashboard/tasks',
      })),
      ...dbStore.getContacts().map((c) => ({
        label: c.name,
        sub: c.phone || '',
        typeKey: 'layout.sidebar.contacts',
        route: '/dashboard/contacts',
      })),
      ...dbStore.getInventory().map((i) => ({
        label: i.name,
        sub: i.category || '',
        typeKey: 'layout.sidebar.inventory',
        route: '/dashboard/inventory',
      })),
      ...dbStore.getFinancials().map((r) => ({
        label: r.description || '—',
        sub: formatFCFA(r.amount),
        typeKey: 'layout.sidebar.financials',
        route: '/dashboard/financials',
      })),
    ];
  }, []);

  const results = useMemo(() => {
    const q = normalize(query.trim());
    if (!q) return [];
    return items
      .filter((item) => normalize(`${item.label} ${item.sub} ${t(item.typeKey)}`).includes(q))
      .slice(0, 12);
  }, [items, query, t]);

  const go = (item: SearchItem) => {
    setOpen(false);
    setQuery('');
    navigate(item.route);
  };

  return (
    <>
      {variant === 'icon' ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={t('common.globalSearch')}
          className="flex h-11 w-11 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 active:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <Search className="h-5 w-5" />
        </button>
      ) : (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t('common.globalSearch')}
        className="flex w-full items-center gap-2 rounded-lg border border-slate-700 bg-slate-800/60 px-3 py-2 text-sm text-slate-400 transition-colors hover:bg-slate-700/60 hover:text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
      >
        <Search className="h-4 w-4 shrink-0" />
        <span className="flex-1 text-left">{t('common.globalSearch')}</span>
        <kbd className="hidden rounded border border-slate-600 px-1.5 py-0.5 text-[10px] font-semibold text-slate-300 lg:inline-block">
          Ctrl+K
        </kbd>
      </button>
      )}

      <Dialog
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) setQuery('');
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{t('common.globalSearch')}</DialogTitle>
          </DialogHeader>
          <Input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('common.globalSearchHint')}
            aria-label={t('common.globalSearch')}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && results[0]) {
                e.preventDefault();
                go(results[0]);
              }
            }}
          />
          <div className="max-h-80 overflow-y-auto">
            {query.trim() && results.length === 0 && (
              <p className="py-6 text-center text-sm text-slate-500">{t('common.noResults')}</p>
            )}
            {!query.trim() && (
              <p className="py-6 text-center text-sm text-slate-500">{t('common.globalSearchHint')}</p>
            )}
            <ul className="space-y-0.5">
              {results.map((item, idx) => (
                <li key={`${item.route}-${idx}`}>
                  <button
                    type="button"
                    onClick={() => go(item)}
                    className="flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left transition-colors hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:hover:bg-slate-800"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-slate-800 dark:text-slate-100">
                        {item.label}
                      </span>
                      {item.sub && (
                        <span className="block truncate text-xs text-slate-500">{item.sub}</span>
                      )}
                    </span>
                    <Badge variant="secondary" className="shrink-0">
                      {t(item.typeKey)}
                    </Badge>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
