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
import { InventoryItem } from '@/types/database';
import { formatFCFA } from '@/types/database';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { MobileListContainer, MobileListItem, MobileEmptyState } from '@/components/MobileList';
import { PageHeader } from '@/components/PageHeader';
import { Package, Plus, Pencil, Trash2, AlertTriangle, Search, Filter } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { toastDeletedWithUndo } from '@/lib/deleteUndoToast';
import { FormattedAmountInput } from '@/components/FormattedAmountInput';
import { Pagination, PAGE_SIZE, clampPage } from '@/components/Pagination';
import { ViewToggle, ListViewMode } from '@/components/ViewToggle';
import { MobileFilterToggle } from '@/components/FilterToggle';
import { mobileFiltersClass, STICKY_FILTER_BAR_CLASS } from '@/lib/filterBar';

const catLabels: Record<string, string> = {
  input: 'Intrants', pesticide: 'Phytosanitaire', tool: 'Outillage', equipment: 'Équipement', fuel: 'Carburant', packaging: 'Emballage',
};

export default function Inventory() {
  const { t } = useI18n();
  const { toast } = useToast();
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [farms, setFarms] = useState<ReturnType<typeof dbStore.getFarms>>([]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<InventoryItem | null>(null);
  const [form, setForm] = useState({ farm_id: '', name: '', category: 'input' as InventoryItem['category'], quantity: 0, unit: 'sacs', price_per_unit: 0 });
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [errors, setErrors] = useState<{ name?: string; farm_id?: string }>({});
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | InventoryItem['category']>('all');
  const [page, setPage] = useState(1);
  const [viewMode, setViewMode] = useState<ListViewMode>('table');
  const [filtersOpen, setFiltersOpen] = useState(false);

  useEffect(() => {
    const refresh = () => {
      setItems(dbStore.getInventory());
      setFarms(dbStore.getFarms());
    };
    const unsub = dbStore.subscribe(refresh);
    refresh();
    return unsub;
  }, []);

  const filteredItems = items.filter((item) => {
    const q = search.trim().toLowerCase();
    const matchesSearch = !q || item.name.toLowerCase().includes(q);
    const matchesCategory = categoryFilter === 'all' || item.category === categoryFilter;
    return matchesSearch && matchesCategory;
  });

  useEffect(() => {
    setPage(1);
  }, [search, categoryFilter]);

  const filtersActive = !!search.trim() || categoryFilter !== 'all';
  const filtersCount = categoryFilter !== 'all' ? 1 : 0;
  const clearFilters = () => { setSearch(''); setCategoryFilter('all'); };

  const cp = clampPage(page, filteredItems.length);
  const paginatedItems = filteredItems.slice((cp - 1) * PAGE_SIZE, cp * PAGE_SIZE);

  const openCreate = () => {
    setEditing(null);
    setErrors({});
    setForm({ farm_id: farms[0]?.id || '', name: '', category: 'input', quantity: 0, unit: 'sacs', price_per_unit: 0 });
    setDialogOpen(true);
  };

  const openEdit = (item: InventoryItem) => {
    setEditing(item);
    setErrors({});
    setForm({ farm_id: item.farm_id, name: item.name, category: item.category, quantity: item.quantity, unit: item.unit, price_per_unit: item.price_per_unit });
    setDialogOpen(true);
  };

  const handleSave = () => {
    const nextErrors: typeof errors = {};
    if (!form.name.trim()) nextErrors.name = t('common.fieldRequired');
    if (!form.farm_id) nextErrors.farm_id = t('common.fieldRequired');
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;
    dbStore.saveInventoryItem({ ...form, id: editing?.id });
    setDialogOpen(false);
    toast({ title: editing ? t('common.successUpdated') : t('common.successCreated') });
  };

  const handleDelete = () => {
    if (deleteId) { doDelete(deleteId); }
  };

  const doDelete = (id: string) => {
    const snapshot = items.find((i) => i.id === id);
    dbStore.deleteInventoryItem(id);
    setDeleteId(null);
    if (snapshot) {
      toastDeletedWithUndo(toast, t('common.successDeleted'), t('common.undo'), () => {
        dbStore.restoreInventoryItem(snapshot);
        toast({ title: t('common.restored') });
      });
    } else {
      toast({ title: t('common.successDeleted') });
    }
  };

  const deletingItem = items.find((i) => i.id === deleteId);

  return (
    <MainLayout>
      <div className="space-y-6">
        <PageHeader icon={Package} title={t('inventory.title')} subtitle={t('inventory.subtitle')}>
          <Button onClick={openCreate} className="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-700"><Plus className="h-4 w-4 mr-2" />{t('inventory.addItem')}</Button>
        </PageHeader>

        {items.filter((i) => i.quantity <= 10).length > 0 && (
          <Card className="border-amber-300 bg-amber-50">
            <CardContent className="p-4 flex items-center gap-3">
              <AlertTriangle className="h-5 w-5 text-amber-600" />
              <span className="text-sm font-medium text-amber-800">{t('inventory.lowStock')}: {items.filter((i) => i.quantity <= 10).map((i) => i.name).join(', ')}</span>
            </CardContent>
          </Card>
        )}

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
              <Select value={categoryFilter} onValueChange={(v) => setCategoryFilter(v as typeof categoryFilter)}>
                <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t('common.filterAll')}</SelectItem>
                  {Object.entries(catLabels).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
                </SelectContent>
              </Select>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 px-4 pt-3">
              {filtersActive && (
                <Button variant="outline" size="sm" onClick={clearFilters}><Filter className="h-4 w-4 mr-1" />{t('financials.clearFilters')}</Button>
              )}
              <ViewToggle mode={viewMode} onChange={setViewMode} />
            </div>
            {viewMode === 'grid' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 px-4">
                {paginatedItems.length === 0 ? (
                  <p className="col-span-full flex flex-col items-center gap-3 py-6 text-center text-slate-500">
                    <span>{t('common.noData')}</span>
                    {filtersActive ? (
                      <Button variant="outline" onClick={clearFilters}><Filter className="h-4 w-4 mr-2" />{t('financials.clearFilters')}</Button>
                    ) : (
                      <Button onClick={openCreate} className="bg-emerald-600 hover:bg-emerald-700"><Plus className="h-4 w-4 mr-2" />{t('inventory.addItem')}</Button>
                    )}
                  </p>
                ) : paginatedItems.map((item) => (
                  <Card key={item.id} className="py-3">
                    <CardContent className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-semibold text-sm text-slate-800 dark:text-slate-200 truncate">{item.name}</p>
                        <div className="flex items-center gap-1 shrink-0">
                          <Button variant="ghost" size="icon" className="h-11 w-11" aria-label={t('common.edit')} onClick={() => openEdit(item)}><Pencil className="h-4 w-4" /></Button>
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button variant="ghost" size="icon" className="h-11 w-11" aria-label={t('common.delete')} onClick={() => setDeleteId(item.id)}><Trash2 className="h-4 w-4 text-red-500" /></Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader><AlertDialogTitle>{t('common.confirm')}</AlertDialogTitle><AlertDialogDescription>{t('common.areYouSure')}{deletingItem ? <> «{deletingItem.name}».</> : null} {t('common.deleteUndoHint')}</AlertDialogDescription></AlertDialogHeader>
                              <AlertDialogFooter><AlertDialogCancel onClick={() => setDeleteId(null)}>{t('common.cancel')}</AlertDialogCancel><AlertDialogAction onClick={handleDelete}>{t('common.delete')}</AlertDialogAction></AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                        <Badge variant="secondary">{catLabels[item.category] || item.category}</Badge>
                        <span>{item.quantity} {item.unit}</span>
                        <span className="font-medium text-slate-700">Valeur : {formatFCFA(item.quantity * item.price_per_unit)}</span>
                      </div>
                      {item.quantity <= 10 && (
                        <p className="flex items-center gap-1 text-xs font-medium text-amber-700">
                          <AlertTriangle className="h-3 w-3" />Stock faible
                        </p>
                      )}
                    </CardContent>
                  </Card>
                ))}
              </div>
            ) : (
            <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('inventory.itemName')}</TableHead>
                  <TableHead>{t('inventory.category')}</TableHead>
                  <TableHead>{t('inventory.quantity')}</TableHead>
                  <TableHead>{t('inventory.pricePerUnit')}</TableHead>
                  <TableHead>{t('inventory.totalValue')}</TableHead>
                  <TableHead className="text-right">{t('common.actions')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedItems.length === 0 ? (
                  <TableRow><TableCell colSpan={6} className="text-center py-8 text-slate-500"><span className="flex flex-col items-center gap-3"><span>{t('common.noData')}</span>{filtersActive ? <Button variant="outline" onClick={clearFilters}><Filter className="h-4 w-4 mr-2" />{t('financials.clearFilters')}</Button> : <Button onClick={openCreate} className="bg-emerald-600 hover:bg-emerald-700"><Plus className="h-4 w-4 mr-2" />{t('inventory.addItem')}</Button>}</span></TableCell></TableRow>
                ) : paginatedItems.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="font-medium">{item.name}</TableCell>
                    <TableCell><Badge variant="secondary">{catLabels[item.category] || item.category}</Badge></TableCell>
                    <TableCell>{item.quantity} {item.unit}</TableCell>
                    <TableCell>{formatFCFA(item.price_per_unit)}</TableCell>
                    <TableCell>{formatFCFA(item.quantity * item.price_per_unit)}</TableCell>
                    <TableCell className="text-right space-x-2">
                      <Button variant="ghost" size="icon" className="h-11 w-11" aria-label={t('common.edit')} onClick={() => openEdit(item)}><Pencil className="h-4 w-4" /></Button>
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-11 w-11" aria-label={t('common.delete')} onClick={() => setDeleteId(item.id)}><Trash2 className="h-4 w-4 text-red-500" /></Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader><AlertDialogTitle>{t('common.confirm')}</AlertDialogTitle><AlertDialogDescription>{t('common.areYouSure')}{deletingItem ? <> «{deletingItem.name}».</> : null} {t('common.deleteUndoHint')}</AlertDialogDescription></AlertDialogHeader>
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
              {paginatedItems.map((item) => (
                <MobileListItem key={item.id} onEdit={() => openEdit(item)} onDelete={() => doDelete(item.id)} deleteConfirmLabel={item.name}>
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold text-sm text-slate-800 dark:text-slate-200 truncate">{item.name}</p>
                    <Badge variant="secondary" className="shrink-0">{catLabels[item.category] || item.category}</Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs text-slate-500">
                    <span>{item.quantity} {item.unit}</span>
                    <span className="text-slate-300">·</span>
                    <span>{formatFCFA(item.price_per_unit)} / unité</span>
                    <span className="font-medium text-slate-700">Valeur : {formatFCFA(item.quantity * item.price_per_unit)}</span>
                  </div>
                  {item.quantity <= 10 && (
                    <p className="flex items-center gap-1 pt-1 text-xs font-medium text-amber-700">
                      <AlertTriangle className="h-3 w-3" />Stock faible
                    </p>
                  )}
                </MobileListItem>
              ))}
            </MobileListContainer>
            {paginatedItems.length === 0 && <MobileEmptyState message={t('common.noData')} action={filtersActive ? <Button variant="outline" onClick={clearFilters}><Filter className="h-4 w-4 mr-2" />{t('financials.clearFilters')}</Button> : <Button onClick={openCreate} className="bg-emerald-600 hover:bg-emerald-700"><Plus className="h-4 w-4 mr-2" />{t('inventory.addItem')}</Button>} />}
            <Pagination total={filteredItems.length} page={cp} onPageChange={setPage} />
          </CardContent>
        </Card>

        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogContent>
            <DialogHeader><DialogTitle>{editing ? t('inventory.editItem') : t('inventory.addItem')}</DialogTitle></DialogHeader>
            <div className="space-y-4">
              <div><Label htmlFor="inv-name">{t('inventory.itemName')}</Label><Input id="inv-name" value={form.name} onChange={(e) => { setForm({ ...form, name: e.target.value }); setErrors((p) => ({ ...p, name: undefined })); }} aria-invalid={!!errors.name} aria-describedby={errors.name ? 'inv-name-error' : undefined} />{errors.name && <p id="inv-name-error" role="alert" className="mt-1 text-xs text-red-600">{errors.name}</p>}</div>
              <div className="grid grid-cols-2 gap-4">
                <div><Label>{t('inventory.category')}</Label>
                  <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v as InventoryItem['category'] })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>{Object.entries(catLabels).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div><Label>{t('plots.farm')}</Label>
                  <Select value={form.farm_id} onValueChange={(v) => { setForm({ ...form, farm_id: v }); setErrors((p) => ({ ...p, farm_id: undefined })); }}>
                    <SelectTrigger aria-invalid={!!errors.farm_id} aria-describedby={errors.farm_id ? 'inv-farm-error' : undefined}><SelectValue placeholder={t('plots.farm')} /></SelectTrigger>
                    <SelectContent>{farms.map((f) => <SelectItem key={f.id} value={f.id}>{f.name}</SelectItem>)}</SelectContent>
                  </Select>
                  {errors.farm_id && <p id="inv-farm-error" role="alert" className="mt-1 text-xs text-red-600">{errors.farm_id}</p>}
                </div>
              </div>
              <div className="grid grid-cols-3 gap-4">
                <div><Label>{t('inventory.quantity')}</Label><Input type="number" min={0} value={form.quantity} onChange={(e) => setForm({ ...form, quantity: parseInt(e.target.value) || 0 })} /></div>
                <div><Label>{t('inventory.unit')}</Label><Input value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} /></div>
                <div><Label>{t('inventory.pricePerUnit')}</Label><FormattedAmountInput value={form.price_per_unit} onChange={(v) => setForm({ ...form, price_per_unit: v })} /></div>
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
