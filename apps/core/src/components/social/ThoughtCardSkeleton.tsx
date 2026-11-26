import React from 'react';
import { Skeleton, SkeletonText } from '@qoe/ui/skeleton';

export function ThoughtCardSkeleton() {
  return (
    <div className="w-full rounded-2xl border border-border/50 bg-card p-4 sm:p-5 shadow-sm space-y-3">
      {/* Header: Avatar + Author Info */}
      <div className="flex items-center gap-3">
        <Skeleton shape="circle" className="h-10 w-10 shrink-0" />
        <div className="space-y-1.5 flex-1">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-3 w-20" />
        </div>
      </div>

      {/* Content lines */}
      <SkeletonText lines={2} lastLineWidth="75%" className="pt-1" />

      {/* Action Row */}
      <div className="flex items-center justify-between pt-2 border-t border-border/30">
        <Skeleton className="h-4 w-12" />
        <Skeleton className="h-4 w-12" />
        <Skeleton className="h-4 w-12" />
        <Skeleton className="h-4 w-12" />
      </div>
    </div>
  );
}
