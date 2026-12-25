import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import {
  isCompetitionRuleSnapshot,
  kyorugiRuleSet,
  type CompetitionRuleSnapshot,
  type KyorugiRuleSet,
} from '@/lib/competitionRuleProfiles';

export function useCompetitionRuleSnapshot(competitionId: string | null | undefined) {
  const supabase = useMemo(() => createClient(), []);
  const [snapshot, setSnapshot] = useState<CompetitionRuleSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!competitionId) {
      setSnapshot(null);
      setError('');
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError('');
    void (async () => {
      const { data, error: queryError } = await supabase
        .from('competitions')
        .select('rule_profile_snapshot')
        .eq('id', competitionId)
        .maybeSingle();
      if (cancelled) return;
      if (queryError) {
        setSnapshot(null);
        setError(queryError.message);
      } else {
        setSnapshot(isCompetitionRuleSnapshot(data?.rule_profile_snapshot) ? data.rule_profile_snapshot : null);
      }
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [competitionId, supabase]);

  const kyorugiRules: KyorugiRuleSet = useMemo(() => kyorugiRuleSet(snapshot), [snapshot]);
  return { snapshot, kyorugiRules, loading, error };
}
