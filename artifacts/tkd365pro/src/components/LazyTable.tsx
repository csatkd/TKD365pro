'use client';
import React, { Suspense, ReactNode } from 'react';

interface LazyTableProps {
  children: ReactNode;
  fallback?: ReactNode;
  rows?: number;
}

export function LazyTable({ children, fallback, rows = 5 }: LazyTableProps) {
  return (
    <Suspense fallback={fallback || <TableSkeleton rows={rows} />}>
      {children}
    </Suspense>
  );
}

function TableSkeleton({ rows }: { rows: number }) {
  return (
    <div className="w-full space-y-2">
      <div className="h-10 bg-gradient-to-r from-slate-100 to-slate-50 rounded-lg animate-pulse" />
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-8 bg-gradient-to-r from-slate-50 to-slate-100 rounded-lg animate-pulse" />
      ))}
    </div>
  );
}

export default LazyTable;