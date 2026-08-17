'use client';
import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import { createClient } from '@/lib/supabase/client';

export interface ActiveCompetition {
  id: string;
  name: string;
  date_start: string | null;
  city: string | null;
  status: string | null;
}

interface ActiveCompetitionContextValue {
  activeCompetition: ActiveCompetition | null;
  setActiveCompetition: (comp: ActiveCompetition | null) => void;
  competitions: ActiveCompetition[];
  loadingCompetitions: boolean;
  refreshCompetitions: () => Promise<void>;
  showSelectorModal: boolean;
  openSelectorModal: () => void;
  closeSelectorModal: () => void;
}

const STORAGE_KEY = 'tkd365_active_competition';

const ActiveCompetitionContext = createContext<ActiveCompetitionContextValue | null>(null);

export function ActiveCompetitionProvider({ children }: { children: ReactNode }) {
  const supabase = createClient();
  const [activeCompetition, setActiveCompetitionState] = useState<ActiveCompetition | null>(null);
  const [competitions, setCompetitions] = useState<ActiveCompetition[]>([]);
  const [loadingCompetitions, setLoadingCompetitions] = useState(false);
  const [showSelectorModal, setShowSelectorModal] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  // Hydrate from localStorage after mount
  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored) as ActiveCompetition;
        setActiveCompetitionState(parsed);
      }
    } catch {
      // ignore
    }
    setHydrated(true);
  }, []);

  const setActiveCompetition = useCallback((comp: ActiveCompetition | null) => {
    setActiveCompetitionState(comp);
    try {
      if (comp) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(comp));
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // ignore
    }
  }, []);

  const refreshCompetitions = useCallback(async () => {
    setLoadingCompetitions(true);
    const { data, error } = await supabase
      .from('competitions')
      .select('id, name, date_start, city, status')
      .in('status', ['open', 'live', 'ongoing'])
      .order('date_start', { ascending: false });
    if (!error && data) {
      const comps = data as ActiveCompetition[];
      setCompetitions(comps);
      // If stored competition no longer exists in the list, clear it
      if (activeCompetition && !comps.find(c => c.id === activeCompetition.id)) {
        setActiveCompetition(null);
      }
    }
    setLoadingCompetitions(false);
  }, [activeCompetition, setActiveCompetition]);

  useEffect(() => {
    if (hydrated) {
      refreshCompetitions();
    }
  }, [hydrated]);

  const openSelectorModal = useCallback(() => setShowSelectorModal(true), []);
  const closeSelectorModal = useCallback(() => setShowSelectorModal(false), []);

  return (
    <ActiveCompetitionContext.Provider value={{
      activeCompetition,
      setActiveCompetition,
      competitions,
      loadingCompetitions,
      refreshCompetitions,
      showSelectorModal,
      openSelectorModal,
      closeSelectorModal,
    }}>
      {children}
    </ActiveCompetitionContext.Provider>
  );
}

export function useActiveCompetition(): ActiveCompetitionContextValue {
  const ctx = useContext(ActiveCompetitionContext);
  if (!ctx) throw new Error('useActiveCompetition must be used within ActiveCompetitionProvider');
  return ctx;
}
