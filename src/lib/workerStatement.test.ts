import { describe, expect, it } from 'vitest';
import type { FarmTask } from '../types/database';
import { buildWorkerStatement, normalizeWhatsAppNumber } from './workerStatement';

const makeTask = (partial: Partial<FarmTask> & { id: string }): FarmTask => ({
  title: partial.id,
  farm_id: 'farm-1',
  status: 'completed',
  assigned_date: '2026-09-01',
  due_date: '2026-09-05',
  completed_date: '2026-09-04',
  created_at: '2026-09-01T08:00:00.000Z',
  updated_at: '2026-09-01T08:00:00.000Z',
  ...partial,
});

describe('buildWorkerStatement', () => {
  it('splits advances, settled wages and outstanding balances', () => {
    const tasks: FarmTask[] = [
      makeTask({
        id: 'paid',
        title: 'Paid task',
        worker_ids: ['w1'],
        worker_wages: { w1: 10000 },
        worker_advances: { w1: 3000 },
        advance_amount: 3000,
        wage_amount: 10000,
        wage_paid: true,
      }),
      makeTask({
        id: 'pending',
        title: 'Pending task',
        status: 'in_progress',
        worker_ids: ['w1'],
        worker_wages: { w1: 8000 },
        worker_advances: { w1: 2000 },
        advance_amount: 2000,
        wage_amount: 8000,
        wage_paid: false,
      }),
      makeTask({
        id: 'other',
        title: 'Someone else',
        worker_ids: ['w2'],
        worker_wages: { w2: 5000 },
        wage_amount: 5000,
        wage_paid: true,
      }),
      makeTask({
        id: 'cancelled',
        title: 'Cancelled unpaid',
        status: 'cancelled',
        worker_ids: ['w1'],
        worker_wages: { w1: 4000 },
        wage_amount: 4000,
        wage_paid: false,
      }),
    ];

    const statement = buildWorkerStatement(tasks, 'w1');

    expect(statement.totalAdvances).toBe(5000);
    expect(statement.totalWagesReceived).toBe(7000);
    expect(statement.totalReceived).toBe(12000);
    expect(statement.outstanding).toBe(6000);
    expect(statement.entries).toHaveLength(3);
    expect(statement.pendingEntries).toEqual([
      { taskTitle: 'Pending task', dueDate: '2026-09-05', amount: 6000 },
    ]);
  });

  it('returns zeros for a worker with no tasks', () => {
    const statement = buildWorkerStatement([], 'w1');
    expect(statement.totalReceived).toBe(0);
    expect(statement.outstanding).toBe(0);
    expect(statement.entries).toEqual([]);
  });
});

describe('normalizeWhatsAppNumber', () => {
  it('keeps international numbers as digits only', () => {
    expect(normalizeWhatsAppNumber('+237 690 12 34 56')).toBe('237690123456');
    expect(normalizeWhatsAppNumber('00237 690 12 34 56')).toBe('237690123456');
  });

  it('prefixes local Cameroonian numbers with 237', () => {
    expect(normalizeWhatsAppNumber('690 12 34 56')).toBe('237690123456');
  });
});
