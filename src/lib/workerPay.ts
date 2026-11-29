import type { FarmTask } from '../types/database';

/** IDs of workers assigned to a task (multi-worker with legacy fallback). */
export const taskWorkerIds = (task: FarmTask): string[] =>
  task.worker_ids?.length ? task.worker_ids : task.worker_id ? [task.worker_id] : [];

/** The worker's share of a task's total wage. */
export const workerWageShare = (task: FarmTask, workerId: string): number => {
  const ids = taskWorkerIds(task);
  if (task.worker_wages?.[workerId] != null) return task.worker_wages[workerId];
  return ids.length ? (task.wage_amount ?? 0) / ids.length : 0;
};

/** The advance already paid up front to this worker on a task. */
export const workerAdvanceShare = (task: FarmTask, workerId: string): number => {
  const ids = taskWorkerIds(task);
  if (task.worker_advances?.[workerId] != null) return task.worker_advances[workerId];
  if (task.advance_batches && task.advance_batches.length > 0) {
    return task.advance_batches.reduce((sum, b) => sum + (Number(b.amounts[workerId]) || 0), 0);
  }
  return ids.length ? (task.advance_amount ?? 0) / ids.length : 0;
};

/**
 * Total cash amount a worker has received so far from assigned tasks:
 * advances already paid + salary remainders on tasks whose wage is marked paid.
 */
export const workerTotalReceived = (tasks: FarmTask[], workerId: string): number => {
  let total = 0;
  for (const task of tasks) {
    if (!taskWorkerIds(task).includes(workerId)) continue;
    const advance = workerAdvanceShare(task, workerId);
    const wage = workerWageShare(task, workerId);
    total += advance; // advances are cash paid to the worker
    if (task.wage_paid) total += Math.max(0, wage - advance);
  }
  return total;
};
