import {
  Farm,
  Profile,
  Plot,
  CropCycle,
  Harvest,
  Contact,
  InventoryItem,
  Worker,
  FarmTask,
  TaskAdvanceBatch,
  FinancialRecord,
  Investment,
} from '../types/database';
import {
  INITIAL_FARMS,
  INITIAL_PROFILES,
  INITIAL_PLOTS,
  INITIAL_CROP_CYCLES,
  INITIAL_HARVESTS,
  INITIAL_CONTACTS,
  INITIAL_INVENTORY,
  INITIAL_WORKERS,
  INITIAL_TASKS,
  INITIAL_FINANCIALS,
  INITIAL_INVESTMENTS,
} from './mockData';
import { SupabaseBackend, EntityKey } from '../lib/supabaseBackend';
import { BackupData, buildBackup, isBackupData } from '../lib/backup';
import { isUuid, stableUuid } from '../lib/uuid';

type Listener = () => void;

/** One entry of the local activity (audit) log. */
export interface ActivityEntry {
  ts: string;
  action: 'created' | 'updated' | 'deleted';
  entity: string;
  id: string;
  label: string;
}

class LocalDatabaseStore {
  private listeners: Set<Listener> = new Set();

  /**
   * Optional Supabase mirror. When attached, every mutation is mirrored to
   * Supabase (fire-and-forget) and the cache can be re-hydrated from the
   * tenant's live data. localStorage stays the fast cache + offline fallback.
   */
  private remote: SupabaseBackend | null = null;
  private remoteQueue: Promise<void> = Promise.resolve();

  /** Last remote-sync error message (null when in sync). UI can subscribe. */
  private _lastSyncError: string | null = null;
  public get lastSyncError(): string | null { return this._lastSyncError; }

  /** True while a full-table push is in flight. */
  private _isSyncing = false;
  public get isSyncing(): boolean { return this._isSyncing; }
  private setSyncing(v: boolean) {
    if (this._isSyncing === v) return;
    this._isSyncing = v;
    this.notify();
  }

  /** ISO timestamp of the last fully successful push (null before first sync). */
  private _lastSyncedAt: string | null = null;
  public get lastSyncedAt(): string | null { return this._lastSyncedAt; }

  /** Number of queued/running remote tasks (deletes + full-table pushes). */
  private _pendingSyncCount = 0;
  public get pendingSyncCount(): number { return this._pendingSyncCount; }

  /** Serialized record snapshot used to diff activity-log changes in saveAll(). */
  private activityBaseline = new Map<string, string>();

  /** True between attachRemote() and the first hydrateFromRemote() for it. */
  private awaitingFirstHydrate = false;
  /** Set when saveAll() runs while awaitingFirstHydrate (edit made post-attach). */
  private editedWhileAwaitingHydrate = false;

  /** Recent local activity (audit trail), newest first. */
  public getActivityLog(): ActivityEntry[] {
    try {
      const parsed = JSON.parse(localStorage.getItem('agri_activity_log') || '[]');
      return Array.isArray(parsed) ? (parsed as ActivityEntry[]) : [];
    } catch {
      return [];
    }
  }

  private snapshotRecords(): Map<string, string> {
    const map = new Map<string, string>();
    const add = (entity: string, rows: Array<Record<string, unknown>>) => {
      for (const row of rows) {
        if (row.id) map.set(`${entity}:${String(row.id)}`, JSON.stringify(row));
      }
    };
    const asRows = <T,>(rows: T[]) => rows as unknown as Array<Record<string, unknown>>;
    add('farms', asRows(this.farms));
    add('plots', asRows(this.plots));
    add('crop_cycles', asRows(this.cropCycles));
    add('harvests', asRows(this.harvests));
    add('contacts', asRows(this.contacts));
    add('inventory', asRows(this.inventory));
    add('workers', asRows(this.workers));
    add('tasks', asRows(this.tasks));
    add('financials', asRows(this.financials));
    add('investments', asRows(this.investments));
    return map;
  }

  private snapshotBaseline() {
    this.activityBaseline = this.snapshotRecords();
  }

  private logActivityDiffs() {
    const current = this.snapshotRecords();
    const now = new Date().toISOString();
    const labelFor = (key: string, json: string): string => {
      try {
        const rec = JSON.parse(json) as Record<string, unknown>;
        const value = rec.name || rec.title || rec.description || rec.crop_name;
        if (typeof value === 'string' && value) return value;
      } catch {
        /* fall through to id */
      }
      return key.slice(key.indexOf(':') + 1).slice(0, 8);
    };
    const fresh: ActivityEntry[] = [];
    current.forEach((json, key) => {
      const sep = key.indexOf(':');
      const entity = key.slice(0, sep);
      const id = key.slice(sep + 1);
      const prev = this.activityBaseline.get(key);
      if (prev === undefined) {
        fresh.push({ ts: now, action: 'created', entity, id, label: labelFor(key, json) });
      } else if (prev !== json) {
        fresh.push({ ts: now, action: 'updated', entity, id, label: labelFor(key, json) });
      }
    });
    this.activityBaseline.forEach((json, key) => {
      if (!current.has(key)) {
        const sep = key.indexOf(':');
        fresh.push({
          ts: now,
          action: 'deleted',
          entity: key.slice(0, sep),
          id: key.slice(sep + 1),
          label: labelFor(key, json),
        });
      }
    });
    this.activityBaseline = current;
    if (fresh.length > 0) {
      try {
        const log = [...fresh, ...this.getActivityLog()].slice(0, 200);
        localStorage.setItem('agri_activity_log', JSON.stringify(log));
      } catch {
        /* storage unavailable — activity log is best-effort */
      }
    }
  }

  /** Daily automatic backup (last 7 kept) stored in localStorage. */
  private maybeDailyAutoBackup() {
    const PREFIX = 'agri_auto_backup_';
    try {
      const today = new Date().toISOString().split('T')[0];
      const key = `${PREFIX}${today}`;
      if (localStorage.getItem(key)) return;
      const snapshot = buildBackup({
        profiles: this.profiles,
        farms: this.farms,
        plots: this.plots,
        crop_cycles: this.cropCycles,
        harvests: this.harvests,
        contacts: this.contacts,
        inventory: this.inventory,
        workers: this.workers,
        tasks: this.tasks,
        financials: this.financials,
        investments: this.investments,
      });
      localStorage.setItem(key, JSON.stringify(snapshot));
      const keys = Object.keys(localStorage)
        .filter((k) => k.startsWith(PREFIX))
        .sort()
        .reverse();
      keys.slice(7).forEach((k) => localStorage.removeItem(k));
    } catch {
      /* quota exceeded or storage unavailable — skip silently */
    }
  }

  /** List daily automatic backups (newest first). */
  public listAutoBackups(): Array<{ key: string; exportedAt: string }> {
    const PREFIX = 'agri_auto_backup_';
    try {
      return Object.keys(localStorage)
        .filter((k) => k.startsWith(PREFIX))
        .sort()
        .reverse()
        .map((key) => {
          let exportedAt = '';
          try {
            exportedAt = (JSON.parse(localStorage.getItem(key) || '{}') as { exported_at?: string }).exported_at || '';
          } catch {
            exportedAt = '';
          }
          return { key, exportedAt: exportedAt || key.slice(PREFIX.length) };
        });
    } catch {
      return [];
    }
  }

  public getAutoBackup(key: string): BackupData | null {
    try {
      const parsed: unknown = JSON.parse(localStorage.getItem(key) || 'null');
      return isBackupData(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  /** Browser connectivity flag (initialised at module load). */
  private _isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
  public get isOnline(): boolean { return this._isOnline; }

  private retryAttempt = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private networkBound = false;

  /** Re-push the whole cache to Supabase (used by the UI retry button). */
  public syncNow() {
    if (!this.remote?.isActive()) return;
    this.pushAllToRemote();
  }

  private setSyncError(msg: string | null) {
    this._lastSyncError = msg;
    if (msg) {
      this.scheduleRetry();
    } else {
      this.retryAttempt = 0;
      this.clearRetryTimer();
    }
    this.notify();
  }

  /** Exponential backoff re-push (5s → 10s → 20s, capped at 30s, max 10 tries). */
  private scheduleRetry() {
    if (!this._isOnline || this.retryAttempt > 10) return;
    this.clearRetryTimer();
    const delay = Math.min(30000, 5000 * 2 ** Math.min(this.retryAttempt, 3));
    this.retryAttempt += 1;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (this.remote?.isActive()) this.pushAllToRemote();
    }, delay);
  }

  private clearRetryTimer() {
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  /** Wire browser online/offline events so sync resumes automatically. */
  public bindNetworkEvents() {
    if (this.networkBound || typeof window === 'undefined') return;
    this.networkBound = true;
    window.addEventListener('online', () => {
      this._isOnline = true;
      this.notify();
      this.pushAllToRemote();
    });
    window.addEventListener('offline', () => {
      this._isOnline = false;
      this.clearRetryTimer();
      this.notify();
    });
  }

  public attachRemote(backend: SupabaseBackend | null) {
    this.remote = backend;
    this.awaitingFirstHydrate = Boolean(backend);
    this.editedWhileAwaitingHydrate = false;
    if (backend) void this.pushAllToRemote();
  }

  public isRemoteActive(): boolean {
    return Boolean(this.remote?.isActive());
  }

  /**
   * Run a remote task on the serial queue. A returned error message or a
   * thrown error is surfaced through lastSyncError so the UI can react.
   */
  private queueRemote(task: () => Promise<string | null | void>) {
    this._pendingSyncCount += 1;
    this.notify();
    this.remoteQueue = this.remoteQueue
      .then(() => task())
      .then((err) => {
        if (typeof err === 'string') this.setSyncError(`Échec de synchronisation — ${err}`);
      })
      .catch((e) => {
        console.error(e);
        this.setSyncError(`Échec de synchronisation — ${(e as Error).message || 'erreur inconnue'}`);
      })
      .then(() => {
        this._pendingSyncCount = Math.max(0, this._pendingSyncCount - 1);
        this.notify();
      });
  }

  private async upsertRemote<T>(table: EntityKey, rows: T[]): Promise<string | null> {
    if (!this.remote?.isActive()) return null;
    const currentFarmId = this.remote.farmId;
    const filtered = currentFarmId
      ? rows.filter((r) => {
          const row = r as Record<string, unknown>;
          if (!('farm_id' in row)) return true;
          return row.farm_id === currentFarmId;
        })
      : rows;
    if (filtered.length === 0) return null;
    let toSend = filtered;
    if (table === 'financial_records') {
      // Never push records whose task no longer exists — the FK would reject
      // them (legacy orphans are pruned on hydration; this guards pushes).
      const taskIds = new Set(this.tasks.map((t) => t.id));
      toSend = filtered.filter((r) => {
        const row = r as Record<string, unknown>;
        const taskId = row.task_id;
        if (taskId && !taskIds.has(String(taskId))) return false;
        // `financial_records.id` is a uuid column: a single malformed id would
        // reject the whole batch. Auto records are re-keyed to deterministic
        // UUIDs before pushing; anything else that is still malformed (legacy
        // local rows) is skipped with a warning instead of breaking sync.
        if (!isUuid(row.id)) {
          console.warn(`[store] skipping financial record with non-UUID id ${String(row.id)}`);
          return false;
        }
        return true;
      });
    }
    if (toSend.length === 0) return null;
    const result = await this.remote.upsert(
      table,
      toSend.map((r) => {
        const { created_at, updated_at, ...rest } = r as Record<string, unknown>;
        let row: Record<string, unknown> = { ...rest, updated_at: new Date().toISOString() };
        if (table === 'farm_tasks') {
          // Guard DB NOT NULL constraints that have no default for nulls:
          // pre-migration rows hydrated as null would otherwise be re-pushed.
          row = {
            ...row,
            worker_ids: Array.isArray(row.worker_ids) ? row.worker_ids : [],
            worker_wages: row.worker_wages && typeof row.worker_wages === 'object' ? row.worker_wages : {},
            worker_advances: row.worker_advances && typeof row.worker_advances === 'object' ? row.worker_advances : {},
            advance_amount: typeof row.advance_amount === 'number' ? row.advance_amount : 0,
            advance_batches: Array.isArray(row.advance_batches) ? row.advance_batches : [],
          };
        }
        return row;
      }),
    );
    if (!result.ok) {
      console.warn(`[store] upsertRemote ${table} failed:`, result.error);
      return `${table}: ${result.error}`;
    }
    return null;
  }

  private async deleteRemote(table: EntityKey, id: string): Promise<string | null> {
    if (!this.remote?.isActive()) return null;
    const result = await this.remote.remove(table, id);
    if (!result.ok) {
      console.warn(`[store] deleteRemote ${table} failed:`, result.error);
      return `${table}: ${result.error}`;
    }
    return null;
  }

  private pushAllToRemote() {
    if (!this.remote?.isActive()) return;
    this.queueRemote(async () => {
      this.setSyncing(true);
      try {
        // Re-key auto harvest-revenue records to deterministic UUIDs before
        // pushing. Legacy local caches still hold `harvest-<uuid>` ids, which
        // the uuid-typed `financial_records.id` column would reject.
        this.syncCropRevenueLinks();
        // Upserts run sequentially in foreign-key dependency order so child
        // rows never race ahead of the parents they reference (farm_tasks →
        // financial_records, plots → crop_cycles → harvests).
        const failed: string[] = [];
        let err = await this.upsertRemote<Farm>('farms', this.farms);
        if (err) failed.push(err);
        err = await this.upsertRemote<Plot>('plots', this.plots);
        if (err) failed.push(err);
        err = await this.upsertRemote<Worker>('workers', this.workers);
        if (err) failed.push(err);
        err = await this.upsertRemote<Contact>('contacts', this.contacts);
        if (err) failed.push(err);
        err = await this.upsertRemote<InventoryItem>('inventory_items', this.inventory);
        if (err) failed.push(err);
        err = await this.upsertRemote<Investment>('investments', this.investments);
        if (err) failed.push(err);
        err = await this.upsertRemote<CropCycle>('crop_cycles', this.cropCycles);
        if (err) failed.push(err);
        err = await this.upsertRemote<Harvest>('harvests', this.harvests);
        if (err) failed.push(err);
        err = await this.upsertRemote<FarmTask>('farm_tasks', this.tasks);
        if (err) failed.push(err);
        err = await this.upsertRemote<FinancialRecord>('financial_records', this.financials);
        if (err) failed.push(err);
        if (failed.length === 0) {
          this._lastSyncedAt = new Date().toISOString();
          this.setSyncError(null);
        } else {
          const detail = failed.join(' | ');
          this.setSyncError(`Échec de synchronisation — ${detail}`);
        }
      } finally {
        this.setSyncing(false);
      }
    });
  }

  /**
   * Load the tenant's live data from Supabase into the local cache.
   * A failed fetch NEVER replaces the local cache (which may hold offline
   * edits) — the connection error is surfaced through lastSyncError instead.
   */
  public async hydrateFromRemote(farmId: string) {
    if (!this.remote?.isConfigured()) return;
    this.remote.farmId = farmId;
    // Capture before any await: edits made after attach but before this
    // hydration must not be clobbered by the fetched snapshot (merge below).
    // The attach-time push alone does not count — that is not an offline edit.
    const hadPendingSync = this.editedWhileAwaitingHydrate;
    let loaded: {
      farms: Farm[]; plots: Plot[]; cropCycles: CropCycle[]; harvests: Harvest[];
      contacts: Contact[]; inventory: InventoryItem[]; workers: Worker[];
      tasks: FarmTask[]; financials: FinancialRecord[]; investments: Investment[];
    };
    try {
      const [farms, plots, cropCycles, harvests, contacts, inventory, workers, tasks, financials, investments] =
        await Promise.all([
          this.remote.fetchAll<Farm>('farms'),
          this.remote.fetchAll<Plot>('plots'),
          this.remote.fetchAll<CropCycle>('crop_cycles'),
          this.remote.fetchAll<Harvest>('harvests'),
          this.remote.fetchAll<Contact>('contacts'),
          this.remote.fetchAll<InventoryItem>('inventory_items'),
          this.remote.fetchAll<Worker>('workers'),
          this.remote.fetchAll<FarmTask>('farm_tasks'),
          this.remote.fetchAll<FinancialRecord>('financial_records'),
          this.remote.fetchAll<Investment>('investments'),
        ]);
      loaded = { farms, plots, cropCycles, harvests, contacts, inventory, workers, tasks, financials, investments };
    } catch (e) {
      console.error('[store] hydrateFromRemote failed — keeping local cache:', e);
      this.setSyncError(`Échec de synchronisation — ${(e as Error).message || 'fetch failed'}`);
      return;
    }
    if (hadPendingSync) {
      // Offline edits exist that the server has not seen yet: merge by id,
      // keeping the newer updated_at per record (local wins when newer).
      // Local-only rows are kept only for this farm so other tenants' cached
      // rows are not pushed into this farm.
      const mergeByUpdatedAt = <T extends { id: string; updated_at?: string }>(remote: T[], local: T[]): T[] => {
        const byId = new Map<string, T>(remote.map((r) => [r.id, r]));
        for (const row of local) {
          const existing = byId.get(row.id);
          if (!existing || (row.updated_at || '') > (existing.updated_at || '')) byId.set(row.id, row);
        }
        return [...byId.values()];
      };
      const belongsToFarm = (row: { farm_id?: string | null }) => !row.farm_id || row.farm_id === farmId;
      const tenantPlotIds = new Set([
        ...loaded.plots.map((p) => p.id),
        ...this.plots.filter((p) => p.farm_id === farmId).map((p) => p.id),
      ]);
      const tenantCycleIds = new Set([
        ...loaded.cropCycles.map((c) => c.id),
        ...this.cropCycles.filter((c) => tenantPlotIds.has(c.plot_id)).map((c) => c.id),
      ]);
      this.farms = mergeByUpdatedAt(loaded.farms, this.farms.filter((f) => f.id === farmId));
      this.plots = mergeByUpdatedAt(loaded.plots, this.plots.filter((p) => p.farm_id === farmId));
      this.cropCycles = mergeByUpdatedAt(loaded.cropCycles, this.cropCycles.filter((c) => tenantPlotIds.has(c.plot_id)));
      this.harvests = mergeByUpdatedAt(loaded.harvests, this.harvests.filter((h) => tenantCycleIds.has(h.crop_cycle_id)));
      this.contacts = mergeByUpdatedAt(loaded.contacts, this.contacts.filter(belongsToFarm));
      this.inventory = mergeByUpdatedAt(loaded.inventory, this.inventory.filter(belongsToFarm));
      this.workers = mergeByUpdatedAt(loaded.workers, this.workers.filter(belongsToFarm));
      this.tasks = mergeByUpdatedAt(loaded.tasks, this.tasks.filter(belongsToFarm));
      this.financials = mergeByUpdatedAt(loaded.financials, this.financials.filter(belongsToFarm));
      this.investments = mergeByUpdatedAt(loaded.investments, this.investments.filter(belongsToFarm));
    } else {
      this.farms = loaded.farms;
      this.plots = loaded.plots;
      this.cropCycles = loaded.cropCycles;
      this.harvests = loaded.harvests;
      this.contacts = loaded.contacts;
      this.inventory = loaded.inventory;
      this.workers = loaded.workers;
      this.tasks = loaded.tasks;
      this.financials = loaded.financials;
      this.investments = loaded.investments;
    }
    this.pruneOrphanFinancials();
    this.syncCropRevenueLinks();
    this.snapshotBaseline();
    this.awaitingFirstHydrate = false;
    this.editedWhileAwaitingHydrate = false;
    this.saveAll();
  }

  /**
   * Drop financial records whose task_id points to a task that no longer
   * exists (e.g. created before deleteTask mirrored linked records) and
   * delete those orphans from the cloud too. Keeps legacy data from
   * resurrecting deleted records after every hydration.
   */
  private pruneOrphanFinancials() {
    if (this.financials.length === 0) return;
    const validTaskIds = new Set(this.tasks.map((t) => t.id));
    const orphans = this.financials.filter((f) => f.task_id && !validTaskIds.has(f.task_id));
    if (orphans.length === 0) return;
    const orphanIds = new Set(orphans.map((f) => f.id));
    this.financials = this.financials.filter((f) => !orphanIds.has(f.id));
    for (const orphan of orphans) {
      console.warn(`[store] pruning orphaned financial record ${orphan.id} (task ${orphan.task_id} deleted)`);
      this.queueRemote(() => this.deleteRemote('financial_records', orphan.id));
    }
  }

  private syncCropRevenueLinks() {
    const todayIso = () => new Date().toISOString().split('T')[0];
    const nowIso = () => new Date().toISOString();
    const qualifying = new Set<string>();
    const desired = new Map<string, FinancialRecord>();
    const createdAtById = new Map<string, string>();
    for (const f of this.financials) if (f.id && f.created_at) createdAtById.set(f.id, f.created_at);

    for (const c of this.cropCycles) {
      const plot = this.plots.find((p) => p.id === c.plot_id);
      if (!plot) continue;
      const hs = this.harvests.filter((h) => h.crop_cycle_id === c.id);
      const cropName = c.crop_name || 'Cycle';
      if (hs.length > 0) {
        // One income record per harvest batch, so every harvest date shows in Financials.
        if (hs.reduce((sum, h) => sum + (h.revenue_fcfa || 0), 0) <= 0) continue;
        qualifying.add(c.id);
        for (const h of hs) {
          if ((h.revenue_fcfa || 0) <= 0) continue;
          // Deterministic UUID: `financial_records.id` is a uuid column, and
          // the old `harvest-<id>` string was rejected by Postgres.
          const legacyId = `harvest-${h.id}`;
          const id = stableUuid('harvest', h.id);
          desired.set(id, {
            id,
            type: 'income',
            amount: h.revenue_fcfa || 0,
            currency: 'XAF',
            date: h.harvest_date || c.actual_harvest_date || c.expected_harvest_date || todayIso(),
            description: `Récolte — ${cropName}`,
            category: 'Vente Récolte',
            farm_id: plot.farm_id,
            crop_cycle_id: c.id,
            payment_method: 'cash',
            related_contact_id: null,
            created_at: createdAtById.get(id) ?? createdAtById.get(legacyId) ?? nowIso(),
            updated_at: nowIso(),
          });
        }
      } else if ((c.revenue_fcfa || 0) > 0) {
        qualifying.add(c.id);
        const legacyId = `cycle-${c.id}`;
        const id = stableUuid('cycle', c.id);
        desired.set(id, {
          id,
          type: 'income',
          amount: c.revenue_fcfa || 0,
          currency: 'XAF',
          date: c.actual_harvest_date || c.expected_harvest_date || todayIso(),
          description: `Récolte — ${cropName}`,
          category: 'Vente Récolte',
          farm_id: plot.farm_id,
          crop_cycle_id: c.id,
          payment_method: 'cash',
          related_contact_id: null,
          created_at: createdAtById.get(id) ?? createdAtById.get(legacyId) ?? nowIso(),
          updated_at: nowIso(),
        });
      }
    }

    // Keep everything except auto harvest-income records (rebuilt below) and
    // records linked to crop cycles that no longer qualify.
    const kept: FinancialRecord[] = [];
    const removedAutoIds: string[] = [];
    for (const f of this.financials) {
      if (f.category === 'Vente Récolte' && f.crop_cycle_id) {
        removedAutoIds.push(f.id);
        continue;
      }
      if (f.crop_cycle_id && !qualifying.has(f.crop_cycle_id)) continue;
      kept.push(f);
    }

    this.financials = [...kept, ...desired.values()];

    // Mirror removals to the cloud (pushAllToRemote only upserts).
    for (const id of removedAutoIds) {
      if (desired.has(id)) continue; // re-emitted with the same id
      // Legacy `harvest-<id>` / `cycle-<id>` keys can never exist in the
      // uuid-typed column, so deleting them would only raise a SQL error.
      if (!isUuid(id)) continue;
      this.queueRemote(() => this.deleteRemote('financial_records', id));
    }
  }

  /** Demo/offline farm switch: re-reads localStorage and notifies subscribers. */
  public hydrateLocal(_farmId?: string) {
    this.loadFromStorage();
    this.syncCropRevenueLinks();
    this.saveAll();
    this.notify();
  }

  private farms: Farm[] = [];
  private profiles: Profile[] = [];
  private plots: Plot[] = [];
  private cropCycles: CropCycle[] = [];
  private harvests: Harvest[] = [];
  private contacts: Contact[] = [];
  private inventory: InventoryItem[] = [];
  private workers: Worker[] = [];
  private tasks: FarmTask[] = [];
  private financials: FinancialRecord[] = [];
  private investments: Investment[] = [];

  constructor() {
    this.loadFromStorage();
  }

  private loadFromStorage() {
    try {
      const storedFarms = localStorage.getItem('agri_farms');
      this.farms = storedFarms ? JSON.parse(storedFarms) : INITIAL_FARMS;

      const storedProfiles = localStorage.getItem('agri_profiles');
      if (storedProfiles) {
        const parsed = JSON.parse(storedProfiles);
        const hasStale = parsed.some((p: { name?: string; email?: string }) =>
          (p.name || '').toLowerCase().includes('jean') || p.email === 'admin@agriapp.com'
        );
        this.profiles = hasStale ? INITIAL_PROFILES : parsed;
      } else {
        this.profiles = INITIAL_PROFILES;
      }

      const storedPlots = localStorage.getItem('agri_plots');
      this.plots = storedPlots ? JSON.parse(storedPlots) : INITIAL_PLOTS;

      const storedCrops = localStorage.getItem('agri_crop_cycles');
      this.cropCycles = storedCrops ? JSON.parse(storedCrops) : INITIAL_CROP_CYCLES;

      const storedHarvests = localStorage.getItem('agri_harvests');
      this.harvests = storedHarvests ? JSON.parse(storedHarvests) : INITIAL_HARVESTS;

      const storedContacts = localStorage.getItem('agri_contacts');
      this.contacts = storedContacts ? JSON.parse(storedContacts) : INITIAL_CONTACTS;

      const storedInv = localStorage.getItem('agri_inventory');
      this.inventory = storedInv ? JSON.parse(storedInv) : INITIAL_INVENTORY;

      const storedWorkers = localStorage.getItem('agri_workers');
      this.workers = storedWorkers ? JSON.parse(storedWorkers) : INITIAL_WORKERS;

      const storedTasks = localStorage.getItem('agri_tasks');
      this.tasks = storedTasks ? JSON.parse(storedTasks) : INITIAL_TASKS;

      const storedFin = localStorage.getItem('agri_financials');
      this.financials = storedFin ? JSON.parse(storedFin) : INITIAL_FINANCIALS;

      const storedInvst = localStorage.getItem('agri_investments');
      this.investments = storedInvst ? JSON.parse(storedInvst) : INITIAL_INVESTMENTS;
    } catch (e) {
      console.error('Failed to parse AgriApp local storage', e);
      this.resetToDefaults();
    }
    this.snapshotBaseline();
  }

  public resetToDefaults() {
    this.farms = [...INITIAL_FARMS];
    this.profiles = [...INITIAL_PROFILES];
    this.plots = [...INITIAL_PLOTS];
    this.cropCycles = [...INITIAL_CROP_CYCLES];
    this.harvests = [...INITIAL_HARVESTS];
    this.contacts = [...INITIAL_CONTACTS];
    this.inventory = [...INITIAL_INVENTORY];
    this.workers = [...INITIAL_WORKERS];
    this.tasks = [...INITIAL_TASKS];
    this.financials = [...INITIAL_FINANCIALS];
    this.investments = [...INITIAL_INVESTMENTS];
    this.snapshotBaseline();
    this.saveAll();
  }

  private saveAll() {
    if (this.awaitingFirstHydrate) this.editedWhileAwaitingHydrate = true;
    this.logActivityDiffs();
    localStorage.setItem('agri_farms', JSON.stringify(this.farms));
    localStorage.setItem('agri_profiles', JSON.stringify(this.profiles));
    localStorage.setItem('agri_plots', JSON.stringify(this.plots));
    localStorage.setItem('agri_crop_cycles', JSON.stringify(this.cropCycles));
    localStorage.setItem('agri_harvests', JSON.stringify(this.harvests));
    localStorage.setItem('agri_contacts', JSON.stringify(this.contacts));
    localStorage.setItem('agri_inventory', JSON.stringify(this.inventory));
    localStorage.setItem('agri_workers', JSON.stringify(this.workers));
    localStorage.setItem('agri_tasks', JSON.stringify(this.tasks));
    localStorage.setItem('agri_financials', JSON.stringify(this.financials));
    localStorage.setItem('agri_investments', JSON.stringify(this.investments));
    this.maybeDailyAutoBackup();
    this.notify();
    this.pushAllToRemote();
  }

  public subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    this.listeners.forEach((fn) => fn());
  }

  // --- FARMS ---
  public getFarms(): Farm[] { return [...this.farms]; }
  public saveFarm(farmData: Partial<Farm> & { id?: string }): Farm {
    const now = new Date().toISOString();
    if (farmData.id) {
      this.farms = this.farms.map((f) => f.id === farmData.id ? { ...f, ...farmData, updated_at: now } : f);
      const updated = this.farms.find((f) => f.id === farmData.id)!;
      this.saveAll();
      return updated;
    } else {
      const newFarm: Farm = {
        id: crypto.randomUUID(),
        name: farmData.name || 'Nouvelle Ferme',
        location: farmData.location || 'Unknown region',
        plots: farmData.plots || 0,
        size_in_hectares: farmData.size_in_hectares || 1,
        description: farmData.description || '',
        created_at: now,
        updated_at: now,
      };
      this.farms.push(newFarm);
      this.saveAll();
      return newFarm;
    }
  }
  public deleteFarm(id: string) {
    this.farms = this.farms.filter((f) => f.id !== id);
    this.saveAll();
    this.queueRemote(() => this.deleteRemote('farms', id));
  }

  // --- PROFILES ---
  public getProfiles(): Profile[] { return [...this.profiles]; }
  public saveProfile(profileData: Partial<Profile> & { id: string }): Profile {
    const now = new Date().toISOString();
    const existingIndex = this.profiles.findIndex((p) => p.id === profileData.id);
    if (existingIndex >= 0) {
      this.profiles[existingIndex] = { ...this.profiles[existingIndex], ...profileData, updated_at: now };
    } else {
      const newProf: Profile = {
        id: profileData.id,
        email: profileData.email || '',
        name: profileData.name || 'Pondycode',
        role: profileData.role || 'worker',
        farm_id: profileData.farm_id || null,
        created_at: now,
        updated_at: now,
      };
      this.profiles.push(newProf);
    }
    this.saveAll();
    return this.profiles.find((p) => p.id === profileData.id)!;
  }

  public saveProfilePin(profileId: string, pinHash: string): void {
    const idx = this.profiles.findIndex((p) => p.id === profileId);
    if (idx >= 0) {
      this.profiles[idx] = { ...this.profiles[idx], pin_hash: pinHash, updated_at: new Date().toISOString() };
      this.saveAll();
    }
  }

  public getProfileByEmail(email: string): Profile | undefined {
    return this.profiles.find((p) => p.email.toLowerCase() === email.toLowerCase());
  }

  // --- PLOTS ---
  public getPlots(farmId?: string): Plot[] {
    if (farmId) return this.plots.filter((p) => p.farm_id === farmId);
    return [...this.plots];
  }
  public savePlot(plotData: Partial<Plot> & { id?: string; farm_id: string }): Plot {
    const now = new Date().toISOString();
    if (plotData.id) {
      this.plots = this.plots.map((p) => p.id === plotData.id ? { ...p, ...plotData, updated_at: now } : p);
      this.saveAll();
      return this.plots.find((p) => p.id === plotData.id)!;
    } else {
      const newPlot: Plot = {
        id: crypto.randomUUID(),
        farm_id: plotData.farm_id,
        name: plotData.name || 'Nouvelle Parcelle',
        size_in_hectares: plotData.size_in_hectares || 1,
        soil_type: plotData.soil_type || 'Volcanique',
        status: plotData.status || 'active',
        created_at: now,
        updated_at: now,
      };
      this.plots.push(newPlot);
      // Update farm's plots count
      const farm = this.farms.find((f) => f.id === plotData.farm_id);
      if (farm) {
        farm.plots = this.plots.filter((p) => p.farm_id === farm.id).length;
      }
      this.saveAll();
      return newPlot;
    }
  }
  public deletePlot(id: string) {
    const plot = this.plots.find((p) => p.id === id);
    this.plots = this.plots.filter((p) => p.id !== id);
    if (plot) {
      const farm = this.farms.find((f) => f.id === plot.farm_id);
      if (farm) {
        farm.plots = this.plots.filter((p) => p.farm_id === farm.id).length;
      }
    }
    this.saveAll();
    this.queueRemote(() => this.deleteRemote('plots', id));
  }

  // --- CROP CYCLES ---
  public getCropCycles(): CropCycle[] { return [...this.cropCycles]; }
  public saveCropCycle(cropData: Partial<CropCycle> & { id?: string; plot_id: string }): CropCycle {
    const now = new Date().toISOString();
    if (cropData.id) {
      this.cropCycles = this.cropCycles.map((c) => c.id === cropData.id ? { ...c, ...cropData, updated_at: now } : c);
      this.syncCropRevenueLinks();
      this.saveAll();
      return this.cropCycles.find((c) => c.id === cropData.id)!;
    } else {
      const newCrop: CropCycle = {
        id: crypto.randomUUID(),
        plot_id: cropData.plot_id,
        crop_name: cropData.crop_name || 'Cacao',
        variety: cropData.variety || 'Hybride',
        season: cropData.season || 'Saison 2025',
        planting_date: cropData.planting_date || new Date().toISOString().split('T')[0],
        expected_harvest_date: cropData.expected_harvest_date || new Date(Date.now() + 180 * 86400000).toISOString().split('T')[0],
        actual_harvest_date: cropData.actual_harvest_date,
        yield_in_kg: cropData.yield_in_kg,
        yield_unit: cropData.yield_unit || 'bunch',
        status: cropData.status || 'planted',
        estimated_cost_fcfa: cropData.estimated_cost_fcfa || 0,
        revenue_fcfa: cropData.revenue_fcfa || 0,
        created_at: now,
        updated_at: now,
      };
      this.cropCycles.push(newCrop);
      this.syncCropRevenueLinks();
      this.saveAll();
      return newCrop;
    }
  }
  public deleteCropCycle(id: string) {
    this.cropCycles = this.cropCycles.filter((c) => c.id !== id);
    this.syncCropRevenueLinks();
    this.saveAll();
    this.queueRemote(() => this.deleteRemote('crop_cycles', id));
  }

  // --- HARVESTS ---
  public getHarvests(): Harvest[] { return [...this.harvests]; }
  public getHarvestsByCycle(cycleId: string): Harvest[] {
    return this.harvests
      .filter((h) => h.crop_cycle_id === cycleId)
      .sort((a, b) => (a.harvest_date < b.harvest_date ? -1 : a.harvest_date > b.harvest_date ? 1 : a.created_at < b.created_at ? -1 : 1));
  }
  public saveHarvest(harvestData: Partial<Harvest> & { id?: string; crop_cycle_id: string }): Harvest {
    const now = new Date().toISOString();
    if (harvestData.id) {
      this.harvests = this.harvests.map((h) => (h.id === harvestData.id ? { ...h, ...harvestData, updated_at: now } : h));
      this.syncCropRevenueLinks();
      this.saveAll();
      return this.harvests.find((h) => h.id === harvestData.id)!;
    } else {
      const newHarvest: Harvest = {
        id: crypto.randomUUID(),
        crop_cycle_id: harvestData.crop_cycle_id,
        harvest_date: harvestData.harvest_date || new Date().toISOString().split('T')[0],
        quantity: harvestData.quantity || 0,
        unit: harvestData.unit || 'bunch',
        revenue_fcfa: harvestData.revenue_fcfa || 0,
        notes: harvestData.notes || null,
        created_at: now,
        updated_at: now,
      };
      this.harvests.push(newHarvest);
      this.syncCropRevenueLinks();
      this.saveAll();
      return newHarvest;
    }
  }
  public deleteHarvest(id: string) {
    this.harvests = this.harvests.filter((h) => h.id !== id);
    this.syncCropRevenueLinks();
    this.saveAll();
    this.queueRemote(() => this.deleteRemote('harvests', id));
  }

  // --- CONTACTS ---
  public getContacts(): Contact[] { return [...this.contacts]; }
  public saveContact(contactData: Partial<Contact> & { id?: string }): Contact {
    const now = new Date().toISOString();
    if (contactData.id) {
      this.contacts = this.contacts.map((c) => c.id === contactData.id ? { ...c, ...contactData, updated_at: now } : c);
      this.saveAll();
      return this.contacts.find((c) => c.id === contactData.id)!;
    } else {
      const newContact: Contact = {
        id: crypto.randomUUID(),
        name: contactData.name || 'Nouveau Contact',
        type: contactData.type || 'customer',
        phone: contactData.phone || '+237 600000000',
        email: contactData.email || '',
        address: contactData.address || '',
        farm_id: contactData.farm_id || null,
        notes: contactData.notes || '',
        created_at: now,
        updated_at: now,
      };
      this.contacts.push(newContact);
      this.saveAll();
      return newContact;
    }
  }
  public deleteContact(id: string) {
    this.contacts = this.contacts.filter((c) => c.id !== id);
    this.saveAll();
    this.queueRemote(() => this.deleteRemote('contacts', id));
  }

  // --- INVENTORY ---
  public getInventory(): InventoryItem[] { return [...this.inventory]; }
  public saveInventoryItem(invData: Partial<InventoryItem> & { id?: string; farm_id: string }): InventoryItem {
    const now = new Date().toISOString();
    if (invData.id) {
      this.inventory = this.inventory.map((i) => i.id === invData.id ? { ...i, ...invData, updated_at: now } : i);
      this.saveAll();
      return this.inventory.find((i) => i.id === invData.id)!;
    } else {
      const newItem: InventoryItem = {
        id: crypto.randomUUID(),
        name: invData.name || 'Article Intrant',
        category: invData.category || 'input',
        quantity: invData.quantity || 1,
        unit: invData.unit || 'sacs',
        price_per_unit: invData.price_per_unit || 0,
        farm_id: invData.farm_id,
        supplier_id: invData.supplier_id || null,
        expiry_date: invData.expiry_date || null,
        created_at: now,
        updated_at: now,
      };
      this.inventory.push(newItem);
      this.saveAll();
      return newItem;
    }
  }
  public deleteInventoryItem(id: string) {
    this.inventory = this.inventory.filter((i) => i.id !== id);
    this.saveAll();
    this.queueRemote(() => this.deleteRemote('inventory_items', id));
  }

  // --- WORKERS ---
  public getWorkers(): Worker[] { return [...this.workers]; }
  public saveWorker(workerData: Partial<Worker> & { id?: string; farm_id: string }): Worker {
    const now = new Date().toISOString();
    if (workerData.id) {
      this.workers = this.workers.map((w) => w.id === workerData.id ? { ...w, ...workerData, updated_at: now } : w);
      this.saveAll();
      return this.workers.find((w) => w.id === workerData.id)!;
    } else {
      const newWorker: Worker = {
        id: crypto.randomUUID(),
        name: workerData.name || 'Ouvrier Agricole',
        role: workerData.role || 'field_worker',
        phone_number: workerData.phone_number || '+237 600000000',
        farm_id: workerData.farm_id,
        daily_wage: workerData.daily_wage ?? 0,
        is_active: workerData.is_active ?? true,
        total_tasks_completed: 0,
        productivity_score: 5.0,
        created_at: now,
        updated_at: now,
      };
      this.workers.push(newWorker);
      this.saveAll();
      return newWorker;
    }
  }
  public deleteWorker(id: string) {
    this.workers = this.workers.filter((w) => w.id !== id);
    this.saveAll();
    this.queueRemote(() => this.deleteRemote('workers', id));
  }

  // --- TASKS ---
  public getTasks(): FarmTask[] { return [...this.tasks]; }
  public saveTask(taskData: Partial<FarmTask> & { id?: string; farm_id: string }): FarmTask {
    const now = new Date().toISOString();
    let assignedWorkerIds: string[] = [];
    if (taskData.worker_ids && taskData.worker_ids.length > 0) {
      assignedWorkerIds = taskData.worker_ids;
    } else if (taskData.worker_id) {
      assignedWorkerIds = [taskData.worker_id];
    }

    const previousTask = taskData.id ? this.tasks.find((t) => t.id === taskData.id) : null;

    // Per-worker wages: use the incoming map (falling back to the stored one),
    // but only keep entries for workers still assigned to the task.
    const workerWages =
      taskData.worker_wages && Object.keys(taskData.worker_wages).length > 0
        ? { ...taskData.worker_wages }
        : previousTask?.worker_wages && Object.keys(previousTask.worker_wages).length > 0
          ? { ...previousTask.worker_wages }
          : undefined;
    if (workerWages) {
      for (const wid of Object.keys(workerWages)) {
        if (!assignedWorkerIds.includes(wid)) delete workerWages[wid];
      }
    }
    // Task-level total is the sum of per-worker wages when they exist.
    const wageAmount =
      workerWages && Object.keys(workerWages).length > 0
        ? Object.values(workerWages).reduce((sum, v) => sum + (Number(v) || 0), 0)
        : typeof taskData.wage_amount === 'number' ? taskData.wage_amount : previousTask?.wage_amount ?? 0;

    // Per-worker advances, modelled as dated batches (advance_batches). A single
    // legacy batch is derived from the flat worker_advances / advance_amount
    // fields when no batch data is provided, keeping backward compatibility.
    let advanceBatches: TaskAdvanceBatch[] | undefined;
    let hadAdvanceData = false;
    if (Array.isArray(taskData.advance_batches)) {
      hadAdvanceData = true;
      if (taskData.advance_batches.length > 0) {
        advanceBatches = taskData.advance_batches.map((b) => ({ ...b, amounts: { ...b.amounts } }));
      }
    } else if (taskData.worker_advances && Object.keys(taskData.worker_advances).length > 0) {
      hadAdvanceData = true;
      advanceBatches = [
        {
          id: 'legacy-' + crypto.randomUUID(),
          date: taskData.assigned_date || previousTask?.assigned_date || new Date().toISOString().split('T')[0],
          amounts: { ...taskData.worker_advances },
        },
      ];
    } else if (previousTask?.advance_batches && previousTask.advance_batches.length > 0) {
      hadAdvanceData = true;
      advanceBatches = previousTask.advance_batches.map((b) => ({ ...b, amounts: { ...b.amounts } }));
    } else if (previousTask?.worker_advances && Object.keys(previousTask.worker_advances).length > 0) {
      hadAdvanceData = true;
      advanceBatches = [
        {
          id: 'legacy-' + previousTask.id,
          date: previousTask.assigned_date || new Date().toISOString().split('T')[0],
          amounts: { ...previousTask.worker_advances },
        },
      ];
    }
    // Prune removed workers and drop empty batches.
    if (advanceBatches) {
      advanceBatches = advanceBatches
        .map((b) => {
          const amounts: Record<string, number> = {};
          for (const wid of Object.keys(b.amounts)) {
            if (assignedWorkerIds.includes(wid)) amounts[wid] = Number(b.amounts[wid]) || 0;
          }
          return { ...b, amounts };
        })
        .filter((b) => Object.values(b.amounts).reduce((s, v) => s + v, 0) > 0);
      if (advanceBatches.length === 0) advanceBatches = undefined;
    }
    let workerAdvances: Record<string, number> | undefined;
    let advanceAmount: number;
    if (hadAdvanceData && advanceBatches) {
      workerAdvances = Object.fromEntries(
        assignedWorkerIds.map((wid) => [wid, advanceBatches!.reduce((s, b) => s + (Number(b.amounts[wid]) || 0), 0)])
      );
      advanceAmount = advanceBatches.reduce((s, b) => s + Object.values(b.amounts).reduce((a, v) => a + v, 0), 0);
    } else if (hadAdvanceData) {
      // Data was provided but fully zeroed out.
      advanceAmount = 0;
    } else {
      advanceAmount = typeof taskData.advance_amount === 'number' ? taskData.advance_amount : previousTask?.advance_amount ?? 0;
    }
    const netWageAmount = Math.max(0, wageAmount - advanceAmount);
    const wagePaid = typeof taskData.wage_paid === 'boolean' ? taskData.wage_paid : previousTask?.wage_paid ?? false;
    let savedTask: FarmTask;

    if (taskData.id) {
      this.tasks = this.tasks.map((t) =>
        t.id === taskData.id
          ? {
              ...t,
              ...taskData,
              worker_ids: assignedWorkerIds,
              worker_id: assignedWorkerIds[0] || null,
              worker_wages: workerWages ?? {},
              worker_advances: workerAdvances ?? {},
              advance_amount: advanceAmount,
              advance_batches: advanceBatches,
              wage_amount: wageAmount,
              wage_paid: wagePaid,
              updated_at: now,
            }
          : t
      );
      savedTask = this.tasks.find((t) => t.id === taskData.id)!;
    } else {
      const newTask: FarmTask = {
        id: crypto.randomUUID(),
        title: taskData.title || 'Tâche Agricole',
        description: taskData.description || '',
        farm_id: taskData.farm_id,
        plot_id: taskData.plot_id || null,
        worker_ids: assignedWorkerIds,
        worker_id: assignedWorkerIds[0] || null,
        worker_wages: workerWages ?? {},
        worker_advances: workerAdvances ?? {},
        advance_amount: advanceAmount,
        advance_batches: advanceBatches,
        wage_amount: wageAmount,
        wage_paid: wagePaid,
        status: taskData.status || 'pending',
        assigned_date: taskData.assigned_date || new Date().toISOString().split('T')[0],
        due_date: taskData.due_date || new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0],
        completed_date: taskData.status === 'completed' ? new Date().toISOString().split('T')[0] : null,
        notes: taskData.notes || '',
        created_at: now,
        updated_at: now,
      };
      this.tasks.push(newTask);
      savedTask = newTask;
    }

    // Advance given up front is cash already out — record it as its own expense.
    const advanceDate = advanceBatches && advanceBatches.length > 0
      ? [...advanceBatches].sort((a, b) => b.date.localeCompare(a.date))[0].date
      : savedTask.completed_date || savedTask.due_date || new Date().toISOString().split('T')[0];
    const existingAdvance = this.financials.find((f) => f.task_id === savedTask.id && f.category === 'Avance Salaire');
    if (savedTask.status !== 'cancelled' && advanceAmount > 0) {
      if (existingAdvance) {
        this.financials = this.financials.map((f) =>
          f.id === existingAdvance.id
            ? {
                ...f,
                amount: advanceAmount,
                worker_id: assignedWorkerIds[0] || null,
                date: advanceDate,
                updated_at: now,
              }
            : f
        );
      } else {
        this.financials.push({
          id: crypto.randomUUID(),
          type: 'expense',
          amount: advanceAmount,
          currency: 'XAF',
          date: advanceDate,
          description: 'Avance sur salaire versée aux ouvriers',
          category: 'Avance Salaire',
          farm_id: savedTask.farm_id,
          worker_id: assignedWorkerIds[0] || null,
          payment_method: 'cash',
          related_contact_id: null,
          task_id: savedTask.id,
          created_at: now,
          updated_at: now,
        });
      }
    } else if (existingAdvance) {
      this.financials = this.financials.filter((f) => f.id !== existingAdvance.id);
    }

    // Salary settlement = wage MINUS the advance already paid.
    const existingExpense = this.financials.find((f) => f.task_id === savedTask.id && f.category === 'Salaires Ouvriers');
    if (savedTask.status !== 'cancelled' && wagePaid && netWageAmount > 0) {
      if (existingExpense) {
        this.financials = this.financials.map((f) =>
          f.id === existingExpense.id
            ? {
                ...f,
                amount: netWageAmount,
                worker_id: assignedWorkerIds[0] || null,
                date: savedTask.completed_date || savedTask.due_date || new Date().toISOString().split('T')[0],
                updated_at: now,
              }
            : f
        );
      } else {
        this.financials.push({
          id: crypto.randomUUID(),
          type: 'expense',
          amount: netWageAmount,
          currency: 'XAF',
          date: savedTask.completed_date || savedTask.due_date || new Date().toISOString().split('T')[0],
          description: 'Paiement des salaires du personnel',
          category: 'Salaires Ouvriers',
          farm_id: savedTask.farm_id,
          worker_id: assignedWorkerIds[0] || null,
          payment_method: 'cash',
          related_contact_id: null,
          task_id: savedTask.id,
          created_at: now,
          updated_at: now,
        });
      }
    } else if (existingExpense) {
      this.financials = this.financials.filter((f) => f.id !== existingExpense.id);
    }

    // Increment completed tasks count for assigned workers if task just transitioned to completed
    if (savedTask.status === 'completed' && previousTask?.status !== 'completed') {
      this.workers = this.workers.map((w) => {
        if (assignedWorkerIds.includes(w.id)) {
          return { ...w, total_tasks_completed: w.total_tasks_completed + 1 };
        }
        return w;
      });
    }

    this.saveAll();
    return savedTask;
  }
  public deleteTask(id: string) {
    const linkedFinancialIds = this.financials.filter((f) => f.task_id === id).map((f) => f.id);
    this.tasks = this.tasks.filter((t) => t.id !== id);
    this.financials = this.financials.filter((f) => f.task_id !== id);
    this.saveAll();
    this.queueRemote(() => this.deleteRemote('farm_tasks', id));
    // The auto-generated Avance/Salaires records must be removed in the cloud
    // too — pushAllToRemote only upserts, it never deletes, so without this
    // the orphaned records reappear after the next remote hydration.
    for (const finId of linkedFinancialIds) {
      this.queueRemote(() => this.deleteRemote('financial_records', finId));
    }
  }

  // --- FINANCIALS ---
  public getFinancials(): FinancialRecord[] { return [...this.financials]; }
  public saveFinancialRecord(finData: Partial<FinancialRecord> & { id?: string; farm_id: string }): FinancialRecord {
    const now = new Date().toISOString();
    if (finData.id) {
      this.financials = this.financials.map((f) => f.id === finData.id ? { ...f, ...finData, updated_at: now } : f);
      this.saveAll();
      return this.financials.find((f) => f.id === finData.id)!;
    } else {
      const newFin: FinancialRecord = {
        id: crypto.randomUUID(),
        type: finData.type || 'income',
        amount: finData.amount || 0,
        currency: 'XAF',
        date: finData.date || new Date().toISOString().split('T')[0],
        description: finData.description || 'Opération financière',
        category: finData.category || 'Vente Récolte',
        farm_id: finData.farm_id,
        worker_id: finData.worker_id || null,
        payment_method: finData.payment_method || 'orange_money',
        related_contact_id: finData.related_contact_id || null,
        created_at: now,
        updated_at: now,
      };
      this.financials.push(newFin);
      this.saveAll();
      return newFin;
    }
  }
  public deleteFinancialRecord(id: string) {
    this.financials = this.financials.filter((f) => f.id !== id);
    this.saveAll();
    this.queueRemote(() => this.deleteRemote('financial_records', id));
  }

  // --- RESTORE (undo helpers) --------------------------------------------
  // Re-insert a previously deleted record (snapshot taken before deletion).
  // Idempotent: a record whose id is already present is left untouched.
  // saveAll() re-pushes the row, and because remote tasks run on a serial
  // queue the re-upsert lands after the delete queued by the removal.

  public restoreFinancialRecord(rec: FinancialRecord) {
    if (!this.financials.some((f) => f.id === rec.id)) this.financials.push({ ...rec });
    this.saveAll();
  }

  public restoreWorker(worker: Worker) {
    if (!this.workers.some((w) => w.id === worker.id)) this.workers.push({ ...worker });
    this.saveAll();
  }

  public restoreContact(contact: Contact) {
    if (!this.contacts.some((c) => c.id === contact.id)) this.contacts.push({ ...contact });
    this.saveAll();
  }

  public restoreInventoryItem(item: InventoryItem) {
    if (!this.inventory.some((i) => i.id === item.id)) this.inventory.push({ ...item });
    this.saveAll();
  }

  public restoreInvestment(inv: Investment) {
    if (!this.investments.some((i) => i.id === inv.id)) this.investments.push({ ...inv });
    this.saveAll();
  }

  public restorePlot(plot: Plot) {
    if (!this.plots.some((p) => p.id === plot.id)) this.plots.push({ ...plot });
    this.saveAll();
  }

  public restoreTask(task: FarmTask, linkedFinancials: FinancialRecord[] = []) {
    if (!this.tasks.some((t) => t.id === task.id)) this.tasks.push({ ...task });
    for (const f of linkedFinancials) {
      if (!this.financials.some((x) => x.id === f.id)) this.financials.push({ ...f });
    }
    this.saveAll();
  }

  public restoreHarvest(harvest: Harvest) {
    if (!this.harvests.some((h) => h.id === harvest.id)) this.harvests.push({ ...harvest });
    this.syncCropRevenueLinks();
    this.saveAll();
  }

  public restoreCropCycle(cycle: CropCycle, harvests: Harvest[] = []) {
    if (!this.cropCycles.some((c) => c.id === cycle.id)) this.cropCycles.push({ ...cycle });
    for (const h of harvests) {
      if (!this.harvests.some((x) => x.id === h.id)) this.harvests.push({ ...h });
    }
    this.syncCropRevenueLinks();
    this.saveAll();
  }

  // --- INVESTMENTS ---
  public getInvestments(): Investment[] { return [...this.investments]; }
  public saveInvestment(invstData: Partial<Investment> & { id?: string }): Investment {
    const now = new Date().toISOString();
    if (invstData.id) {
      this.investments = this.investments.map((i) => i.id === invstData.id ? { ...i, ...invstData, updated_at: now } : i);
      this.saveAll();
      return this.investments.find((i) => i.id === invstData.id)!;
    } else {
      const newInvst: Investment = {
        id: crypto.randomUUID(),
        name: invstData.name || 'Investissement Équipement',
        type: invstData.type || 'equipment',
        amount: invstData.amount || 0,
        date: invstData.date || new Date().toISOString().split('T')[0],
        description: invstData.description || '',
        farm_id: invstData.farm_id || null,
        expected_return: invstData.expected_return || null,
        return_date: invstData.return_date || null,
        status: invstData.status || 'active',
        created_at: now,
        updated_at: now,
      };
      this.investments.push(newInvst);
      this.saveAll();
      return newInvst;
    }
  }
  public deleteInvestment(id: string) {
    this.investments = this.investments.filter((i) => i.id !== id);
    this.saveAll();
    this.queueRemote(() => this.deleteRemote('investments', id));
  }

  // --- BACKUP / RESTORE ---------------------------------------------------
  /** Snapshot of every data repository the app uses (farms, plots, crops, harvests, inventory, workers, tasks, finances, investments, profiles). */
  public exportBackup(): BackupData {
    return buildBackup({
      profiles: this.profiles,
      farms: this.farms,
      plots: this.plots,
      crop_cycles: this.cropCycles,
      harvests: this.harvests,
      contacts: this.contacts,
      inventory: this.inventory,
      workers: this.workers,
      tasks: this.tasks,
      financials: this.financials,
      investments: this.investments,
    });
  }

  /** Replace every data repository with a backup file's contents. */
  public restoreFromBackup(backup: BackupData): void {
    this.profiles = [...backup.data.profiles];
    this.farms = [...backup.data.farms];
    this.plots = [...backup.data.plots];
    this.cropCycles = [...backup.data.crop_cycles];
    this.harvests = [...backup.data.harvests];
    this.contacts = [...backup.data.contacts];
    this.inventory = [...backup.data.inventory];
    this.workers = [...backup.data.workers];
    this.tasks = [...backup.data.tasks];
    this.financials = [...backup.data.financials];
    this.investments = [...backup.data.investments];
    this.snapshotBaseline();
    // saveAll() persists to localStorage and pushes the restored rows to
    // Supabase when a remote backend is attached.
    this.saveAll();
  }
}

export const dbStore = new LocalDatabaseStore();
