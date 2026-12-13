'use client';
import React from 'react';
import { AuthProvider } from '@/contexts/AuthContext';
import ErrorBoundary from '@/components/ErrorBoundary';
import { ActiveCompetitionProvider } from '@/contexts/ActiveCompetitionContext';
import PageTransition from '@/components/PageTransition';

export default function ClientProviders({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <ActiveCompetitionProvider>
        <ErrorBoundary>
          <PageTransition>
            {children}
          </PageTransition>
        </ErrorBoundary>
      </ActiveCompetitionProvider>
    </AuthProvider>
  );
}
