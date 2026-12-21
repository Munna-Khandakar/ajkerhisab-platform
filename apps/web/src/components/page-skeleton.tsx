import { Skeleton } from '@ajkerhisab/ui';

/** Placeholder shaped like a page header and content, for URL-dependent page bodies. */
export function PageSkeleton() {
  return (
    <div aria-busy="true" className="grid content-start gap-6">
      <Skeleton className="h-10 w-1/2" />
      <Skeleton className="h-40" />
    </div>
  );
}
