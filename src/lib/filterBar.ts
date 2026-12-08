/** Classes for the collapsible secondary-controls wrapper on list pages. */
export function mobileFiltersClass(open: boolean): string {
  return open
    ? 'flex flex-col gap-3 sm:flex sm:flex-row sm:items-center'
    : 'hidden sm:flex sm:flex-row sm:items-center';
}

/** Sticky-on-mobile classes for a filter bar container. */
export const STICKY_FILTER_BAR_CLASS =
  'sticky top-[68px] z-20 border-b bg-white/95 backdrop-blur dark:bg-slate-950/95 md:static md:bg-transparent md:backdrop-blur-none dark:md:bg-transparent';
