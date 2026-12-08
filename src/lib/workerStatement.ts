import type { FarmTask } from '../types/database';
import { taskWorkerIds, workerAdvanceShare, workerWageShare } from './workerPay';

export interface StatementEntry {
  date: string;
  taskTitle: string;
  kind: 'advance' | 'wage';
  amount: number;
}

export interface PendingEntry {
  taskTitle: string;
  dueDate: string;
  amount: number;
}

export interface WorkerStatement {
  /** Cash actually received: advances + settled wage remainders. */
  entries: StatementEntry[];
  /** Unpaid balances on non-cancelled tasks, still owed to the worker. */
  pendingEntries: PendingEntry[];
  totalAdvances: number;
  totalWagesReceived: number;
  totalReceived: number;
  outstanding: number;
}

/**
 * Build a worker's payment statement from the task list.
 * Mirrors workerTotalReceived semantics: advances are cash already paid,
 * and the wage remainder (gross wage − advance) counts once the task is
 * marked paid. Unpaid remainders are reported separately as outstanding.
 */
export function buildWorkerStatement(tasks: FarmTask[], workerId: string): WorkerStatement {
  const entries: StatementEntry[] = [];
  const pendingEntries: PendingEntry[] = [];
  let totalAdvances = 0;
  let totalWagesReceived = 0;
  let outstanding = 0;

  for (const task of tasks) {
    if (!taskWorkerIds(task).includes(workerId)) continue;
    const advance = workerAdvanceShare(task, workerId);
    const wage = workerWageShare(task, workerId);
    const remainder = Math.max(0, wage - advance);

    if (advance > 0) {
      totalAdvances += advance;
      const batchDate = task.advance_batches
        ?.map((b) => b.date)
        .filter(Boolean)
        .sort()
        .at(-1);
      entries.push({
        date: batchDate || task.assigned_date || task.due_date || '',
        taskTitle: task.title,
        kind: 'advance',
        amount: advance,
      });
    }

    if (task.wage_paid) {
      if (remainder > 0) {
        totalWagesReceived += remainder;
        entries.push({
          date: task.completed_date || task.due_date || task.assigned_date || '',
          taskTitle: task.title,
          kind: 'wage',
          amount: remainder,
        });
      }
    } else if (task.status !== 'cancelled' && remainder > 0) {
      outstanding += remainder;
      pendingEntries.push({
        taskTitle: task.title,
        dueDate: task.due_date || '',
        amount: remainder,
      });
    }
  }

  entries.sort((a, b) => (a.date || '').localeCompare(b.date || ''));

  return {
    entries,
    pendingEntries,
    totalAdvances,
    totalWagesReceived,
    totalReceived: totalAdvances + totalWagesReceived,
    outstanding,
  };
}

/**
 * Normalize a phone number for a wa.me link: digits only, international
 * format. Local Cameroonian numbers (9 digits starting with 6) get the
 * 237 country code prepended.
 */
export function normalizeWhatsAppNumber(phone: string): string {
  let digits = phone.replace(/[^\d]/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length === 9 && digits.startsWith('6')) digits = `237${digits}`;
  return digits;
}

/** Escape user-supplied text before embedding it in generated HTML. */
export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
