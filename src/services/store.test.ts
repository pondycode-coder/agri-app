import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { dbStore } from "@/services/store";
import { SupabaseBackend, EntityKey } from "@/lib/supabaseBackend";
import { isUuid, stableUuid } from "@/lib/uuid";

beforeEach(() => {
  dbStore.resetToDefaults();
});

describe("LocalDatabaseStore - Tasks & Wages", () => {
  it("creates a task with the provided wage_amount and preserves task-level wages", () => {
    const task = dbStore.saveTask({
      farm_id: "farm-1",
      worker_id: "wrk-1",
      title: "Désherbage",
      status: "pending",
      wage_amount: 4200,
    });

    expect(task.wage_amount).toBe(4200);
    expect(task.wage_paid).toBe(false);
    expect(task.worker_id).toBe("wrk-1");
  });

  it("creates a Salaires Ouvriers expense when a task is marked paid", () => {
    const task = dbStore.saveTask({
      farm_id: "farm-1",
      worker_id: "wrk-1",
      title: "Récolte cacao",
      wage_amount: 3500,
      status: "completed",
      wage_paid: true,
    });

    const expenses = dbStore.getFinancials().filter((f) => f.task_id === task.id);
    expect(expenses).toHaveLength(1);
    expect(expenses[0].type).toBe("expense");
    expect(expenses[0].amount).toBe(3500);
    expect(expenses[0].category).toBe("Salaires Ouvriers");
    expect(expenses[0].worker_id).toBe("wrk-1");
  });

  it("removes the linked expense when a paid task is unmarked", () => {
    const task = dbStore.saveTask({
      farm_id: "farm-1",
      worker_id: "wrk-1",
      title: "Récolte cacao",
      wage_amount: 3500,
      status: "completed",
      wage_paid: true,
    });

    expect(dbStore.getFinancials().filter((f) => f.task_id === task.id)).toHaveLength(1);

    dbStore.saveTask({ ...task, wage_paid: false });

    expect(dbStore.getFinancials().filter((f) => f.task_id === task.id)).toHaveLength(0);
  });

  it("updates the linked expense amount when wage_amount changes", () => {
    const task = dbStore.saveTask({
      farm_id: "farm-1",
      worker_id: "wrk-1",
      title: "Récolte cacao",
      wage_amount: 3500,
      status: "completed",
      wage_paid: true,
    });

    dbStore.saveTask({ ...task, wage_amount: 4000 });

    const expense = dbStore.getFinancials().find((f) => f.task_id === task.id)!;
    expect(expense.amount).toBe(4000);
  });

  it("does not create an expense for cancelled paid tasks", () => {
    const task = dbStore.saveTask({
      farm_id: "farm-1",
      worker_id: "wrk-1",
      title: "Tâche annulée",
      wage_amount: 3500,
      status: "cancelled",
      wage_paid: true,
    });

    expect(dbStore.getFinancials().filter((f) => f.task_id === task.id)).toHaveLength(0);
  });

  it("deletes the linked expense when the task is deleted", () => {
    const task = dbStore.saveTask({
      farm_id: "farm-1",
      worker_id: "wrk-1",
      title: "Récolte cacao",
      wage_amount: 3500,
      status: "completed",
      wage_paid: true,
    });

    expect(dbStore.getFinancials().filter((f) => f.task_id === task.id)).toHaveLength(1);

    dbStore.deleteTask(task.id);

    expect(dbStore.getTasks().some((t) => t.id === task.id)).toBe(false);
    expect(dbStore.getFinancials().filter((f) => f.task_id === task.id)).toHaveLength(0);
  });

  it("sums per-worker wages into the task total and the linked expense", () => {
    const task = dbStore.saveTask({
      farm_id: "farm-1",
      worker_ids: ["wrk-1", "wrk-2"],
      title: "Récolte cacao",
      status: "completed",
      wage_paid: true,
      worker_wages: { "wrk-1": 2000, "wrk-2": 1500 },
    });

    expect(task.wage_amount).toBe(3500);
    expect(task.worker_wages).toEqual({ "wrk-1": 2000, "wrk-2": 1500 });
    const expense = dbStore.getFinancials().find((f) => f.task_id === task.id)!;
    expect(expense.amount).toBe(3500);
  });

  it("prunes worker_wages for workers removed from the task", () => {
    const task = dbStore.saveTask({
      farm_id: "farm-1",
      worker_ids: ["wrk-1", "wrk-2"],
      title: "Désherbage",
      status: "completed",
      wage_paid: true,
      worker_wages: { "wrk-1": 2000, "wrk-2": 1500 },
    });

    const updated = dbStore.saveTask({
      ...task,
      worker_ids: ["wrk-1"],
      worker_wages: { "wrk-1": 2000, "wrk-2": 1500 },
    });

    expect(updated.worker_wages).toEqual({ "wrk-1": 2000 });
    expect(updated.wage_amount).toBe(2000);
    const expense = dbStore.getFinancials().find((f) => f.task_id === task.id)!;
    expect(expense.amount).toBe(2000);
  });

  it("records an Avance Salaire expense and nets the salary by the advance", () => {
    const task = dbStore.saveTask({
      farm_id: "farm-1",
      worker_ids: ["wrk-1", "wrk-2"],
      title: "Récolte cacao",
      status: "completed",
      wage_paid: true,
      worker_wages: { "wrk-1": 2000, "wrk-2": 1500 },
      worker_advances: { "wrk-1": 1000 },
    });

    expect(task.wage_amount).toBe(3500);
    expect(task.advance_amount).toBe(1000);

    const advance = dbStore.getFinancials().find((f) => f.task_id === task.id && f.category === "Avance Salaire");
    const salary = dbStore.getFinancials().find((f) => f.task_id === task.id && f.category === "Salaires Ouvriers");

    expect(advance).toBeDefined();
    expect(advance!.amount).toBe(1000);
    expect(salary).toBeDefined();
    expect(salary!.amount).toBe(2500); // 3500 - 1000
  });

  it("removes the advance expense when the advance is zeroed out", () => {
    const task = dbStore.saveTask({
      farm_id: "farm-1",
      worker_ids: ["wrk-1"],
      title: "Désherbage",
      status: "completed",
      wage_paid: true,
      worker_wages: { "wrk-1": 2000 },
      worker_advances: { "wrk-1": 500 },
    });

    expect(dbStore.getFinancials().filter((f) => f.task_id === task.id && f.category === "Avance Salaire")).toHaveLength(1);

    const updated = dbStore.saveTask({
      ...task,
      worker_ids: ["wrk-1"],
      worker_wages: { "wrk-1": 2000 },
      advance_batches: [],
    });

    expect(updated.advance_amount).toBe(0);
    expect(dbStore.getFinancials().filter((f) => f.task_id === task.id && f.category === "Avance Salaire")).toHaveLength(0);
    const salary = dbStore.getFinancials().find((f) => f.task_id === task.id && f.category === "Salaires Ouvriers")!;
    expect(salary.amount).toBe(2000);
  });

  it("prunes worker_advances for workers removed from the task", () => {
    const task = dbStore.saveTask({
      farm_id: "farm-1",
      worker_ids: ["wrk-1", "wrk-2"],
      title: "Désherbage",
      status: "completed",
      wage_paid: true,
      worker_wages: { "wrk-1": 2000, "wrk-2": 1500 },
      worker_advances: { "wrk-1": 500, "wrk-2": 300 },
    });

    const updated = dbStore.saveTask({
      ...task,
      worker_ids: ["wrk-1"],
      worker_wages: { "wrk-1": 2000 },
      worker_advances: { "wrk-1": 500, "wrk-2": 300 },
    });

    expect(updated.worker_advances).toEqual({ "wrk-1": 500 });
    expect(updated.advance_amount).toBe(500);
  });

  it("saves multiple dated advance batches and derives totals + the financial record date", () => {
    const task = dbStore.saveTask({
      farm_id: "farm-1",
      worker_ids: ["wrk-1", "wrk-2"],
      title: "Plantation",
      status: "in_progress",
      wage_paid: true,
      worker_wages: { "wrk-1": 3000, "wrk-2": 2000 },
      advance_batches: [
        { id: "b1", date: "2026-09-01", amounts: { "wrk-1": 500, "wrk-2": 300 } },
        { id: "b2", date: "2026-09-08", amounts: { "wrk-1": 200, "wrk-2": 0 } },
      ],
    });

    expect(task.advance_batches).toHaveLength(2);
    expect(task.advance_amount).toBe(1000); // 800 + 200
    expect(task.worker_advances).toEqual({ "wrk-1": 700, "wrk-2": 300 });

    const advance = dbStore.getFinancials().find((f) => f.task_id === task.id && f.category === "Avance Salaire");
    expect(advance).toBeDefined();
    expect(advance!.amount).toBe(1000);
    expect(advance!.date).toBe("2026-09-08"); // latest batch date
    const salary = dbStore.getFinancials().find((f) => f.task_id === task.id && f.category === "Salaires Ouvriers");
    expect(salary!.amount).toBe(4000); // 5000 - 1000
  });

  it("drops empty batches but keeps non-zero ones after edits", () => {
    const task = dbStore.saveTask({
      farm_id: "farm-1",
      worker_ids: ["wrk-1"],
      title: "Récolte",
      status: "in_progress",
      worker_wages: { "wrk-1": 1000 },
      advance_batches: [
        { id: "b1", date: "2026-09-01", amounts: { "wrk-1": 400 } },
        { id: "b2", date: "2026-09-05", amounts: { "wrk-1": 0 } },
      ],
    });

    expect(task.advance_batches).toHaveLength(1);
    expect(task.advance_batches![0].id).toBe("b1");
    expect(task.advance_amount).toBe(400);
  });

  it("prunes advance batches when workers are removed from the task", () => {
    const task = dbStore.saveTask({
      farm_id: "farm-1",
      worker_ids: ["wrk-1", "wrk-2"],
      title: "Élagage",
      status: "in_progress",
      wage_paid: true,
      worker_wages: { "wrk-1": 2000, "wrk-2": 1500 },
      advance_batches: [
        { id: "b1", date: "2026-09-03", amounts: { "wrk-1": 500, "wrk-2": 300 } },
      ],
    });

    const updated = dbStore.saveTask({
      ...task,
      worker_ids: ["wrk-1"],
      worker_wages: { "wrk-1": 2000 },
      advance_batches: [
        { id: "b1", date: "2026-09-03", amounts: { "wrk-1": 500, "wrk-2": 300 } },
      ],
    });

    expect(updated.advance_batches).toHaveLength(1);
    expect(updated.advance_batches![0].amounts).toEqual({ "wrk-1": 500 });
    expect(updated.worker_advances).toEqual({ "wrk-1": 500 });
    expect(updated.advance_amount).toBe(500);
    const salary = dbStore.getFinancials().find((f) => f.task_id === task.id && f.category === "Salaires Ouvriers")!;
    expect(salary.amount).toBe(1500); // 2000 - 500
  });
});

describe("LocalDatabaseStore - CRUD", () => {
  it("creates and updates a farm", () => {
    const farm = dbStore.saveFarm({ name: "Ferme Test", location: "Douala", size_in_hectares: 5 });
    expect(dbStore.getFarms().some((f) => f.id === farm.id)).toBe(true);

    const updated = dbStore.saveFarm({ id: farm.id, name: "Ferme Test 2" });
    expect(updated.name).toBe("Ferme Test 2");
  });

  it("deletes a plot and decrements the farm plot count", () => {
    const countBefore = dbStore.getPlots("farm-2").length;
    expect(countBefore).toBeGreaterThan(0);

    dbStore.deletePlot("plot-4");

    const countAfter = dbStore.getPlots("farm-2").length;
    const farmAfter = dbStore.getFarms().find((f) => f.id === "farm-2")!;
    expect(countAfter).toBe(countBefore - 1);
    expect(farmAfter.plots).toBe(countAfter);
    expect(dbStore.getPlots().some((p) => p.id === "plot-4")).toBe(false);
  });

  it("tracks inventory total via price and quantity", () => {
    const item = dbStore.saveInventoryItem({
      farm_id: "farm-1",
      name: "Engrais",
      quantity: 10,
      unit: "sacs",
      price_per_unit: 5000,
    });
    expect(item.quantity * item.price_per_unit).toBe(50000);
  });
});

class FakeBackend extends SupabaseBackend {
  public fetchCalls = 0;
  public failFetch = false;
  public upsertCalls = 0;
  public failUpsert = false;
  public upserts: Array<{ table: EntityKey; rows: Record<string, unknown>[] }> = [];
  public removeCalls = 0;
  public failRemove = false;
  public removes: Array<{ table: EntityKey; id: string }> = [];
  public tables: Record<string, unknown[]> = {};
  constructor(farmId: string) {
    super(farmId);
  }
  isConfigured() {
    return true;
  }
  isActive() {
    return Boolean(this.farmId);
  }
  async fetchAll<T>(_table: EntityKey): Promise<T[]> {
    this.fetchCalls += 1;
    if (this.failFetch) throw new Error("network down");
    return (this.tables[_table] || []) as T[];
  }
  async upsert(_table: EntityKey, _rows: Record<string, unknown>[]): Promise<{ ok: boolean; error?: string }> {
    this.upsertCalls += 1;
    this.upserts.push({ table: _table, rows: _rows });
    if (this.failUpsert) return { ok: false, error: "permission denied" };
    return { ok: true };
  }
  async remove(_table: EntityKey, _id: string): Promise<{ ok: boolean; error?: string }> {
    this.removeCalls += 1;
    this.removes.push({ table: _table, id: _id });
    if (this.failRemove) return { ok: false, error: "permission denied" };
    return { ok: true };
  }
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 10));

describe("LocalDatabaseStore - remote sync", () => {
  afterEach(() => {
    dbStore.attachRemote(null);
  });

  it("does not wipe the local cache when remote hydration fails", async () => {
    const backend = new FakeBackend("farm-1");
    backend.failFetch = true;
    dbStore.attachRemote(backend);

    const localNames = dbStore.getWorkers().map((w) => w.name);
    await dbStore.hydrateFromRemote("farm-1");

    expect(dbStore.getWorkers().map((w) => w.name)).toEqual(localNames);
    expect(dbStore.lastSyncError).toContain("Échec");
  });

  it("surfaces a failed delete through lastSyncError", async () => {
    const backend = new FakeBackend("farm-1");
    backend.failRemove = true;
    dbStore.attachRemote(backend);

    const id = dbStore.getWorkers()[0].id;
    dbStore.deleteWorker(id);
    await flush();

    expect(backend.removeCalls).toBeGreaterThan(0);
    expect(dbStore.lastSyncError).toContain("workers");
  });

  it("clears the sync error after a successful retry", async () => {
    const backend = new FakeBackend("farm-1");
    backend.failUpsert = true;
    dbStore.attachRemote(backend);

    dbStore.saveWorker({ farm_id: "farm-1", name: "Test", role: "field_worker" });
    await flush();
    expect(dbStore.lastSyncError).not.toBeNull();

    backend.failUpsert = false;
    dbStore.syncNow();
    await flush();

    expect(dbStore.lastSyncError).toBeNull();
    expect(dbStore.lastSyncedAt).not.toBeNull();
  });

  it("applies remote data after a successful hydration", async () => {
    const backend = new FakeBackend("farm-1");
    dbStore.attachRemote(backend);

    await dbStore.hydrateFromRemote("farm-1");
    await flush();

    expect(dbStore.getWorkers()).toHaveLength(0);
  });

  it("mirrors deletion of a task's linked financial records to the remote", async () => {
    const backend = new FakeBackend("farm-1");
    dbStore.attachRemote(backend);

    const task = dbStore.saveTask({
      farm_id: "farm-1",
      worker_id: "wrk-1",
      title: "Récolte cacao",
      wage_amount: 3500,
      status: "completed",
      wage_paid: true,
    });
    const linkedIds = dbStore.getFinancials().filter((f) => f.task_id === task.id).map((f) => f.id);
    expect(linkedIds.length).toBeGreaterThan(0);

    dbStore.deleteTask(task.id);
    await flush();

    expect(backend.removes.some((r) => r.table === "farm_tasks")).toBe(true);
    for (const id of linkedIds) {
      expect(backend.removes.some((r) => r.table === "financial_records" && r.id === id)).toBe(true);
    }
  });

  it("prunes orphaned task-linked financial records after hydration", async () => {
    const backend = new FakeBackend("farm-1");
    const now = new Date().toISOString();
    backend.tables["financial_records"] = [
      {
        id: "fin-orphan",
        type: "expense",
        amount: 1000,
        currency: "XAF",
        date: "2026-09-01",
        description: "Paiement des salaires du personnel",
        category: "Salaires Ouvriers",
        farm_id: "farm-1",
        worker_id: "wrk-1",
        payment_method: "cash",
        related_contact_id: null,
        task_id: "task-deleted-1",
        created_at: now,
        updated_at: now,
      },
    ];
    dbStore.attachRemote(backend);

    await dbStore.hydrateFromRemote("farm-1");
    await flush();

    expect(dbStore.getFinancials().some((f) => f.id === "fin-orphan")).toBe(false);
    expect(backend.removes.some((r) => r.table === "financial_records" && r.id === "fin-orphan")).toBe(true);
  });

  it("normalizes null farm_tasks JSONB columns before pushing", async () => {
    const backend = new FakeBackend("farm-1");
    const now = new Date().toISOString();
    backend.tables["farm_tasks"] = [
      {
        id: "task-null-cols",
        title: "Tâche héritée",
        farm_id: "farm-1",
        status: "pending",
        worker_ids: null,
        worker_wages: null,
        worker_advances: null,
        advance_amount: null,
        advance_batches: null,
        created_at: now,
        updated_at: now,
      },
    ];
    dbStore.attachRemote(backend);

    await dbStore.hydrateFromRemote("farm-1");
    await flush();

    const lastTaskPush = backend.upserts.filter((u) => u.table === "farm_tasks").pop()!;
    const row = lastTaskPush.rows.find((r) => r.id === "task-null-cols")!;
    expect(row.worker_ids).toEqual([]);
    expect(row.worker_wages).toEqual({});
    expect(row.worker_advances).toEqual({});
    expect(row.advance_amount).toBe(0);
    expect(row.advance_batches).toEqual([]);
  });

  it("pushes farm_tasks before task-linked financial_records", async () => {
    const backend = new FakeBackend("farm-1");
    dbStore.attachRemote(backend);

    dbStore.saveTask({
      farm_id: "farm-1",
      worker_id: "wrk-1",
      title: "Récolte cacao",
      wage_amount: 3500,
      status: "completed",
      wage_paid: true,
    });
    await flush();

    const farmTasksAt = backend.upserts.findIndex((u) => u.table === "farm_tasks");
    const financialsAt = backend.upserts.findIndex((u) => u.table === "financial_records");
    expect(farmTasksAt).toBeGreaterThanOrEqual(0);
    expect(financialsAt).toBeGreaterThan(farmTasksAt);
  });
});

describe("LocalDatabaseStore - harvest revenue sync", () => {
  afterEach(() => {
    dbStore.attachRemote(null);
  });

  it("keys auto harvest revenue records with valid, deterministic UUIDs", () => {
    dbStore.hydrateLocal();
    const first = dbStore
      .getFinancials()
      .filter((f) => f.category === "Vente Récolte" && f.crop_cycle_id)
      .map((f) => f.id)
      .sort();

    expect(first.length).toBeGreaterThan(0);
    for (const id of first) expect(isUuid(id)).toBe(true);
    expect(first).toContain(stableUuid("harvest", "harvest-1"));

    dbStore.hydrateLocal();
    const second = dbStore
      .getFinancials()
      .filter((f) => f.category === "Vente Récolte" && f.crop_cycle_id)
      .map((f) => f.id)
      .sort();
    expect(second).toEqual(first);
  });

  it("re-keys legacy non-UUID harvest revenue ids before pushing", async () => {
    dbStore.hydrateLocal();
    const legacyId = "harvest-harvest-1";
    const legacyRecord = {
      id: legacyId,
      type: "income" as const,
      amount: 675000,
      currency: "XAF" as const,
      date: "2025-02-12",
      description: "Récolte — Cacao",
      category: "Vente Récolte",
      farm_id: "farm-1",
      crop_cycle_id: "crop-2",
      payment_method: "cash" as const,
      related_contact_id: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    localStorage.setItem(
      "agri_financials",
      JSON.stringify([...dbStore.getFinancials(), legacyRecord]),
    );
    // Load the legacy row into memory; the next sync must drop the malformed
    // id and re-key the harvest revenue to a deterministic UUID.
    dbStore.hydrateLocal();

    expect(dbStore.getFinancials().some((f) => f.id === legacyId)).toBe(false);
    const autoIds = dbStore
      .getFinancials()
      .filter((f) => f.category === "Vente Récolte" && f.crop_cycle_id)
      .map((f) => f.id);
    expect(autoIds.length).toBeGreaterThan(0);
    for (const id of autoIds) expect(isUuid(id)).toBe(true);

    const backend = new FakeBackend("farm-1");
    dbStore.attachRemote(backend);
    await flush();

    const pushedIds = backend.upserts
      .filter((u) => u.table === "financial_records")
      .flatMap((u) => u.rows.map((r) => r.id));
    expect(pushedIds.length).toBeGreaterThan(0);
    expect(pushedIds).not.toContain(legacyId);
    for (const id of pushedIds) expect(isUuid(id)).toBe(true);
  });
});

describe("LocalDatabaseStore - restore (undo delete)", () => {
  afterEach(() => {
    dbStore.attachRemote(null);
  });

  it("restores a deleted financial record locally and pushes it back", async () => {
    const backend = new FakeBackend("farm-1");
    dbStore.attachRemote(backend);
    await flush();

    const rec = dbStore.saveFinancialRecord({
      farm_id: "farm-1",
      type: "expense",
      amount: 12345,
      description: "Undo me",
      category: "Autre Dépense",
      date: "2026-09-01",
    });
    await flush();
    expect(dbStore.getFinancials().some((f) => f.id === rec.id)).toBe(true);

    dbStore.deleteFinancialRecord(rec.id);
    expect(dbStore.getFinancials().some((f) => f.id === rec.id)).toBe(false);

    dbStore.restoreFinancialRecord(rec);
    await flush();

    expect(dbStore.getFinancials().some((f) => f.id === rec.id)).toBe(true);
    const pushedIds = backend.upserts
      .filter((u) => u.table === "financial_records")
      .flatMap((u) => u.rows.map((r) => r.id));
    expect(pushedIds).toContain(rec.id);
    // Idempotent: restoring twice does not duplicate the row.
    dbStore.restoreFinancialRecord(rec);
    expect(dbStore.getFinancials().filter((f) => f.id === rec.id)).toHaveLength(1);
  });

  it("restores a deleted task together with its linked financial records", async () => {
    const task = dbStore.saveTask({
      farm_id: "farm-1",
      worker_id: "wrk-1",
      title: "Undo task",
      wage_amount: 3500,
      status: "completed",
      wage_paid: true,
    });
    const linked = dbStore.getFinancials().filter((f) => f.task_id === task.id);
    expect(linked.length).toBeGreaterThan(0);

    dbStore.deleteTask(task.id);
    expect(dbStore.getTasks().some((t) => t.id === task.id)).toBe(false);
    expect(dbStore.getFinancials().some((f) => f.task_id === task.id)).toBe(false);

    dbStore.restoreTask(task, linked);
    expect(dbStore.getTasks().some((t) => t.id === task.id)).toBe(true);
    expect(dbStore.getFinancials().filter((f) => f.task_id === task.id)).toHaveLength(linked.length);
  });

  it("returns pendingSyncCount to zero after queued pushes complete", async () => {
    const backend = new FakeBackend("farm-1");
    dbStore.attachRemote(backend);
    await flush();
    expect(dbStore.pendingSyncCount).toBe(0);

    dbStore.saveWorker({ farm_id: "farm-1", name: "Pending Test", role: "field_worker" });
    await flush();
    await flush();
    expect(dbStore.pendingSyncCount).toBe(0);
  });
});

describe("LocalDatabaseStore - conflict-safe hydrate, activity log & auto-backup", () => {
  afterEach(() => {
    dbStore.attachRemote(null);
  });

  it("keeps newer local edits when hydrating with pending sync work", async () => {
    const backend = new FakeBackend("farm-1");
    dbStore.attachRemote(backend);
    await flush();

    // Local edit made while sync pushes are still queued.
    const local = dbStore.saveWorker({ farm_id: "farm-1", name: "Local Newer Name", role: "field_worker" });
    const localOnly = dbStore.saveWorker({ farm_id: "farm-1", name: "Local Only Worker", role: "field_worker" });
    expect(dbStore.pendingSyncCount).toBeGreaterThan(0);

    // The server holds an older copy of the same worker.
    backend.tables["workers"] = [
      {
        ...local,
        name: "Server Older Name",
        updated_at: "2020-01-01T00:00:00.000Z",
      },
    ];

    await dbStore.hydrateFromRemote("farm-1");

    const workers = dbStore.getWorkers();
    expect(workers.find((w) => w.id === local.id)?.name).toBe("Local Newer Name");
    expect(workers.some((w) => w.id === localOnly.id && w.name === "Local Only Worker")).toBe(true);
  });

  it("logs created and deleted activity entries", async () => {
    await flush();
    const worker = dbStore.saveWorker({
      farm_id: "farm-1",
      name: "Activity Log Worker",
      role: "field_worker",
    });

    let log = dbStore.getActivityLog();
    expect(log.some((e) => e.action === "created" && e.entity === "workers" && e.label === "Activity Log Worker")).toBe(true);

    dbStore.deleteWorker(worker.id);

    log = dbStore.getActivityLog();
    expect(log.some((e) => e.action === "deleted" && e.entity === "workers" && e.id === worker.id)).toBe(true);
  });

  it("creates a daily automatic backup that can be restored", async () => {
    // Force a fresh snapshot for today (earlier tests may have created one).
    localStorage.removeItem(`agri_auto_backup_${new Date().toISOString().split('T')[0]}`);
    dbStore.saveWorker({ farm_id: "farm-1", name: "Backup Snapshot Worker", role: "field_worker" });
    await flush();

    const backups = dbStore.listAutoBackups();
    expect(backups.length).toBeGreaterThan(0);
    const latest = backups[0];
    expect(latest.key).toContain("agri_auto_backup_");

    const data = dbStore.getAutoBackup(latest.key);
    expect(data).not.toBeNull();
    expect(data!.data.workers.some((w) => w.name === "Backup Snapshot Worker")).toBe(true);
  });
});