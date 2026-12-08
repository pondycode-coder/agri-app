import { useEffect, useState } from 'react';
import { MainLayout } from '@/components/MainLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { useI18n } from '@/context/I18nProvider';
import { dbStore } from '@/services/store';
import { FarmTask, Worker } from '@/types/database';
import { formatFCFA } from '@/types/database';
import { workerTotalReceived } from '@/lib/workerPay';
import { downloadCsv } from '@/lib/csvExport';
import { buildWorkerStatement, normalizeWhatsAppNumber, escapeHtml } from '@/lib/workerStatement';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { MobileListContainer, MobileListItem, MobileEmptyState } from '@/components/MobileList';
import { PageHeader } from '@/components/PageHeader';
import { Users, Plus, Pencil, Trash2, Search, Filter, Download, FileText, Printer, MessageCircle } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { toastDeletedWithUndo } from '@/lib/deleteUndoToast';
import { Pagination, PAGE_SIZE, clampPage } from '@/components/Pagination';
import { ViewToggle, ListViewMode } from '@/components/ViewToggle';
import { MobileFilterToggle } from '@/components/FilterToggle';
import { mobileFiltersClass, STICKY_FILTER_BAR_CLASS } from '@/lib/filterBar';

const roleLabels: Record<string, string> = {
  field_worker: 'Ouvrier', agronomist: 'Agronome', machine_operator: 'Conducteur', supervisor: 'Chef d\'équipe',
};

export default function Workers() {
  const { t, locale } = useI18n();
  const { toast } = useToast();
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [farms, setFarms] = useState<ReturnType<typeof dbStore.getFarms>>([]);
  const [tasks, setTasks] = useState<FarmTask[]>([]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Worker | null>(null);
  const [form, setForm] = useState({ farm_id: '', name: '', role: 'field_worker' as Worker['role'], phone_number: '', is_active: true });
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [errors, setErrors] = useState<{ name?: string; farm_id?: string }>({});
  const [duplicateWarning, setDuplicateWarning] = useState(false);
  const [statementWorker, setStatementWorker] = useState<Worker | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [roleFilter, setRoleFilter] = useState<'all' | Worker['role']>('all');
  const [page, setPage] = useState(1);
  const [viewMode, setViewMode] = useState<ListViewMode>('table');
  const [filtersOpen, setFiltersOpen] = useState(false);

  useEffect(() => {
    const refresh = () => {
      setWorkers(dbStore.getWorkers());
      setFarms(dbStore.getFarms());
      setTasks(dbStore.getTasks());
    };
    const unsub = dbStore.subscribe(refresh);
    refresh();
    return unsub;
  }, []);

  const openCreate = () => {
    setEditing(null);
    setErrors({});
    setDuplicateWarning(false);
    setForm({ farm_id: farms[0]?.id || '', name: '', role: 'field_worker', phone_number: '', is_active: true });
    setDialogOpen(true);
  };

  const openEdit = (w: Worker) => {
    setEditing(w);
    setErrors({});
    setDuplicateWarning(false);
    setForm({ farm_id: w.farm_id, name: w.name, role: w.role, phone_number: w.phone_number, is_active: w.is_active });
    setDialogOpen(true);
  };

  const saveNow = () => {
    dbStore.saveWorker({ ...form, id: editing?.id });
    setDialogOpen(false);
    setDuplicateWarning(false);
    toast({ title: editing ? t('common.successUpdated') : t('common.successCreated') });
  };

  const handleSave = () => {
    const nextErrors: typeof errors = {};
    if (!form.name.trim()) nextErrors.name = t('common.fieldRequired');
    if (!form.farm_id) nextErrors.farm_id = t('common.fieldRequired');
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;
    const digits = form.phone_number.replace(/[^\d]/g, '');
    const isDuplicate = digits.length >= 9
      && workers.some((w) => w.id !== editing?.id && w.phone_number.replace(/[^\d]/g, '') === digits);
    if (isDuplicate && !duplicateWarning) {
      setDuplicateWarning(true);
      return;
    }
    saveNow();
  };

  const handleDelete = () => {
    if (deleteId) { doDelete(deleteId); }
  };

  const doDelete = (id: string) => {
    const snapshot = workers.find((w) => w.id === id);
    dbStore.deleteWorker(id);
    setDeleteId(null);
    if (snapshot) {
      toastDeletedWithUndo(toast, t('common.successDeleted'), t('common.undo'), () => {
        dbStore.restoreWorker(snapshot);
        toast({ title: t('common.restored') });
      });
    } else {
      toast({ title: t('common.successDeleted') });
    }
  };

  const deletingWorker = workers.find((w) => w.id === deleteId);

  const statement = statementWorker ? buildWorkerStatement(tasks, statementWorker.id) : null;
  const statementFarmName = statementWorker
    ? farms.find((f) => f.id === statementWorker.farm_id)?.name || '—'
    : '—';

  const printStatement = () => {
    if (!statementWorker || !statement) return;
    const localeTag = locale === 'en' ? 'en-US' : 'fr-FR';
    const generatedOn = new Date().toLocaleDateString(localeTag, { day: 'numeric', month: 'long', year: 'numeric' });
    const entryRows = statement.entries
      .map((e) => `<tr><td>${escapeHtml(e.date || '—')}</td><td>${escapeHtml(e.taskTitle)}</td><td>${e.kind === 'advance' ? escapeHtml(t('workers.advance')) : escapeHtml(t('workers.wagePaid'))}</td><td style="text-align:right">${escapeHtml(formatFCFA(e.amount))}</td></tr>`)
      .join('');
    const pendingRows = statement.pendingEntries.length > 0
      ? `<h3>${escapeHtml(t('workers.pendingTasks'))}</h3><table><thead><tr><th>${escapeHtml(t('tasks.taskTitle'))}</th><th>${escapeHtml(t('financials.date'))}</th><th style="text-align:right">${escapeHtml(t('financials.amount'))}</th></tr></thead><tbody>${statement.pendingEntries.map((p) => `<tr><td>${escapeHtml(p.taskTitle)}</td><td>${escapeHtml(p.dueDate || '—')}</td><td style="text-align:right">${escapeHtml(formatFCFA(p.amount))}</td></tr>`).join('')}</tbody></table>`
      : '';
    const html = `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><title>${escapeHtml(t('workers.statementFor'))} — ${escapeHtml(statementWorker.name)}</title><style>body{font-family:Arial,sans-serif;margin:32px;color:#111}h1{font-size:20px;margin:0 0 4px}h3{margin-top:24px}table{width:100%;border-collapse:collapse;margin-top:8px}th,td{border:1px solid #ddd;padding:6px 8px;font-size:13px}th{background:#f3f4f6;text-align:left}.meta{color:#555;font-size:13px}.totals{margin-top:16px;font-size:14px}.totals div{display:flex;justify-content:space-between;max-width:420px;padding:2px 0}</style></head><body><h1>AgriApp — ${escapeHtml(t('workers.statementFor'))}</h1><p class="meta">${escapeHtml(statementWorker.name)} · ${escapeHtml(roleLabels[statementWorker.role] || statementWorker.role)} · ${escapeHtml(statementWorker.phone_number || '')}<br>${escapeHtml(statementFarmName)} — ${escapeHtml(generatedOn)}</p><table><thead><tr><th>${escapeHtml(t('financials.date'))}</th><th>${escapeHtml(t('tasks.taskTitle'))}</th><th>${escapeHtml(t('workers.entryType'))}</th><th style="text-align:right">${escapeHtml(t('financials.amount'))}</th></tr></thead><tbody>${entryRows || `<tr><td colspan="4">${escapeHtml(t('common.noData'))}</td></tr>`}</tbody></table>${pendingRows}<div class="totals"><div><span>${escapeHtml(t('workers.totalAdvances'))}</span><strong>${escapeHtml(formatFCFA(statement.totalAdvances))}</strong></div><div><span>${escapeHtml(t('workers.totalReceived'))}</span><strong>${escapeHtml(formatFCFA(statement.totalReceived))}</strong></div><div><span>${escapeHtml(t('workers.outstandingBalance'))}</span><strong>${escapeHtml(formatFCFA(statement.outstanding))}</strong></div></div></body></html>`;
    const win = window.open('', '_blank');
    if (!win) return;
    win.document.write(html);
    win.document.close();
    win.focus();
    win.print();
  };

  const shareStatementWhatsApp = () => {
    if (!statementWorker || !statement) return;
    const number = normalizeWhatsAppNumber(statementWorker.phone_number || '');
    if (!number) {
      toast({ title: `${t('workers.phone')}: ${t('common.fieldRequired')}`, variant: 'destructive' });
      return;
    }
    const lines = [
      `${t('workers.statementFor')} — ${statementWorker.name}`,
      `${t('workers.totalReceived')}: ${formatFCFA(statement.totalReceived)}`,
      `${t('workers.totalAdvances')}: ${formatFCFA(statement.totalAdvances)}`,
      `${t('workers.outstandingBalance')}: ${formatFCFA(statement.outstanding)}`,
    ];
    window.open(`https://wa.me/${number}?text=${encodeURIComponent(lines.join('\n'))}`, '_blank');
  };

  const handleToggleActive = (w: Worker) => {
    dbStore.saveWorker({ ...w, is_active: !w.is_active });
    toast({ title: w.is_active ? t('workers.inactive') : t('workers.active') });
  };

  const filteredWorkers = workers.filter((w) => {
    const q = search.trim().toLowerCase();
    const matchesSearch = !q || w.name.toLowerCase().includes(q) || w.phone_number.toLowerCase().includes(q);
    const matchesStatus = statusFilter === 'all' || (statusFilter === 'active' ? w.is_active : !w.is_active);
    const matchesRole = roleFilter === 'all' || w.role === roleFilter;
    return matchesSearch && matchesStatus && matchesRole;
  });

  useEffect(() => {
    setPage(1);
  }, [search, statusFilter, roleFilter]);

  const filtersActive = !!search.trim() || statusFilter !== 'all' || roleFilter !== 'all';
  const filtersCount = (statusFilter !== 'all' ? 1 : 0) + (roleFilter !== 'all' ? 1 : 0);
  const clearFilters = () => { setSearch(''); setStatusFilter('all'); setRoleFilter('all'); };

  const cp = clampPage(page, filteredWorkers.length);
  const paginatedWorkers = filteredWorkers.slice((cp - 1) * PAGE_SIZE, cp * PAGE_SIZE);

  const exportWorkersCsv = () => {
    downloadCsv(
      `ouvriers-${new Date().toISOString().split('T')[0]}.csv`,
      [t('workers.name'), t('workers.role'), t('workers.phone'), t('workers.totalReceived')],
      filteredWorkers.map((w) => [w.name, roleLabels[w.role] || w.role, w.phone_number, workerTotalReceived(tasks, w.id)]),
    );
  };

  return (
    <MainLayout>
      <div className="space-y-6">
        <PageHeader icon={Users} title={t('workers.title')} subtitle={t('workers.subtitle')}>
          <Button onClick={openCreate} className="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-700"><Plus className="h-4 w-4 mr-2" />{t('workers.addWorker')}</Button>
        </PageHeader>

        <Card>
          <CardContent className="p-0">
            <div className={`${STICKY_FILTER_BAR_CLASS} flex flex-col gap-3 p-4 sm:flex-row`}>
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  placeholder={t('common.searchPlaceholder')}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-10"
                />
              </div>
              <MobileFilterToggle open={filtersOpen} count={filtersCount} label={t('common.filters')} onToggle={() => setFiltersOpen((o) => !o)} />
              <div className={mobileFiltersClass(filtersOpen)}>
                <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as typeof statusFilter)}>
                  <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t('common.filterAll')}</SelectItem>
                    <SelectItem value="active">{t('workers.active')}</SelectItem>
                    <SelectItem value="inactive">{t('workers.inactive')}</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={roleFilter} onValueChange={(v) => setRoleFilter(v as typeof roleFilter)}>
                  <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t('common.filterAll')}</SelectItem>
                    {Object.entries(roleLabels).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 px-4 pt-3">
              {filtersActive && (
                <Button variant="outline" size="sm" onClick={clearFilters}><Filter className="h-4 w-4 mr-1" />{t('financials.clearFilters')}</Button>
              )}
              <Button variant="outline" size="sm" onClick={exportWorkersCsv}><Download className="h-4 w-4 mr-1" />{t('common.exportCsv')}</Button>
              <ViewToggle mode={viewMode} onChange={setViewMode} />
            </div>
            {viewMode === 'grid' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 px-4">
                {paginatedWorkers.length === 0 ? (
                  <p className="col-span-full flex flex-col items-center gap-3 py-6 text-center text-slate-500">
                    <span>{t('common.noData')}</span>
                    {filtersActive ? (
                      <Button variant="outline" onClick={clearFilters}><Filter className="h-4 w-4 mr-2" />{t('financials.clearFilters')}</Button>
                    ) : (
                      <Button onClick={openCreate} className="bg-emerald-600 hover:bg-emerald-700"><Plus className="h-4 w-4 mr-2" />{t('workers.addWorker')}</Button>
                    )}
                  </p>
                ) : paginatedWorkers.map((w) => (
                  <Card key={w.id} className="py-3">
                    <CardContent className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-semibold text-sm text-slate-800 dark:text-slate-200 truncate">{w.name}</p>
                        <div className="flex items-center gap-1 shrink-0">
                          <Switch checked={w.is_active} onCheckedChange={() => handleToggleActive(w)} aria-label={t('workers.status')} className="data-[state=checked]:bg-emerald-600" />
                          <Button variant="ghost" size="icon" className="h-11 w-11" aria-label={t('common.edit')} onClick={() => openEdit(w)}><Pencil className="h-4 w-4" /></Button><Button variant="ghost" size="icon" className="h-11 w-11" aria-label={t('workers.statement')} onClick={() => setStatementWorker(w)}><FileText className="h-4 w-4" /></Button>
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button variant="ghost" size="icon" className="h-11 w-11" aria-label={t('common.delete')} onClick={() => setDeleteId(w.id)}><Trash2 className="h-4 w-4 text-red-500" /></Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader><AlertDialogTitle>{t('common.confirm')}</AlertDialogTitle><AlertDialogDescription>{t('common.areYouSure')}{deletingWorker ? <> «{deletingWorker.name}».</> : null} {t('common.deleteUndoHint')}</AlertDialogDescription></AlertDialogHeader>
                              <AlertDialogFooter><AlertDialogCancel onClick={() => setDeleteId(null)}>{t('common.cancel')}</AlertDialogCancel><AlertDialogAction onClick={handleDelete}>{t('common.delete')}</AlertDialogAction></AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                        <Badge variant="secondary">{roleLabels[w.role] || w.role}</Badge>
                        <span className={w.is_active ? 'text-emerald-700 font-medium' : 'text-slate-400'}>{w.is_active ? t('workers.active') : t('workers.inactive')}</span>
                        <span>{w.total_tasks_completed} tâches terminées</span>
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-500">{t('workers.totalReceived')}</span>
                        <span className="font-semibold text-slate-800 dark:text-slate-200">{formatFCFA(workerTotalReceived(tasks, w.id))}</span>
                      </div>
                      <p className="text-sm text-slate-500">{w.phone_number || '—'}</p>
                    </CardContent>
                  </Card>
                ))}
              </div>
            ) : (
            <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('workers.name')}</TableHead>
                  <TableHead>{t('workers.role')}</TableHead>
                  <TableHead>{t('workers.phone')}</TableHead>
                  <TableHead>{t('workers.tasksCompleted')}</TableHead>
                  <TableHead>{t('workers.totalReceived')}</TableHead>
                  <TableHead>{t('workers.status')}</TableHead>
                  <TableHead className="text-right">{t('common.actions')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedWorkers.length === 0 ? (
                  <TableRow><TableCell colSpan={7} className="text-center py-8 text-slate-500"><span className="flex flex-col items-center gap-3"><span>{t('common.noData')}</span>{filtersActive ? <Button variant="outline" onClick={clearFilters}><Filter className="h-4 w-4 mr-2" />{t('financials.clearFilters')}</Button> : <Button onClick={openCreate} className="bg-emerald-600 hover:bg-emerald-700"><Plus className="h-4 w-4 mr-2" />{t('workers.addWorker')}</Button>}</span></TableCell></TableRow>
                ) : paginatedWorkers.map((w) => (
                  <TableRow key={w.id}>
                    <TableCell className="font-medium">{w.name}</TableCell>
                    <TableCell><Badge variant="secondary">{roleLabels[w.role] || w.role}</Badge></TableCell>
                    <TableCell>{w.phone_number}</TableCell>
                    <TableCell>{w.total_tasks_completed}</TableCell>
                    <TableCell className="font-semibold">{formatFCFA(workerTotalReceived(tasks, w.id))}</TableCell>
                    <TableCell><Badge className={w.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'}>{w.is_active ? t('workers.active') : t('workers.inactive')}</Badge></TableCell>
                    <TableCell className="text-right space-x-2">
                      <Switch
                        checked={w.is_active}
                        onCheckedChange={() => handleToggleActive(w)}
                        aria-label={t('workers.status')}
                        className="mr-1 data-[state=checked]:bg-emerald-600"
                      />
                      <Button variant="ghost" size="icon" className="h-11 w-11" aria-label={t('common.edit')} onClick={() => openEdit(w)}><Pencil className="h-4 w-4" /></Button><Button variant="ghost" size="icon" className="h-11 w-11" aria-label={t('workers.statement')} onClick={() => setStatementWorker(w)}><FileText className="h-4 w-4" /></Button>
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-11 w-11" aria-label={t('common.delete')} onClick={() => setDeleteId(w.id)}><Trash2 className="h-4 w-4 text-red-500" /></Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader><AlertDialogTitle>{t('common.confirm')}</AlertDialogTitle><AlertDialogDescription>{t('common.areYouSure')}{deletingWorker ? <> «{deletingWorker.name}».</> : null} {t('common.deleteUndoHint')}</AlertDialogDescription></AlertDialogHeader>
                          <AlertDialogFooter><AlertDialogCancel onClick={() => setDeleteId(null)}>{t('common.cancel')}</AlertDialogCancel><AlertDialogAction onClick={handleDelete}>{t('common.delete')}</AlertDialogAction></AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
              </div>
            )}
            <MobileListContainer>
              {paginatedWorkers.map((w) => (
                <MobileListItem key={w.id} onEdit={() => openEdit(w)} onDelete={() => doDelete(w.id)} deleteConfirmLabel={w.name}>
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold text-sm text-slate-800 dark:text-slate-200 truncate">{w.name}</p>
                    <Badge className={w.is_active ? 'bg-emerald-100 text-emerald-800 shrink-0' : 'bg-slate-100 text-slate-600 shrink-0'}>
                      {w.is_active ? t('workers.active') : t('workers.inactive')}
                    </Badge>
                  </div>
                  <p className="text-sm text-slate-500 truncate">{w.phone_number || '—'}</p>
                  <div className="flex flex-wrap items-center gap-1.5 pt-1 text-xs text-slate-500">
                    <Badge variant="secondary">{roleLabels[w.role] || w.role}</Badge>
                    <span>{w.total_tasks_completed} tâches terminées</span>
                  </div>
                  <p className="text-xs text-slate-500 pt-1">
                    {t('workers.totalReceived')} : <span className="font-semibold text-slate-700 dark:text-slate-200">{formatFCFA(workerTotalReceived(tasks, w.id))}</span>
                  </p>
                </MobileListItem>
              ))}
            </MobileListContainer>
            {paginatedWorkers.length === 0 && <MobileEmptyState message={t('common.noData')} action={filtersActive ? <Button variant="outline" onClick={clearFilters}><Filter className="h-4 w-4 mr-2" />{t('financials.clearFilters')}</Button> : <Button onClick={openCreate} className="bg-emerald-600 hover:bg-emerald-700"><Plus className="h-4 w-4 mr-2" />{t('workers.addWorker')}</Button>} />}
            <Pagination total={filteredWorkers.length} page={cp} onPageChange={setPage} />
          </CardContent>
        </Card>

        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogContent>
            <DialogHeader><DialogTitle>{editing ? t('workers.editWorker') : t('workers.addWorker')}</DialogTitle></DialogHeader>
            <div className="space-y-4">
              <div><Label htmlFor="wrk-name">{t('workers.name')}</Label><Input id="wrk-name" value={form.name} onChange={(e) => { setForm({ ...form, name: e.target.value }); setErrors((p) => ({ ...p, name: undefined })); }} aria-invalid={!!errors.name} aria-describedby={errors.name ? 'wrk-name-error' : undefined} />{errors.name && <p id="wrk-name-error" role="alert" className="mt-1 text-xs text-red-600">{errors.name}</p>}</div>
              <div className="grid grid-cols-2 gap-4">
                <div><Label>{t('workers.role')}</Label>
                  <Select value={form.role} onValueChange={(v) => setForm({ ...form, role: v as Worker['role'] })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>{Object.entries(roleLabels).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div><Label>{t('plots.farm')}</Label>
                  <Select value={form.farm_id} onValueChange={(v) => { setForm({ ...form, farm_id: v }); setErrors((p) => ({ ...p, farm_id: undefined })); }}>
                    <SelectTrigger aria-invalid={!!errors.farm_id} aria-describedby={errors.farm_id ? 'wrk-farm-error' : undefined}><SelectValue placeholder={t('plots.farm')} /></SelectTrigger>
                    <SelectContent>{farms.map((f) => <SelectItem key={f.id} value={f.id}>{f.name}</SelectItem>)}</SelectContent>
                  </Select>
                  {errors.farm_id && <p id="wrk-farm-error" role="alert" className="mt-1 text-xs text-red-600">{errors.farm_id}</p>}
                </div>
              </div>
              <div className="grid grid-cols-1 gap-4">
                <div><Label>{t('workers.phone')}</Label><Input value={form.phone_number} onChange={(e) => setForm({ ...form, phone_number: e.target.value })} placeholder="+237 6XX XXX XXX" /></div>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-slate-200 px-4 py-3">
                <div>
                  <Label className="font-medium">{t('workers.status')}</Label>
                  <p className="text-xs text-slate-500">{form.is_active ? t('workers.active') : t('workers.inactive')}</p>
                </div>
                <Switch
                  checked={form.is_active}
                  onCheckedChange={(v) => setForm({ ...form, is_active: v })}
                  className="data-[state=checked]:bg-emerald-600"
                />
              </div>
              {duplicateWarning && (
                <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                  {t('common.duplicatePhone')}
                </div>
              )}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setDialogOpen(false)}>{t('common.cancel')}</Button>
              <Button onClick={handleSave} className="bg-emerald-600 hover:bg-emerald-700">{duplicateWarning ? t('common.saveAnyway') : t('common.save')}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={!!statementWorker} onOpenChange={(o) => { if (!o) setStatementWorker(null); }}>
          <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{t('workers.statement')} — {statementWorker?.name}</DialogTitle>
            </DialogHeader>
            {statement && statementWorker && (
              <div className="space-y-4">
                <p className="text-sm text-slate-500">
                  {roleLabels[statementWorker.role] || statementWorker.role} · {statementWorker.phone_number || '—'} · {statementFarmName}
                </p>
                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-lg bg-emerald-50 p-3 text-center dark:bg-emerald-950/40">
                    <p className="text-[11px] font-semibold uppercase text-emerald-700">{t('workers.totalReceived')}</p>
                    <p className="mt-1 text-base font-bold text-emerald-700">{formatFCFA(statement.totalReceived)}</p>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-3 text-center dark:bg-slate-800/60">
                    <p className="text-[11px] font-semibold uppercase text-slate-500">{t('workers.totalAdvances')}</p>
                    <p className="mt-1 text-base font-bold text-slate-700 dark:text-slate-100">{formatFCFA(statement.totalAdvances)}</p>
                  </div>
                  <div className="rounded-lg bg-amber-50 p-3 text-center dark:bg-amber-950/40">
                    <p className="text-[11px] font-semibold uppercase text-amber-700">{t('workers.outstandingBalance')}</p>
                    <p className="mt-1 text-base font-bold text-amber-700">{formatFCFA(statement.outstanding)}</p>
                  </div>
                </div>
                {statement.entries.length === 0 ? (
                  <p className="py-4 text-center text-sm text-slate-500">{t('common.noData')}</p>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t('financials.date')}</TableHead>
                        <TableHead>{t('tasks.taskTitle')}</TableHead>
                        <TableHead>{t('workers.entryType')}</TableHead>
                        <TableHead className="text-right">{t('financials.amount')}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {statement.entries.map((entry, idx) => (
                        <TableRow key={idx}>
                          <TableCell>{entry.date || '—'}</TableCell>
                          <TableCell className="whitespace-normal break-words">{entry.taskTitle}</TableCell>
                          <TableCell>
                            <Badge className={entry.kind === 'advance' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}>
                              {entry.kind === 'advance' ? t('workers.advance') : t('workers.wagePaid')}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right">{formatFCFA(entry.amount)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
                {statement.pendingEntries.length > 0 && (
                  <div>
                    <p className="mb-2 text-sm font-semibold text-slate-700 dark:text-slate-200">{t('workers.pendingTasks')}</p>
                    <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-700">
                      {statement.pendingEntries.map((pending, idx) => (
                        <div key={idx} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                          <span className="min-w-0">
                            <span className="block truncate font-medium text-slate-800 dark:text-slate-100">{pending.taskTitle}</span>
                            <span className="block text-xs text-slate-400">{pending.dueDate || '—'}</span>
                          </span>
                          <span className="shrink-0 font-semibold text-amber-700">{formatFCFA(pending.amount)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
            <DialogFooter>
              <Button variant="outline" onClick={shareStatementWhatsApp}>
                <MessageCircle className="mr-2 h-4 w-4" />{t('workers.whatsappSend')}
              </Button>
              <Button onClick={printStatement} className="bg-emerald-600 hover:bg-emerald-700">
                <Printer className="mr-2 h-4 w-4" />{t('workers.printStatement')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </MainLayout>
  );
}
