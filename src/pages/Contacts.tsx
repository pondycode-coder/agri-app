import { useEffect, useState } from 'react';
import { MainLayout } from '@/components/MainLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useI18n } from '@/context/I18nProvider';
import { dbStore } from '@/services/store';
import { Contact } from '@/types/database';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { MobileListContainer, MobileListItem, MobileEmptyState } from '@/components/MobileList';
import { PageHeader } from '@/components/PageHeader';
import { BookUser, Plus, Pencil, Trash2, Search, Filter } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { toastDeletedWithUndo } from '@/lib/deleteUndoToast';
import { Pagination, PAGE_SIZE, clampPage } from '@/components/Pagination';
import { ViewToggle, ListViewMode } from '@/components/ViewToggle';
import { MobileFilterToggle } from '@/components/FilterToggle';
import { mobileFiltersClass, STICKY_FILTER_BAR_CLASS } from '@/lib/filterBar';

const typeLabels: Record<string, string> = {
  customer: 'Client', supplier: 'Fournisseur', partner: 'Partenaire',
};

export default function Contacts() {
  const { t } = useI18n();
  const { toast } = useToast();
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Contact | null>(null);
  const [form, setForm] = useState({ name: '', type: 'customer' as Contact['type'], phone: '', email: '', address: '', notes: '' });
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [duplicateWarning, setDuplicateWarning] = useState(false);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | Contact['type']>('all');
  const [page, setPage] = useState(1);
  const [viewMode, setViewMode] = useState<ListViewMode>('table');
  const [filtersOpen, setFiltersOpen] = useState(false);

  useEffect(() => {
    const refresh = () => setContacts(dbStore.getContacts());
    const unsub = dbStore.subscribe(refresh);
    refresh();
    return unsub;
  }, []);

  const filteredContacts = contacts.filter((c) => {
    const q = search.trim().toLowerCase();
    const matchesSearch = !q || c.name.toLowerCase().includes(q) || c.email?.toLowerCase().includes(q) || c.phone.toLowerCase().includes(q);
    const matchesType = typeFilter === 'all' || c.type === typeFilter;
    return matchesSearch && matchesType;
  });

  useEffect(() => {
    setPage(1);
  }, [search, typeFilter]);

  const filtersActive = !!search.trim() || typeFilter !== 'all';
  const filtersCount = typeFilter !== 'all' ? 1 : 0;
  const clearFilters = () => { setSearch(''); setTypeFilter('all'); };

  const cp = clampPage(page, filteredContacts.length);
  const paginatedContacts = filteredContacts.slice((cp - 1) * PAGE_SIZE, cp * PAGE_SIZE);

  const openCreate = () => {
    setEditing(null);
    setDuplicateWarning(false);
    setForm({ name: '', type: 'customer', phone: '', email: '', address: '', notes: '' });
    setDialogOpen(true);
  };

  const openEdit = (c: Contact) => {
    setEditing(c);
    setDuplicateWarning(false);
    setForm({ name: c.name, type: c.type, phone: c.phone, email: c.email || '', address: c.address || '', notes: c.notes || '' });
    setDialogOpen(true);
  };

  const saveNow = () => {
    dbStore.saveContact({ ...form, id: editing?.id });
    setDialogOpen(false);
    setDuplicateWarning(false);
    toast({ title: editing ? t('common.successUpdated') : t('common.successCreated') });
  };

  const handleSave = () => {
    const digits = form.phone.replace(/[^\d]/g, '');
    const isDuplicate = digits.length >= 9
      && contacts.some((c) => c.id !== editing?.id && c.phone.replace(/[^\d]/g, '') === digits);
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
    const snapshot = contacts.find((c) => c.id === id);
    dbStore.deleteContact(id);
    setDeleteId(null);
    if (snapshot) {
      toastDeletedWithUndo(toast, t('common.successDeleted'), t('common.undo'), () => {
        dbStore.restoreContact(snapshot);
        toast({ title: t('common.restored') });
      });
    } else {
      toast({ title: t('common.successDeleted') });
    }
  };

  const deletingContact = contacts.find((c) => c.id === deleteId);

  const typeBadgeColor: Record<string, string> = {
    customer: 'bg-blue-100 text-blue-800', supplier: 'bg-amber-100 text-amber-800', partner: 'bg-emerald-100 text-emerald-800',
  };

  return (
    <MainLayout>
      <div className="space-y-6">
        <PageHeader icon={BookUser} title={t('contacts.title')} subtitle={t('contacts.subtitle')}>
          <Button onClick={openCreate} className="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-700"><Plus className="h-4 w-4 mr-2" />{t('contacts.addContact')}</Button>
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
              <Select value={typeFilter} onValueChange={(v) => setTypeFilter(v as typeof typeFilter)}>
                <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t('common.filterAll')}</SelectItem>
                  <SelectItem value="customer">{t('contacts.typeCustomer')}</SelectItem>
                  <SelectItem value="supplier">{t('contacts.typeSupplier')}</SelectItem>
                  <SelectItem value="partner">{t('contacts.typePartner')}</SelectItem>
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
                {paginatedContacts.length === 0 ? (
                  <p className="col-span-full flex flex-col items-center gap-3 py-6 text-center text-slate-500">
                    <span>{t('common.noData')}</span>
                    {filtersActive ? (
                      <Button variant="outline" onClick={clearFilters}><Filter className="h-4 w-4 mr-2" />{t('financials.clearFilters')}</Button>
                    ) : (
                      <Button onClick={openCreate} className="bg-emerald-600 hover:bg-emerald-700"><Plus className="h-4 w-4 mr-2" />{t('contacts.addContact')}</Button>
                    )}
                  </p>
                ) : paginatedContacts.map((c) => (
                  <Card key={c.id} className="py-3">
                    <CardContent className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-semibold text-sm text-slate-800 dark:text-slate-200 truncate">{c.name}</p>
                        <div className="flex items-center gap-1 shrink-0">
                          <Button variant="ghost" size="icon" className="h-11 w-11" aria-label={t('common.edit')} onClick={() => openEdit(c)}><Pencil className="h-4 w-4" /></Button>
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button variant="ghost" size="icon" className="h-11 w-11" aria-label={t('common.delete')} onClick={() => setDeleteId(c.id)}><Trash2 className="h-4 w-4 text-red-500" /></Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader><AlertDialogTitle>{t('common.confirm')}</AlertDialogTitle><AlertDialogDescription>{t('common.areYouSure')}{deletingContact ? <> «{deletingContact.name}».</> : null} {t('common.deleteUndoHint')}</AlertDialogDescription></AlertDialogHeader>
                              <AlertDialogFooter><AlertDialogCancel onClick={() => setDeleteId(null)}>{t('common.cancel')}</AlertDialogCancel><AlertDialogAction onClick={handleDelete}>{t('common.delete')}</AlertDialogAction></AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                        <Badge className={typeBadgeColor[c.type] || ''}>{typeLabels[c.type] || c.type}</Badge>
                        <span className="truncate">{c.phone}</span>
                        {c.email && <span className="truncate">{c.email}</span>}
                        {c.address && <span className="text-slate-400 truncate">{c.address}</span>}
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            ) : (
            <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('contacts.name')}</TableHead>
                  <TableHead>{t('contacts.type')}</TableHead>
                  <TableHead>{t('contacts.phone')}</TableHead>
                  <TableHead>{t('contacts.email')}</TableHead>
                  <TableHead>{t('contacts.address')}</TableHead>
                  <TableHead className="text-right">{t('common.actions')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedContacts.length === 0 ? (
                  <TableRow><TableCell colSpan={6} className="text-center py-8 text-slate-500"><span className="flex flex-col items-center gap-3"><span>{t('common.noData')}</span>{filtersActive ? <Button variant="outline" onClick={clearFilters}><Filter className="h-4 w-4 mr-2" />{t('financials.clearFilters')}</Button> : <Button onClick={openCreate} className="bg-emerald-600 hover:bg-emerald-700"><Plus className="h-4 w-4 mr-2" />{t('contacts.addContact')}</Button>}</span></TableCell></TableRow>
                ) : paginatedContacts.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="font-medium">{c.name}</TableCell>
                    <TableCell><Badge className={typeBadgeColor[c.type] || ''}>{typeLabels[c.type] || c.type}</Badge></TableCell>
                    <TableCell>{c.phone}</TableCell>
                    <TableCell>{c.email || '—'}</TableCell>
                    <TableCell>{c.address || '—'}</TableCell>
                    <TableCell className="text-right space-x-2">
                      <Button variant="ghost" size="icon" className="h-11 w-11" aria-label={t('common.edit')} onClick={() => openEdit(c)}><Pencil className="h-4 w-4" /></Button>
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-11 w-11" aria-label={t('common.delete')} onClick={() => setDeleteId(c.id)}><Trash2 className="h-4 w-4 text-red-500" /></Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader><AlertDialogTitle>{t('common.confirm')}</AlertDialogTitle><AlertDialogDescription>{t('common.areYouSure')}{deletingContact ? <> «{deletingContact.name}».</> : null} {t('common.deleteUndoHint')}</AlertDialogDescription></AlertDialogHeader>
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
              {paginatedContacts.map((c) => (
                <MobileListItem key={c.id} onEdit={() => openEdit(c)} onDelete={() => doDelete(c.id)} deleteConfirmLabel={c.name}>
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold text-sm text-slate-800 dark:text-slate-200 truncate">{c.name}</p>
                    <Badge className={`shrink-0 ${typeBadgeColor[c.type] || ''}`}>{typeLabels[c.type] || c.type}</Badge>
                  </div>
                  <p className="text-sm text-slate-500 truncate">{c.phone}</p>
                  <div className="flex flex-wrap items-center gap-1.5 pt-1 text-xs text-slate-500">
                    {c.email && <span className="truncate">{c.email}</span>}
                    {c.address && <span className="text-slate-400">{c.address}</span>}
                  </div>
                </MobileListItem>
              ))}
            </MobileListContainer>
            {paginatedContacts.length === 0 && <MobileEmptyState message={t('common.noData')} action={filtersActive ? <Button variant="outline" onClick={clearFilters}><Filter className="h-4 w-4 mr-2" />{t('financials.clearFilters')}</Button> : <Button onClick={openCreate} className="bg-emerald-600 hover:bg-emerald-700"><Plus className="h-4 w-4 mr-2" />{t('contacts.addContact')}</Button>} />}
            <Pagination total={filteredContacts.length} page={cp} onPageChange={setPage} />
          </CardContent>
        </Card>

        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogContent>
            <DialogHeader><DialogTitle>{editing ? t('contacts.editContact') : t('contacts.addContact')}</DialogTitle></DialogHeader>
            <div className="space-y-4">
              <div><Label>{t('contacts.name')}</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
              <div className="grid grid-cols-2 gap-4">
                <div><Label>{t('contacts.type')}</Label>
                  <Select value={form.type} onValueChange={(v) => setForm({ ...form, type: v as Contact['type'] })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="customer">{t('contacts.typeCustomer')}</SelectItem><SelectItem value="supplier">{t('contacts.typeSupplier')}</SelectItem><SelectItem value="partner">{t('contacts.typePartner')}</SelectItem></SelectContent>
                  </Select>
                </div>
                <div><Label>{t('contacts.phone')}</Label><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+237 6XX XXX XXX" /></div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div><Label>{t('contacts.email')}</Label><Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
                <div><Label>{t('contacts.address')}</Label><Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></div>
              </div>
              <div><Label>{t('contacts.notes')}</Label><Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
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
      </div>
    </MainLayout>
  );
}
