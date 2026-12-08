import type { useToast } from '@/hooks/use-toast';
import { ToastAction } from '@/components/ui/toast';

type ToastFn = ReturnType<typeof useToast>['toast'];

/**
 * Show a "deleted" toast with an Undo action that runs `onUndo`
 * (typically a dbStore.restore* call). The toast stays 8s so the
 * user has time to react.
 */
export function toastDeletedWithUndo(
  toast: ToastFn,
  title: string,
  undoLabel: string,
  onUndo: () => void,
) {
  return toast({
    title,
    duration: 8000,
    action: (
      <ToastAction altText={undoLabel} onClick={onUndo}>
        {undoLabel}
      </ToastAction>
    ),
  });
}
