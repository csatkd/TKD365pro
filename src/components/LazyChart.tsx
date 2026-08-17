'use client';
import React, { Suspense, lazy, ReactNode } from 'react';

interface LazyChartProps {
  children: ReactNode;
  fallback?: ReactNode;
}

export function LazyChart({ children, fallback }: LazyChartProps) {
  return (
    <Suspense fallback={fallback || <ChartSkeleton />}>
      {children}
    </Suspense>
  );
}

function ChartSkeleton() {
  return (
    <div className="w-full h-64 bg-gradient-to-r from-slate-100 to-slate-50 rounded-xl animate-pulse flex items-center justify-center">
      <div className="text-slate-400 text-sm font-500">Chargement du graphique...</div>
    </div>
  );
}

export default LazyChart;