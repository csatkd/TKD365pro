'use client';
import React, { useState, useEffect, useCallback } from 'react';
import { Sparkles, ChevronDown, ChevronUp, RefreshCw, Users, Trophy, Zap, AlertCircle } from 'lucide-react';
import { useChat } from '@/lib/hooks/useChat';
import { createClient } from '@/lib/supabase/client';
import toast from 'react-hot-toast';

interface MatchingContext {
  mode: 'competition' | 'bracket';
  competitionName?: string;
  discipline?: string;
  categoryName?: string;
  bracketType?: string;
  ageGroup?: string;
  gender?: string;
}

interface AIMatchingPanelProps {
  context: MatchingContext;
  className?: string;
}

interface Recommendation {
  title: string;
  reason: string;
  type: 'club' | 'athlete' | 'bracket' | 'general';
}

function parseRecommendations(raw: string): Recommendation[] {
  const lines = raw.split('\n').filter(l => l.trim());
  const recs: Recommendation[] = [];
  let current: Partial<Recommendation> | null = null;

  for (const line of lines) {
    const trimmed = line.replace(/^[-*•]\s*/, '').trim();
    if (!trimmed) continue;

    // Detect numbered items or bold headers
    const headerMatch = trimmed.match(/^\*?\*?(\d+[\.\)]|[A-Z][\.\)])\s*\*?\*?\s*(.+)/);
    const boldMatch = trimmed.match(/^\*\*(.+?)\*\*[:\s]*(.*)/);

    if (headerMatch || boldMatch) {
      if (current?.title) recs.push(current as Recommendation);
      const title = boldMatch ? boldMatch[1] : (headerMatch ? headerMatch[2] : trimmed);
      const reason = boldMatch ? boldMatch[2] : '';
      current = {
        title: title.replace(/\*\*/g, '').trim(),
        reason: reason.trim(),
        type: 'general',
      };
    } else if (current) {
      current.reason = current.reason ? `${current.reason} ${trimmed}` : trimmed;
    } else {
      recs.push({ title: trimmed.slice(0, 80), reason: trimmed, type: 'general' });
    }
  }
  if (current?.title) recs.push(current as Recommendation);

  // Classify types
  return recs.slice(0, 6).map(r => {
    const lower = (r.title + r.reason).toLowerCase();
    if (lower.includes('club') || lower.includes('équipe')) return { ...r, type: 'club' as const };
    if (lower.includes('athlète') || lower.includes('athlete') || lower.includes('combattant')) return { ...r, type: 'athlete' as const };
    if (lower.includes('tableau') || lower.includes('bracket') || lower.includes('tirage')) return { ...r, type: 'bracket' as const };
    return { ...r, type: 'general' as const };
  });
}

const TYPE_STYLES: Record<string, { bg: string; text: string; icon: React.ReactNode }> = {
  club:    { bg: 'bg-blue-50 border-blue-200',   text: 'text-blue-700',   icon: <Users size={12} /> },
  athlete: { bg: 'bg-orange-50 border-orange-200', text: 'text-orange-700', icon: <Trophy size={12} /> },
  bracket: { bg: 'bg-purple-50 border-purple-200', text: 'text-purple-700', icon: <Zap size={12} /> },
  general: { bg: 'bg-gray-50 border-gray-200',   text: 'text-gray-700',   icon: <Sparkles size={12} /> },
};

export default function AIMatchingPanel({ context, className = '' }: AIMatchingPanelProps) {
  const supabase = createClient();
  const [expanded, setExpanded] = useState(false);
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [perfSummary, setPerfSummary] = useState<string>('');
  const [hasLoaded, setHasLoaded] = useState(false);

  const { response, isLoading, error, sendMessage } = useChat('ANTHROPIC', 'claude-sonnet-4-5-20250929', false);

  useEffect(() => {
    if (error) toast.error(error.message);
  }, [error]);

  useEffect(() => {
    if (response && !isLoading) {
      const recs = parseRecommendations(response);
      setRecommendations(recs);
      setHasLoaded(true);
    }
  }, [response, isLoading]);

  const fetchPerformanceData = useCallback(async () => {
    try {
      // Fetch recent athlete performance metrics
      const { data: metrics } = await supabase
        .from('athlete_performance_metrics')
        .select('athlete_id, metric_type:discipline, metric_value:avg_score, recorded_at:created_at')
        .order('created_at', { ascending: false })
        .limit(20);

      // Fetch recent competition results
      const { data: results } = await supabase
        .from('competition_final_results')
        .select('athlete_name, club_name:athlete_club, rank:final_rank, discipline:event_type, competition_id')
        .order('created_at', { ascending: false })
        .limit(15);

      // Fetch historical leaderboard
      const { data: leaderboard } = await supabase
        .from('historical_leaderboard')
        .select('athlete_name, club_name, discipline:competition_type, rank:rank_position, points:total_points')
        .order('total_points', { ascending: false })
        .limit(10);

      // Fetch athlete competition entries
      const { data: entries } = await supabase
        .from('athlete_competition_entries')
        .select('athlete_id, competition_id, category, status:entry_status')
        .limit(20);

      const summary: string[] = [];

      if (results && results.length > 0) {
        const topClubs = [...new Set(results.map(r => r.club_name).filter(Boolean))].slice(0, 5);
        summary.push(`Clubs les plus actifs en compétition récente: ${topClubs.join(', ')}`);
        const topAthletes = results.filter(r => r.rank <= 3).map(r => `${r.athlete_name} (${r.club_name}, rang ${r.rank})`).slice(0, 5);
        if (topAthletes.length) summary.push(`Athlètes podium récents: ${topAthletes.join('; ')}`);
      }

      if (leaderboard && leaderboard.length > 0) {
        const topLeaders = leaderboard.slice(0, 5).map(l => `${l.athlete_name} (${l.club_name}, ${l.points} pts)`);
        summary.push(`Classement historique top 5: ${topLeaders.join('; ')}`);
      }

      if (metrics && metrics.length > 0) {
        const avgValue = metrics.reduce((sum, m) => sum + (Number(m.metric_value) || 0), 0) / metrics.length;
        summary.push(`Métriques de performance: ${metrics.length} enregistrements, valeur moyenne ${avgValue.toFixed(1)}`);
      }

      if (entries && entries.length > 0) {
        const confirmedEntries = entries.filter(e => e.status === 'confirmed').length;
        summary.push(`Inscriptions compétitions: ${entries.length} total, ${confirmedEntries} confirmées`);
      }

      return summary.join('. ');
    } catch {
      return 'Données de performance non disponibles.';
    }
  }, [supabase]);

  const generateRecommendations = useCallback(async () => {
    setRecommendations([]);
    setHasLoaded(false);

    const perfData = await fetchPerformanceData();
    setPerfSummary(perfData);

    const systemPrompt = context.mode === 'competition'
      ? `Tu es un expert en organisation de compétitions de Taekwondo. Analyse les données de performance passées et fournis des recommandations précises pour la création de compétitions. Réponds en français, de manière concise et structurée avec des points numérotés.`
      : `Tu es un expert en gestion de tableaux de compétition de Taekwondo. Analyse les données de performance passées et fournis des recommandations pour l'assignation des tableaux et le placement des athlètes. Réponds en français, de manière concise et structurée avec des points numérotés.`;

    const userPrompt = context.mode === 'competition'
      ? `Contexte de la compétition:
- Nom: ${context.competitionName || 'Non défini'}
- Discipline: ${context.discipline || 'Non définie'}

Données de performance passées:
${perfData}

Fournis 4-5 recommandations spécifiques pour:
1. Quels clubs inviter en priorité basé sur leur historique de participation
2. Quelles catégories d'âge/poids seraient les plus compétitives
3. Le format de tableau recommandé selon le nombre habituel de participants
4. Les athlètes à surveiller pour cette discipline
5. Suggestions pour maximiser la participation`
      : `Contexte du tableau:
- Compétition: ${context.competitionName || 'Non définie'}
- Catégorie: ${context.categoryName || 'Non définie'}
- Type de tableau: ${context.bracketType || 'Non défini'}
- Discipline: ${context.discipline || 'Non définie'}
- Groupe d'âge: ${context.ageGroup || 'Non défini'}
- Genre: ${context.gender || 'Non défini'}

Données de performance passées:
${perfData}

Fournis 4-5 recommandations spécifiques pour:
1. Quels athlètes/clubs correspondent le mieux à cette catégorie selon leurs performances passées
2. Comment optimiser le placement dans le tableau (têtes de série recommandées)
3. Les matchs potentiellement déséquilibrés à éviter
4. Le type de tableau le plus adapté selon le niveau des participants
5. Précautions particulières pour cette catégorie`;

    sendMessage([
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ], { temperature: 0.4, max_tokens: 800 });
  }, [context, fetchPerformanceData, sendMessage]);

  const handleToggle = () => {
    const next = !expanded;
    setExpanded(next);
    if (next && !hasLoaded && !isLoading) {
      generateRecommendations();
    }
  };

  return (
    <div className={`rounded-2xl border border-purple-200 bg-gradient-to-br from-purple-50 to-indigo-50 overflow-hidden ${className}`}>
      {/* Header toggle */}
      <button
        type="button"
        onClick={handleToggle}
        className="w-full flex items-center justify-between px-4 py-3 hover:bg-purple-100/50 transition-colors"
      >
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-purple-500/20 border border-purple-500/30">
            <Sparkles size={14} className="text-purple-600" />
          </div>
          <span className="text-sm font-700 text-purple-800">
            Recommandations IA — Correspondances sémantiques
          </span>
          {isLoading && (
            <RefreshCw size={12} className="text-purple-500 animate-spin" />
          )}
        </div>
        {expanded
          ? <ChevronUp size={16} className="text-purple-500" />
          : <ChevronDown size={16} className="text-purple-500" />}
      </button>

      {expanded && (
        <div className="px-4 pb-4 space-y-3">
          {/* Loading state */}
          {isLoading && (
            <div className="flex items-center gap-3 py-4">
              <RefreshCw size={16} className="text-purple-500 animate-spin flex-shrink-0" />
              <div>
                <p className="text-sm font-600 text-purple-700">Analyse des performances passées…</p>
                <p className="text-xs text-purple-500 mt-0.5">Claude analyse les données pour générer des recommandations personnalisées</p>
              </div>
            </div>
          )}

          {/* Recommendations */}
          {!isLoading && recommendations.length > 0 && (
            <div className="space-y-2">
              {recommendations.map((rec, i) => {
                const style = TYPE_STYLES[rec.type];
                return (
                  <div key={i} className={`rounded-xl border p-3 ${style.bg}`}>
                    <div className="flex items-start gap-2">
                      <span className={`mt-0.5 flex-shrink-0 ${style.text}`}>{style.icon}</span>
                      <div>
                        <p className={`text-xs font-700 ${style.text}`}>{rec.title}</p>
                        {rec.reason && rec.reason !== rec.title && (
                          <p className="text-xs text-gray-600 mt-0.5 leading-relaxed">{rec.reason.slice(0, 200)}</p>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Empty / error state */}
          {!isLoading && hasLoaded && recommendations.length === 0 && (
            <div className="flex items-center gap-2 py-3 text-purple-600">
              <AlertCircle size={14} />
              <p className="text-xs">Aucune recommandation générée. Réessayez.</p>
            </div>
          )}

          {/* Refresh button */}
          {!isLoading && hasLoaded && (
            <button
              type="button"
              onClick={generateRecommendations}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-500/20 text-purple-700 text-xs font-600 hover:bg-purple-500/30 transition-colors border border-purple-300"
            >
              <RefreshCw size={11} />
              Actualiser les recommandations
            </button>
          )}

          {/* Data source note */}
          {perfSummary && (
            <p className="text-xs text-purple-400 border-t border-purple-200 pt-2">
              Basé sur: résultats de compétitions, classements historiques et métriques de performance
            </p>
          )}
        </div>
      )}
    </div>
  );
}
