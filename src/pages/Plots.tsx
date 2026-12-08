import { useEffect, useState } from 'react';
import { MainLayout } from '@/components/MainLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useI18n } from '@/context/I18nProvider';
import { dbStore } from '@/services/store';
import { Plot } from '@/types/database';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { MobileListContainer, MobileListItem, MobileEmptyState } from '@/components/MobileList';
import { PageHeader } from '@/components/PageHeader';
import { Grid as GridIcon, Plus, Pencil, Trash2, Search, Filter } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { toastDeletedWithUndo } from '@/lib/deleteUndoToast';
import { Pagination, PAGE_SIZE, clampPage } from '@/components/Pagination';
import { ViewToggle, ListViewMode } from '@/components/ViewToggle';

const statusColors: Record<string, string> = {
  active: 'bg-emerald-100 text-emerald-800',
  fallow: 'bg-amber-100 text-amber-800',
  preparing: 'bg-blue-100 text-blue-800',
  inactive: 'bg-slate-100 text-slate-600',
};

export default function Plots() {
  const { t } = useI18n();
  const { toast } = useToast();
  const [, setTick] = useState(0);
  const [plots, setPlots] = useState<Plot[]>([]);
  const [farms, setFarms] = useState<ReturnType<typeof dbStore.getFarms>>([]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingPlot, setEditingPlot] = useState<Plot | null>(null);
  const [form, setForm] = useState({ farm_id: '', name: '', size_in_hectares: 1, soil_type: 'Volcanique', status: 'active' as Plot['status'] });
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | Plot['status']>('all');
  const [page, setPage] = useState(1);
  const [viewMode, setViewMode] = useState<ListViewMode>('table');

  const filteredPlots = plots.filter((plot) => {
    const q = search.trim().toLowerCase();
    const farmName = (farms.find((f) => f.id === plot.farm_id)?.name || '').toLowerCase();
    const matchesSearch = !q
      || plot.name.toLowerCase().includes(q)
      || (plot.soil_type || '').toLowerCase().includes(q)
      || farmName.includes(q);
    const matchesStatus = statusFilter === 'all' || plot.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  useEffect(() => { setPage(1); }, [search, statusFilter]);

  const filtersActive = !!search.trim() || statusFilter !== 'all';
  const clearFilters = () => { setSearch(''); setStatusFilter('all'); };

  const cp = clampPage(page, filteredPlots.length);
  const paginatedPlots = filteredPlots.slice((cp - 1) * PAGE_SIZE, cp * PAGE_SIZE);

  useEffect(() => {
    const unsub = dbStore.subscribe(() => setTick((p) => p + 1));
    setPlots(dbStore.getPlots());
    setFarms(dbStore.getFarms());
    return unsub;
  }, []);

  useEffect(() => {
    setPlots(dbStore.getPlots());
    setFarms(dbStore.getFarms());
  }, [dialogOpen, deleteId]);

  const openCreate = () => {
    setEditingPlot(null);
    setForm({ farm_id: farms[0]?.id || '', name: '', size_in_hectares: 1, soil_type: 'Volcanique', status: 'active' });
    setDialogOpen(true);
  };

  const openEdit = (plot: Plot) => {
    setEditingPlot(plot);
    setForm({ farm_id: plot.farm_id, name: plot.name, size_in_hectares: plot.size_in_hectares, soil_type: plot.soil_type, status: plot.status });
    setDialogOpen(true);
  };

  const handleSave = () => {
    if (!form.farm_id) return;
    dbStore.savePlot({ ...form, id: editingPlot?.id });
    setDialogOpen(false);
    toast({ title: editingPlot ? t('common.successUpdated') : t('common.successCreated') });
  };

  const handleDelete = () => {
    if (deleteId) {
      doDelete(deleteId);
    }
  };

  const doDelete = (id: string) => {
    const snapshot = plots.find((p) => p.id === id);
    dbStore.deletePlot(id);
    setDeleteId(null);
    if (snapshot) {
      toastDeletedWithUndo(toast, t('common.successDeleted'), t('common.undo'), () => {
        dbStore.restorePlot(snapshot);
        toast({ title: t('common.restored') });
      });
    } else {
      toast({ title: t('common.successDeleted') });
    }
  };

  const deletingPlot = plots.find((p) => p.id === deleteId);

  const getFarmName = (farmId: string) => farms.find((f) => f.id === farmId)?.name || '—';

  const statusLabel = (s: string) => {
    const map: Record<string, string> = { active: t('plots.statusActive'), fallow: t('plots.statusFallow'), preparing: t('plots.statusPreparing'), inactive: t('plots.statusInactive') };
    return map[s] || s;
  };

  return (
    <MainLayout>
      <div className="space-y-6">
        <PageHeader icon={GridIcon} title={t('plots.title')} subtitle={t('plots.subtitle')}>
          <Button onClick={openCreate} className="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-700">
            <Plus className="h-4 w-4 mr-2" />
            {t('plots.addPlot')}
          </Button>
        </PageHeader>

        <Card>
          <CardContent className="p-0 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 px-4 pt-3">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input placeholder={t('common.searchPlaceholder')} value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10" aria-label={t('common.searchPlaceholder')} />
              </div>
              <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as typeof statusFilter)}>
                <SelectTrigger className="w-full sm:w-44"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t('common.filterAll')}</SelectItem>
                  {(['active', 'fallow', 'preparing', 'inactive'] as const).map((s) => (
                    <SelectItem key={s} value={s}>{statusLabel(s)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {filtersActive && (
                <Button variant="outline" size="sm" onClick={clearFilters}><Filter className="h-4 w-4 mr-1" />{t('financials.clearFilters')}</Button>
              )}
              <div className="flex justify-end">
                <ViewToggle mode={viewMode} onChange={setViewMode} />
              </div>
            </div>
            {viewMode === 'grid' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 px-4">
                {paginatedPlots.length === 0 ? (
                  <p className="col-span-full flex flex-col items-center gap-3 py-6 text-center text-slate-500">
                    <span>{t('common.noData')}</span>
                    {filtersActive ? (
                      <Button variant="outline" onClick={clearFilters}><Filter className="h-4 w-4 mr-2" />{t('financials.clearFilters')}</Button>
                    ) : (
                      <Button onClick={openCreate} className="bg-emerald-600 hover:bg-emerald-700"><Plus className="h-4 w-4 mr-2" />{t('plots.addPlot')}</Button>
                    )}
                  </p>
                ) : (
                  paginatedPlots.map((plot) => (
                    <Card key={plot.id} className="py-3">
                      <CardContent className="p-4 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-semibold text-sm text-slate-800 dark:text-slate-200 truncate">{plot.name}</p>
                          <div className="flex items-center gap-1 shrink-0">
                            <Button variant="ghost" size="icon" className="h-11 w-11" aria-label={t('common.edit')} onClick={() => openEdit(plot)}>
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <AlertDialog>
                              <AlertDialogTrigger asChild>
                                <Button variant="ghost" size="icon" className="h-11 w-11" aria-label={t('common.delete')} onClick={() => setDeleteId(plot.id)}>
                                  <Trash2 className="h-4 w-4 text-red-500" />
                                </Button>
                              </AlertDialogTrigger>
                              <AlertDialogContent>
                                <AlertDialogHeader>
                                  <AlertDialogTitle>{t('common.confirm')}</AlertDialogTitle>
                                  <AlertDialogDescription>{t('common.areYouSure')}{deletingPlot ? <> «{deletingPlot.name}».</> : null} {t('common.deleteUndoHint')}</AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                  <AlertDialogCancel onClick={() => setDeleteId(null)}>{t('common.cancel')}</AlertDialogCancel>
                                  <AlertDialogAction onClick={handleDelete}>{t('common.delete')}</AlertDialogAction>
                                </AlertDialogFooter>
                              </AlertDialogContent>
                            </AlertDialog>
                          </div>
                        </div>
                        <p className="text-xs text-slate-500 truncate">{getFarmName(plot.farm_id)}</p>
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="secondary">{plot.size_in_hectares} ha</Badge>
                          <Badge variant="secondary">{plot.soil_type}</Badge>
                          <Badge className={statusColors[plot.status] || ''}>{statusLabel(plot.status)}</Badge>
                        </div>
                      </CardContent>
                    </Card>
                  ))
                )}
              </div>
            ) : (
            <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('plots.name')}</TableHead>
                  <TableHead>{t('plots.farm')}</TableHead>
                  <TableHead>{t('plots.size')}</TableHead>
                  <TableHead>{t('plots.soilType')}</TableHead>
                  <TableHead>{t('plots.status')}</TableHead>
                  <TableHead className="text-right">{t('common.actions')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedPlots.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-8 text-slate-500"><span className="flex flex-col items-center gap-3"><span>{t('common.noData')}</span>{filtersActive ? <Button variant="outline" onClick={clearFilters}><Filter className="h-4 w-4 mr-2" />{t('financials.clearFilters')}</Button> : <Button onClick={openCreate} className="bg-emerald-600 hover:bg-emerald-700"><Plus className="h-4 w-4 mr-2" />{t('plots.addPlot')}</Button>}</span></TableCell>
                  </TableRow>
                ) : (
                  paginatedPlots.map((plot) => (
                    <TableRow key={plot.id}>
                      <TableCell className="font-medium">{plot.name}</TableCell>
                      <TableCell>{getFarmName(plot.farm_id)}</TableCell>
                      <TableCell>{plot.size_in_hectares} ha</TableCell>
                      <TableCell>{plot.soil_type}</TableCell>
                      <TableCell><Badge className={statusColors[plot.status] || ''}>{statusLabel(plot.status)}</Badge></TableCell>
                      <TableCell className="text-right space-x-2">
                        <Button variant="ghost" size="icon" className="h-11 w-11" aria-label={t('common.edit')} onClick={() => openEdit(plot)}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-11 w-11" aria-label={t('common.delete')} onClick={() => setDeleteId(plot.id)}>
                              <Trash2 className="h-4 w-4 text-red-500" />
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>{t('common.confirm')}</AlertDialogTitle>
                              <AlertDialogDescription>{t('common.areYouSure')}{deletingPlot ? <> «{deletingPlot.name}».</> : null} {t('common.deleteUndoHint')}</AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel onClick={() => setDeleteId(null)}>{t('common.cancel')}</AlertDialogCancel>
                              <AlertDialogAction onClick={handleDelete}>{t('common.delete')}</AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
              </div>
            )}
            <MobileListContainer>
              {paginatedPlots.map((plot) => (
                <MobileListItem key={plot.id} onEdit={() => openEdit(plot)} onDelete={() => doDelete(plot.id)} deleteConfirmLabel={plot.name}>
                  <p className="font-semibold text-sm text-slate-800 dark:text-slate-200 truncate">{plot.name}</p>
                  <p className="text-sm text-slate-500 truncate">{getFarmName(plot.farm_id)}</p>
                  <div className="flex flex-wrap items-center gap-1.5 pt-1 text-xs text-slate-500">
                    <span>{plot.size_in_hectares} ha</span>
                    <span className="text-slate-300">·</span>
                    <span>{plot.soil_type}</span>
                    <Badge className={statusColors[plot.status] || ''}>{statusLabel(plot.status)}</Badge>
                  </div>
                </MobileListItem>
              ))}
            </MobileListContainer>
            {paginatedPlots.length === 0 && <MobileEmptyState message={t('common.noData')} action={filtersActive ? <Button variant="outline" onClick={clearFilters}><Filter className="h-4 w-4 mr-2" />{t('financials.clearFilters')}</Button> : <Button onClick={openCreate} className="bg-emerald-600 hover:bg-emerald-700"><Plus className="h-4 w-4 mr-2" />{t('plots.addPlot')}</Button>} />}
            <Pagination total={filteredPlots.length} page={cp} onPageChange={setPage} />
          </CardContent>
        </Card>

        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{editingPlot ? t('plots.editPlot') : t('plots.addPlot')}</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div>
                <Label>{t('plots.farm')}</Label>
                <Select value={form.farm_id} onValueChange={(v) => setForm({ ...form, farm_id: v })}>
                  <SelectTrigger><SelectValue placeholder={t('plots.farm')} /></SelectTrigger>
                  <SelectContent>
                    {farms.map((f) => <SelectItem key={f.id} value={f.id}>{f.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>{t('plots.name')}</Label>
                <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label>{t('plots.size')}</Label>
                  <Input type="number" min={0.1} step={0.1} value={form.size_in_hectares} onChange={(e) => setForm({ ...form, size_in_hectares: parseFloat(e.target.value) || 0 })} />
                </div>
                <div>
                  <Label>{t('plots.soilType')}</Label>
                  <Select value={form.soil_type} onValueChange={(v) => setForm({ ...form, soil_type: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {['Volcanique', 'Ferrallitique', 'Argilo-limoneux', 'Sablonneux', 'Alluvial'].map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div>
                <Label>{t('plots.status')}</Label>
                <Select value={form.status} onValueChange={(v) => setForm({ ...form, status: v as Plot['status'] })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(['active', 'fallow', 'preparing', 'inactive'] as const).map((s) => <SelectItem key={s} value={s}>{statusLabel(s)}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setDialogOpen(false)}>{t('common.cancel')}</Button>
              <Button onClick={handleSave} className="bg-emerald-600 hover:bg-emerald-700">{t('common.save')}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </MainLayout>
  );
}
