import { useEffect, useState } from 'react';
import { MainLayout } from '@/components/MainLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useI18n } from '@/context/I18nProvider';
import { dbStore } from '@/services/store';
import { Farm } from '@/types/database';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { MobileListContainer, MobileListItem, MobileEmptyState } from '@/components/MobileList';
import { PageHeader } from '@/components/PageHeader';
import { Tractor, Plus, Pencil, Trash2, Search, Filter } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { Pagination, PAGE_SIZE, clampPage } from '@/components/Pagination';
import { ViewToggle, ListViewMode } from '@/components/ViewToggle';

export default function Farms() {
  const { t } = useI18n();
  const { toast } = useToast();
  const [, setTick] = useState(0);
  const [farms, setFarms] = useState<Farm[]>([]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingFarm, setEditingFarm] = useState<Farm | null>(null);
  const [form, setForm] = useState({ name: '', location: '', size_in_hectares: 1, description: '' });
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [viewMode, setViewMode] = useState<ListViewMode>('table');

  const filteredFarms = farms.filter((farm) => {
    const q = search.trim().toLowerCase();
    return !q
      || farm.name.toLowerCase().includes(q)
      || (farm.location || '').toLowerCase().includes(q)
      || (farm.description || '').toLowerCase().includes(q);
  });

  useEffect(() => { setPage(1); }, [search]);

  const filtersActive = !!search.trim();
  const clearFilters = () => setSearch('');

  const cp = clampPage(page, filteredFarms.length);
  const paginatedFarms = filteredFarms.slice((cp - 1) * PAGE_SIZE, cp * PAGE_SIZE);

  useEffect(() => {
    const unsub = dbStore.subscribe(() => setTick((p) => p + 1));
    setFarms(dbStore.getFarms());
    return unsub;
  }, []);

  useEffect(() => {
    setFarms(dbStore.getFarms());
  }, [dialogOpen, deleteId]);

  const openCreate = () => {
    setEditingFarm(null);
    setForm({ name: '', location: '', size_in_hectares: 1, description: '' });
    setDialogOpen(true);
  };

  const openEdit = (farm: Farm) => {
    setEditingFarm(farm);
    setForm({ name: farm.name, location: farm.location, size_in_hectares: farm.size_in_hectares, description: farm.description || '' });
    setDialogOpen(true);
  };

  const handleSave = () => {
    dbStore.saveFarm({ ...form, id: editingFarm?.id });
    setDialogOpen(false);
    toast({ title: editingFarm ? t('common.successUpdated') : t('common.successCreated') });
  };

  const handleDelete = () => {
    if (deleteId) {
      doDelete(deleteId);
    }
  };

  const doDelete = (id: string) => {
    dbStore.deleteFarm(id);
    setDeleteId(null);
    toast({ title: t('common.successDeleted') });
  };

  const deletingFarm = farms.find((f) => f.id === deleteId);

  return (
    <MainLayout>
      <div className="space-y-6">
        <PageHeader icon={Tractor} title={t('farms.title')} subtitle={t('farms.subtitle')}>
          <Button onClick={openCreate} className="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-700">
            <Plus className="h-4 w-4 mr-2" />
            {t('farms.addFarm')}
          </Button>
        </PageHeader>

        <Card>
          <CardContent className="p-0 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 px-4 pt-3">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input placeholder={t('common.searchPlaceholder')} value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10" aria-label={t('common.searchPlaceholder')} />
              </div>
              {filtersActive && (
                <Button variant="outline" size="sm" onClick={clearFilters}><Filter className="h-4 w-4 mr-1" />{t('financials.clearFilters')}</Button>
              )}
              <div className="flex justify-end">
                <ViewToggle mode={viewMode} onChange={setViewMode} />
              </div>
            </div>
            {viewMode === 'grid' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 px-4">
                {paginatedFarms.length === 0 ? (
                  <p className="col-span-full flex flex-col items-center gap-3 py-6 text-center text-slate-500">
                    <span>{t('common.noData')}</span>
                    {filtersActive ? (
                      <Button variant="outline" onClick={clearFilters}><Filter className="h-4 w-4 mr-2" />{t('financials.clearFilters')}</Button>
                    ) : (
                      <Button onClick={openCreate} className="bg-emerald-600 hover:bg-emerald-700"><Plus className="h-4 w-4 mr-2" />{t('farms.addFarm')}</Button>
                    )}
                  </p>
                ) : (
                  paginatedFarms.map((farm) => (
                    <Card key={farm.id} className="py-3">
                      <CardContent className="p-4 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-semibold text-sm text-slate-800 dark:text-slate-200 truncate">{farm.name}</p>
                          <div className="flex items-center gap-1 shrink-0">
                            <Button variant="ghost" size="icon" className="h-11 w-11" aria-label={t('common.edit')} onClick={() => openEdit(farm)}>
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <AlertDialog>
                              <AlertDialogTrigger asChild>
                                <Button variant="ghost" size="icon" className="h-11 w-11" aria-label={t('common.delete')} onClick={() => setDeleteId(farm.id)}>
                                  <Trash2 className="h-4 w-4 text-red-500" />
                                </Button>
                              </AlertDialogTrigger>
                              <AlertDialogContent>
                                <AlertDialogHeader>
                                  <AlertDialogTitle>{t('common.confirm')}</AlertDialogTitle>
                                  <AlertDialogDescription>{t('common.areYouSure')}{deletingFarm ? <> «{deletingFarm.name}».</> : null}</AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                  <AlertDialogCancel onClick={() => setDeleteId(null)}>{t('common.cancel')}</AlertDialogCancel>
                                  <AlertDialogAction onClick={handleDelete}>{t('common.delete')}</AlertDialogAction>
                                </AlertDialogFooter>
                              </AlertDialogContent>
                            </AlertDialog>
                          </div>
                        </div>
                        <p className="text-xs text-slate-500 truncate">{farm.location || '—'}</p>
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="secondary">{farm.plots} parcelle{farm.plots > 1 ? 's' : ''}</Badge>
                          <Badge variant="secondary">{farm.size_in_hectares} ha</Badge>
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
                  <TableHead>{t('farms.name')}</TableHead>
                  <TableHead>{t('farms.location')}</TableHead>
                  <TableHead>{t('farms.hectares')}</TableHead>
                  <TableHead>{t('farms.plotsCount')}</TableHead>
                  <TableHead className="text-right">{t('common.actions')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedFarms.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center py-8 text-slate-500"><span className="flex flex-col items-center gap-3"><span>{t('common.noData')}</span>{filtersActive ? <Button variant="outline" onClick={clearFilters}><Filter className="h-4 w-4 mr-2" />{t('financials.clearFilters')}</Button> : <Button onClick={openCreate} className="bg-emerald-600 hover:bg-emerald-700"><Plus className="h-4 w-4 mr-2" />{t('farms.addFarm')}</Button>}</span></TableCell>
                  </TableRow>
                ) : (
                  paginatedFarms.map((farm) => (
                    <TableRow key={farm.id}>
                      <TableCell className="font-medium">{farm.name}</TableCell>
                      <TableCell>{farm.location}</TableCell>
                      <TableCell>{farm.size_in_hectares} ha</TableCell>
                      <TableCell><Badge variant="secondary">{farm.plots}</Badge></TableCell>
                      <TableCell className="text-right space-x-2">
                        <Button variant="ghost" size="icon" className="h-11 w-11" aria-label={t('common.edit')} onClick={() => openEdit(farm)}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-11 w-11" aria-label={t('common.delete')} onClick={() => setDeleteId(farm.id)}>
                              <Trash2 className="h-4 w-4 text-red-500" />
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>{t('common.confirm')}</AlertDialogTitle>
                              <AlertDialogDescription>{t('common.areYouSure')}{deletingFarm ? <> «{deletingFarm.name}».</> : null}</AlertDialogDescription>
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
              {paginatedFarms.map((farm) => (
                <MobileListItem key={farm.id} onEdit={() => openEdit(farm)} onDelete={() => doDelete(farm.id)}>
                  <p className="font-semibold text-sm text-slate-800 dark:text-slate-200 truncate">{farm.name}</p>
                  <p className="text-sm text-slate-500 truncate">{farm.location || '—'}</p>
                  <div className="flex flex-wrap items-center gap-1.5 pt-1 text-xs text-slate-500">
                    <Badge variant="secondary">{farm.plots} parcelle{farm.plots > 1 ? 's' : ''}</Badge>
                    <span>{farm.size_in_hectares} ha</span>
                  </div>
                </MobileListItem>
              ))}
            </MobileListContainer>
            {paginatedFarms.length === 0 && <MobileEmptyState message={t('common.noData')} action={filtersActive ? <Button variant="outline" onClick={clearFilters}><Filter className="h-4 w-4 mr-2" />{t('financials.clearFilters')}</Button> : <Button onClick={openCreate} className="bg-emerald-600 hover:bg-emerald-700"><Plus className="h-4 w-4 mr-2" />{t('farms.addFarm')}</Button>} />}
            <Pagination total={filteredFarms.length} page={cp} onPageChange={setPage} />
          </CardContent>
        </Card>

        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{editingFarm ? t('farms.editFarm') : t('farms.addFarm')}</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div>
                <Label>{t('farms.name')}</Label>
                <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder={t('farms.name')} />
              </div>
              <div>
                <Label>{t('farms.location')}</Label>
                <Input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder={t('farms.locationPlaceholder')} />
              </div>
              <div>
                <Label>{t('farms.hectares')}</Label>
                <Input type="number" min={0.1} step={0.1} value={form.size_in_hectares} onChange={(e) => setForm({ ...form, size_in_hectares: parseFloat(e.target.value) || 0 })} />
              </div>
              <div>
                <Label>{t('farms.description')}</Label>
                <Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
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
