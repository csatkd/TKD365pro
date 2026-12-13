'use client';
import { useState, useEffect, useCallback } from 'react';
import { createClient } from '@/lib/supabase/client';
import type { ArbiterScopeContext } from '@/lib/rolePermissions';

export interface UseArbiterScopeResult {
  scope: ArbiterScopeContext | null;
  loading: boolean;
  error: string | null;
  refresh: () => void;
}

/**
 * useArbiterScope
 *
 * Fetches the tatami assignments for the currently logged-in arbitre from
 * the `scheduler_assignments` table (via `arbiters.email` match).
 *
 * Returns an `ArbiterScopeContext` with the list of tatami numbers the
 * arbitre is assigned to for the given competition.
 *
 * @param competitionId - UUID of the active competition (empty string = skip)
 */
export function useArbiterScope(competitionId: string): UseArbiterScopeResult {
  const supabase = createClient();
  const [scope, setScope] = useState<ArbiterScopeContext | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchScope = useCallback(async () => {
    if (!competitionId) {
      setScope(null);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      // 1. Get the current user's email
      const { data: { user }, error: userErr } = await supabase.auth.getUser();
      if (userErr || !user?.email) {
        setScope(null);
        return;
      }

      // 2. Find the arbiter record matching this email
      const { data: arbiterData, error: arbiterErr } = await supabase
        .from('arbiters')
        .select('id')
        .eq('email', user.email)
        .maybeSingle();

      if (arbiterErr || !arbiterData) {
        // User is not registered as an arbiter — return empty scope
        setScope({ assignedTatamiNumbers: [], competitionId });
        return;
      }

      // 3. Fetch tatami assignments for this arbiter + competition
      const { data: assignments, error: assignErr } = await supabase
        .from('scheduler_assignments')
        .select('tatami_number, discipline, role, status')
        .eq('competition_id', competitionId)
        .eq('arbiter_id', arbiterData.id)
        .in('status', ['en_attente', 'confirmé']);

      if (assignErr) {
        setError(assignErr.message);
        setScope({ assignedTatamiNumbers: [], competitionId });
        return;
      }

      const tatamiNumbers = (assignments ?? [])
        .map((a) => a.tatami_number)
        .filter((n): n is number => typeof n === 'number');

      setScope({
        assignedTatamiNumbers: tatamiNumbers,
        competitionId,
      });
    } catch (err: any) {
      setError(err?.message ?? 'Erreur inattendue');
      setScope(null);
    } finally {
      setLoading(false);
    }
  }, [competitionId]);

  useEffect(() => {
    fetchScope();
  }, [fetchScope]);

  return { scope, loading, error, refresh: fetchScope };
}
