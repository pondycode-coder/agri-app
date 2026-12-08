import { useRef, useState, type ReactNode, type TouchEvent } from 'react';
import { Button } from '@/components/ui/button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useI18n } from '@/context/I18nProvider';
import { Pencil, Trash2 } from 'lucide-react';

/** Renders children (list rows) as cards on mobile; hidden on md+ where pages
 * show the classic table instead. */
export function MobileListContainer({ children }: { children: ReactNode }) {
  return <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">{children}</div>;
}

export function MobileEmptyState({ message, action }: { message: string; action?: ReactNode }) {
  return (
    <div className="md:hidden flex flex-col items-center gap-3 p-8 text-center text-sm text-slate-500">
      <span>{message}</span>
      {action}
    </div>
  );
}

interface MobileListItemProps {
  children: ReactNode;
  onEdit?: () => void;
  onDelete?: () => void;
  /** Record name shown in the delete confirmation (and enables the undo hint). */
  deleteConfirmLabel?: string;
}

/** Single mobile list row with optional edit/delete actions and swipe gestures
 *  (swipe right = edit, swipe left = delete confirmation; vertical scrolling
 *  is preserved via touch-pan-y). */
export function MobileListItem({ children, onEdit, onDelete, deleteConfirmLabel }: MobileListItemProps) {
  const { t } = useI18n();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const startRef = useRef<{ x: number; y: number } | null>(null);

  const handleTouchStart = (e: TouchEvent) => {
    const touch = e.touches[0];
    if (touch) startRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleTouchMove = (e: TouchEvent) => {
    const start = startRef.current;
    const touch = e.touches[0];
    if (!start || !touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dy) > Math.abs(dx)) {
      setDragging(false);
      setOffset(0);
      return;
    }
    setDragging(true);
    let next = dx;
    if (next < 0 && !onDelete) next = 0;
    if (next > 0 && !onEdit) next = 0;
    setOffset(Math.max(-112, Math.min(112, next)));
  };

  const handleTouchEnd = () => {
    if (offset <= -72 && onDelete) setDeleteOpen(true);
    else if (offset >= 72 && onEdit) onEdit();
    setOffset(0);
    setDragging(false);
    startRef.current = null;
  };

  return (
    <div className="relative overflow-hidden">
      {onEdit && (
        <div aria-hidden="true" className="absolute inset-y-0 left-0 flex w-28 items-center bg-emerald-500 pl-4 text-white">
          <Pencil className="h-5 w-5" />
        </div>
      )}
      {onDelete && (
        <div aria-hidden="true" className="absolute inset-y-0 right-0 flex w-28 items-center justify-end bg-red-500 pr-4 text-white">
          <Trash2 className="h-5 w-5" />
        </div>
      )}
      <div
        className="relative flex touch-pan-y items-center justify-between gap-3 bg-card px-4 py-3.5"
        style={{
          transform: `translateX(${offset}px)`,
          transition: dragging ? 'none' : 'transform 200ms ease-out',
        }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
      >
        <div className="min-w-0 flex-1">{children}</div>
        <div className="flex items-center gap-1 shrink-0">
          {onEdit && (
            <Button variant="ghost" size="icon" onClick={onEdit} aria-label={t('common.edit')}>
              <Pencil className="h-4 w-4" />
            </Button>
          )}
          {onDelete && (
            <Button variant="ghost" size="icon" aria-label={t('common.delete')} onClick={() => setDeleteOpen(true)}>
              <Trash2 className="h-4 w-4 text-red-500" />
            </Button>
          )}
        </div>
      </div>
      {onDelete && (
        <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t('common.confirm')}</AlertDialogTitle>
              <AlertDialogDescription>{t('common.areYouSure')}{deleteConfirmLabel ? <> «{deleteConfirmLabel}». {t('common.deleteUndoHint')}</> : null}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  setDeleteOpen(false);
                  onDelete();
                }}
              >
                {t('common.delete')}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </div>
  );
}