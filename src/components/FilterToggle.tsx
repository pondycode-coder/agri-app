import { Filter } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

/**
 * Mobile-only toggle that collapses a page's secondary filter controls
 * behind a "Filters" button (with an active-count badge). On sm+ screens
 * the controls are always visible, so this button is hidden.
 */
export function MobileFilterToggle({
  open,
  count,
  label,
  onToggle,
}: {
  open: boolean;
  count: number;
  label: string;
  onToggle: () => void;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      className="shrink-0 sm:hidden"
      onClick={onToggle}
      aria-expanded={open}
    >
      <Filter className="mr-2 h-4 w-4" />
      {label}
      {count > 0 && (
        <Badge className="ml-2 bg-emerald-600 text-white hover:bg-emerald-700">{count}</Badge>
      )}
    </Button>
  );
}
