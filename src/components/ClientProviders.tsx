'use client';
import React from 'react';
import { AuthProvider } from '@/contexts/AuthContext';
import ErrorBoundary from '@/components/ErrorBoundary';
import { ActiveCompetitionProvider } from '@/contexts/ActiveCompetitionContext';

export default function ClientProviders({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <ActiveCompetitionProvider>
        <ErrorBoundary>
          {children}
        </ErrorBoundary>
      </ActiveCompetitionProvider>
    </AuthProvider>
  );
}
