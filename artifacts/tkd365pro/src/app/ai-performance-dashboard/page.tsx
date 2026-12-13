'use client';
import React, { useState, useEffect } from 'react';
import TopBar from '@/components/TopBar';
import { useChat } from '@/lib/hooks/useChat';
import toast from 'react-hot-toast';
import {
  TrendingUp,
  Trophy,
  Calendar,
  Brain,
  Sparkles,
  RefreshCw,
  ChevronRight,
  Activity,
  Target,
  Users,
  Zap,
  BarChart2,
  Clock,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface TabId {
  id: 'trends' | 'brackets' | 'scheduling';
  label: string;
  icon: React.ReactNode;
  description: string;
}

interface AnalysisCard {
  title: string;
  value: string;
  delta?: string;
  positive?: boolean;
}

// ─── Mock Context Data ────────────────────────────────────────────────────────

const ATHLETE_CONTEXT = `
Données de performance des athlètes (6 derniers mois):
- 847 athlètes actifs, 23 ligues, 68 clubs
- Kyorugi: taux de victoire moyen 61.4%, progression +4.2% vs période précédente
- Poomsae: score moyen 7.82/10, top performers: Tunis (8.41), Sfax (8.19)
- Catégories en croissance: -58kg (+18% participants), +87kg (+12%)
- Catégories en déclin: -49kg (-8%), Cadets (-5%)
- Taux de blessures: 3.2% (en baisse de 1.1%)
- Médailles internationales: 14 or, 22 argent, 31 bronze (saison en cours)
- Athlètes élite (niveau national): 42 actifs, 8 qualifiés internationaux
- Progression ceintures: 78.4% taux de réussite aux passages de grade
- Clubs les plus performants: Étoile Tunis (96.4), Académie Sfax (91.7), Sousse Champions (88.2)
`;

const BRACKET_CONTEXT = `
Données des compétitions et tableaux (saison 2025-2026):
- 22 compétitions organisées, 4 à venir
- Taux de participation moyen: 89.3%
- Surprises (upset rate): 24.7% des matchs
- Catégories avec plus de surprises: -68kg (31%), +87kg (28%)
- Têtes de série confirmées: 67.8% atteignent les demi-finales
- Forfaits de dernière minute: 8.4% en moyenne
- Compétitions nationales: 3 prévues (Mai, Juillet, Octobre 2026)
- Compétitions régionales: 8 prévues sur les 6 prochains mois
- Athlètes qualifiés pour championnats: 42 (kyorugi), 28 (poomsae)
- Historique des confrontations disponible pour 89% des paires potentielles
`;

const SCHEDULING_CONTEXT = `
Données de planification des compétitions (2026):
- Calendrier actuel: 22 événements planifiés
- Conflits détectés: 3 chevauchements de dates entre ligues
- Disponibilité des tatamis: 12 salles homologuées, capacité max 8 tatamis simultanés
- Périodes de forte demande: Avril-Mai, Septembre-Octobre
- Périodes creuses: Juillet-Août (vacances scolaires)
- Arbitres certifiés disponibles: 87 (niveau national), 234 (niveau régional)
- Contraintes: Ramadan (Mars 2026), examens scolaires (Juin, Novembre)
- Budget moyen par compétition nationale: 18,500 FCFA
- Budget moyen par compétition régionale: 6,200 FCFA
- Délai moyen d'organisation: 6 semaines (national), 3 semaines (régional)
`;

// ─── Sub-components ───────────────────────────────────────────────────────────

function StatCard({ title, value, delta, positive }: AnalysisCard) {
  return (
    <div className="bg-white/5 border border-white/10 rounded-xl p-4 flex flex-col gap-1">
      <span className="text-xs text-slate-400 font-medium uppercase tracking-wide">{title}</span>
      <span className="text-2xl font-bold text-white">{value}</span>
      {delta && (
        <span className={`text-xs font-semibold ${positive ? 'text-emerald-400' : 'text-rose-400'}`}>
          {delta}
        </span>
      )}
    </div>
  );
}

function LoadingPulse() {
  return (
    <div className="flex items-center gap-3 py-6">
      <div className="flex gap-1">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="w-2 h-2 rounded-full bg-violet-400 animate-bounce"
            style={{ animationDelay: `${i * 0.15}s` }}
          />
        ))}
      </div>
      <span className="text-slate-400 text-sm">Analyse en cours par Claude…</span>
    </div>
  );
}

function AIResponseBlock({ content, isLoading }: { content: string; isLoading: boolean }) {
  if (isLoading && !content) return <LoadingPulse />;
  if (!content) return null;

  // Parse sections from the AI response for better display
  const lines = content.split('\n').filter((l) => l.trim());

  return (
    <div className="mt-4 space-y-2">
      {lines.map((line, idx) => {
        const isBullet = line.trim().startsWith('-') || line.trim().startsWith('•');
        const isHeader = line.trim().startsWith('##') || line.trim().startsWith('**') || /^\d+\./.test(line.trim());
        const cleanLine = line.replace(/^[-•]\s*/, '').replace(/\*\*/g, '').replace(/^##\s*/, '').replace(/^\d+\.\s*/, '');

        if (isHeader) {
          return (
            <div key={idx} className="flex items-center gap-2 mt-4 mb-1">
              <div className="w-1 h-4 rounded-full bg-violet-500" />
              <span className="text-sm font-semibold text-violet-300">{cleanLine}</span>
            </div>
          );
        }
        if (isBullet) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-2">
              <ChevronRight className="w-3.5 h-3.5 text-violet-400 mt-0.5 shrink-0" />
              <span className="text-sm text-slate-300 leading-relaxed">{cleanLine}</span>
            </div>
          );
        }
        return (
          <p key={idx} className="text-sm text-slate-300 leading-relaxed">
            {cleanLine}
          </p>
        );
      })}
      {isLoading && (
        <span className="inline-block w-1.5 h-4 bg-violet-400 animate-pulse rounded-sm ml-1" />
      )}
    </div>
  );
}

// ─── Tab: Athlete Performance Trends ─────────────────────────────────────────

function TrendsTab() {
  const { response, isLoading, error, sendMessage } = useChat('ANTHROPIC', 'claude-sonnet-4-5-20250929', true);
  const [hasAnalyzed, setHasAnalyzed] = useState(false);

  useEffect(() => {
    if (error) toast.error(error.message);
  }, [error]);

  const analyze = () => {
    setHasAnalyzed(true);
    sendMessage(
      [
        {
          role: 'system',
          content: `Tu es un expert en analyse de performance sportive pour la Fédération Tunisienne de Taekwondo. 
Tu analyses les données de performance des athlètes et fournis des insights stratégiques en français.
Sois précis, actionnable et structuré. Utilise des sections claires avec des points concrets.`,
        },
        {
          role: 'user',
          content: `Analyse les tendances de performance des athlètes suivantes et fournis:
1. Les tendances clés à surveiller (positives et négatives)
2. Les catégories/disciplines avec le plus fort potentiel de croissance
3. Les athlètes/clubs nécessitant une attention particulière
4. Des recommandations concrètes pour améliorer les performances globales

${ATHLETE_CONTEXT}

Fournis une analyse structurée, concise et orientée action.`,
        },
      ],
      { max_tokens: 1200, temperature: 0.4 }
    );
  };

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard title="Athlètes Actifs" value="847" delta="+12% vs N-1" positive />
        <StatCard title="Taux de Victoire" value="61.4%" delta="+4.2 pts" positive />
        <StatCard title="Médailles Intl." value="67" delta="+8 vs saison préc." positive />
        <StatCard title="Taux Blessures" value="3.2%" delta="-1.1 pts" positive />
      </div>

      {/* Analysis Panel */}
      <div className="bg-gradient-to-br from-violet-950/60 to-slate-900/80 border border-violet-500/20 rounded-2xl p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Brain className="w-5 h-5 text-violet-400" />
              <h3 className="text-base font-semibold text-white">Analyse IA des Tendances</h3>
            </div>
            <p className="text-sm text-slate-400">
              Claude analyse les données de performance sur 6 mois pour identifier les tendances clés.
            </p>
          </div>
          <button
            onClick={analyze}
            disabled={isLoading}
            className="flex items-center gap-2 px-4 py-2 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-medium rounded-lg transition-colors shrink-0"
          >
            {isLoading ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            {hasAnalyzed ? 'Réanalyser' : 'Analyser'}
          </button>
        </div>

        {!hasAnalyzed && !isLoading && (
          <div className="mt-6 flex flex-col items-center justify-center py-8 text-center">
            <Activity className="w-10 h-10 text-violet-500/50 mb-3" />
            <p className="text-slate-500 text-sm">Cliquez sur "Analyser" pour obtenir une analyse IA des tendances de performance.</p>
          </div>
        )}

        <AIResponseBlock content={response} isLoading={isLoading} />
      </div>

      {/* Performance Breakdown */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white/5 border border-white/10 rounded-xl p-5">
          <h4 className="text-sm font-semibold text-slate-300 mb-3 flex items-center gap-2">
            <Target className="w-4 h-4 text-amber-400" />
            Disciplines — Taux de Réussite
          </h4>
          <div className="space-y-3">
            {[
              { name: 'Kyorugi', rate: 61.4, color: 'bg-blue-500' },
              { name: 'Poomsae', rate: 78.2, color: 'bg-emerald-500' },
              { name: 'Cassé', rate: 84.6, color: 'bg-amber-500' },
              { name: 'Passages Grade', rate: 78.4, color: 'bg-violet-500' },
            ].map((d) => (
              <div key={d.name}>
                <div className="flex justify-between text-xs text-slate-400 mb-1">
                  <span>{d.name}</span>
                  <span className="font-medium text-white">{d.rate}%</span>
                </div>
                <div className="h-1.5 bg-white/10 rounded-full overflow-hidden">
                  <div className={`h-full ${d.color} rounded-full`} style={{ width: `${d.rate}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white/5 border border-white/10 rounded-xl p-5">
          <h4 className="text-sm font-semibold text-slate-300 mb-3 flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-emerald-400" />
            Top Clubs — Score Performance
          </h4>
          <div className="space-y-2">
            {[
              { name: 'Étoile Tunis', score: 96.4, medals: 34 },
              { name: 'Académie Sfax', score: 91.7, medals: 28 },
              { name: 'Sousse Champions', score: 88.2, medals: 24 },
              { name: 'Bizerte Elite', score: 83.5, medals: 19 },
              { name: 'Nabeul Sport', score: 79.8, medals: 16 },
            ].map((c, i) => (
              <div key={c.name} className="flex items-center gap-3">
                <span className="text-xs font-bold text-slate-500 w-4">{i + 1}</span>
                <div className="flex-1 min-w-0">
                  <span className="text-sm text-slate-200 truncate block">{c.name}</span>
                </div>
                <span className="text-xs text-amber-400 font-semibold">{c.medals} méd.</span>
                <span className="text-xs font-bold text-white w-10 text-right">{c.score}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Tab: Bracket Outcome Predictions ────────────────────────────────────────

function BracketsTab() {
  const { response, isLoading, error, sendMessage } = useChat('ANTHROPIC', 'claude-sonnet-4-5-20250929', true);
  const [hasAnalyzed, setHasAnalyzed] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState('-68kg Kyorugi');

  useEffect(() => {
    if (error) toast.error(error.message);
  }, [error]);

  const categories = ['-58kg Kyorugi', '-68kg Kyorugi', '+87kg Kyorugi', 'Poomsae Senior', 'Poomsae Junior'];

  const predict = () => {
    setHasAnalyzed(true);
    sendMessage(
      [
        {
          role: 'system',
          content: `Tu es un analyste sportif expert en Taekwondo. Tu prédis les résultats de compétitions 
en te basant sur les données historiques et les statistiques de performance. Réponds en français avec des prédictions 
structurées, des probabilités estimées et des justifications claires.`,
        },
        {
          role: 'user',
          content: `Prédit les résultats probables pour la catégorie "${selectedCategory}" lors des prochaines compétitions nationales.

${BRACKET_CONTEXT}

Fournis:
1. Les 3-4 favoris principaux avec probabilités estimées de podium
2. Les potentielles surprises (upsets) à surveiller
3. Les confrontations clés à anticiper
4. Le taux de confirmation des têtes de série prévu
5. Les facteurs de risque (forfaits, blessures, forme récente)

Base-toi sur les statistiques fournies pour des prédictions réalistes.`,
        },
      ],
      { max_tokens: 1000, temperature: 0.5 }
    );
  };

  return (
    <div className="space-y-6">
      {/* Stats Row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard title="Compétitions à Venir" value="4" />
        <StatCard title="Taux Confirmation Têtes" value="67.8%" delta="+2.1 pts" positive />
        <StatCard title="Taux Surprises" value="24.7%" delta="-1.3 pts" positive />
        <StatCard title="Forfaits Moyens" value="8.4%" delta="-0.6 pts" positive />
      </div>

      {/* Category Selector + Predict */}
      <div className="bg-gradient-to-br from-blue-950/60 to-slate-900/80 border border-blue-500/20 rounded-2xl p-6">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Trophy className="w-5 h-5 text-blue-400" />
              <h3 className="text-base font-semibold text-white">Prédiction des Tableaux</h3>
            </div>
            <p className="text-sm text-slate-400">
              Sélectionnez une catégorie pour obtenir des prédictions basées sur les données historiques.
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="bg-white/10 border border-white/20 text-white text-sm rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              {categories.map((c) => (
                <option key={c} value={c} className="bg-slate-800">
                  {c}
                </option>
              ))}
            </select>
            <button
              onClick={predict}
              disabled={isLoading}
              className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-medium rounded-lg transition-colors"
            >
              {isLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
              {hasAnalyzed ? 'Recalculer' : 'Prédire'}
            </button>
          </div>
        </div>

        {!hasAnalyzed && !isLoading && (
          <div className="mt-6 flex flex-col items-center justify-center py-8 text-center">
            <BarChart2 className="w-10 h-10 text-blue-500/50 mb-3" />
            <p className="text-slate-500 text-sm">Sélectionnez une catégorie et cliquez sur "Prédire" pour obtenir les prédictions IA.</p>
          </div>
        )}

        <AIResponseBlock content={response} isLoading={isLoading} />
      </div>

      {/* Historical Bracket Stats */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white/5 border border-white/10 rounded-xl p-5">
          <h4 className="text-sm font-semibold text-slate-300 mb-3 flex items-center gap-2">
            <BarChart2 className="w-4 h-4 text-blue-400" />
            Taux de Surprises par Catégorie
          </h4>
          <div className="space-y-3">
            {[
              { cat: '-68kg Kyorugi', rate: 31, color: 'bg-rose-500' },
              { cat: '+87kg Kyorugi', rate: 28, color: 'bg-orange-500' },
              { cat: '-80kg Kyorugi', rate: 22, color: 'bg-amber-500' },
              { cat: 'Poomsae Senior', rate: 18, color: 'bg-blue-500' },
              { cat: '-58kg Kyorugi', rate: 15, color: 'bg-emerald-500' },
            ].map((d) => (
              <div key={d.cat}>
                <div className="flex justify-between text-xs text-slate-400 mb-1">
                  <span>{d.cat}</span>
                  <span className="font-medium text-white">{d.rate}%</span>
                </div>
                <div className="h-1.5 bg-white/10 rounded-full overflow-hidden">
                  <div className={`h-full ${d.color} rounded-full`} style={{ width: `${d.rate * 2.5}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white/5 border border-white/10 rounded-xl p-5">
          <h4 className="text-sm font-semibold text-slate-300 mb-3 flex items-center gap-2">
            <Users className="w-4 h-4 text-violet-400" />
            Compétitions à Venir
          </h4>
          <div className="space-y-3">
            {[
              { name: 'Championnat National Kyorugi', date: 'Mai 2026', athletes: 312, status: 'confirmed' },
              { name: 'Régional Tunis — Poomsae', date: 'Juin 2026', athletes: 148, status: 'confirmed' },
              { name: 'Championnat National Poomsae', date: 'Juil. 2026', athletes: 264, status: 'pending' },
              { name: 'Coupe Fédérale Kyorugi', date: 'Oct. 2026', athletes: 420, status: 'pending' },
            ].map((c) => (
              <div key={c.name} className="flex items-center gap-3">
                {c.status === 'confirmed' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : (
                  <Clock className="w-4 h-4 text-amber-400 shrink-0" />
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-slate-200 truncate">{c.name}</p>
                  <p className="text-xs text-slate-500">{c.date} · {c.athletes} athlètes</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Tab: Competition Scheduling ──────────────────────────────────────────────

function SchedulingTab() {
  const { response, isLoading, error, sendMessage } = useChat('ANTHROPIC', 'claude-sonnet-4-5-20250929', true);
  const [hasAnalyzed, setHasAnalyzed] = useState(false);

  useEffect(() => {
    if (error) toast.error(error.message);
  }, [error]);

  const recommend = () => {
    setHasAnalyzed(true);
    sendMessage(
      [
        {
          role: 'system',
          content: `Tu es un expert en planification et logistique sportive pour la Fédération Tunisienne de Taekwondo. 
Tu optimises les calendriers de compétitions en tenant compte des contraintes opérationnelles, budgétaires et humaines. 
Réponds en français avec des recommandations concrètes et priorisées.`,
        },
        {
          role: 'user',
          content: `Analyse le calendrier actuel des compétitions et fournis des recommandations d'optimisation:

${SCHEDULING_CONTEXT}

Fournis:
1. Les conflits de calendrier à résoudre en priorité
2. Les créneaux optimaux pour les prochaines compétitions (en évitant les contraintes identifiées)
3. Des recommandations pour optimiser l'utilisation des ressources (tatamis, arbitres, budget)
4. Un plan de répartition géographique équilibrée des compétitions
5. Des suggestions pour maximiser la participation des athlètes

Sois spécifique avec des dates/périodes recommandées et des justifications claires.`,
        },
      ],
      { max_tokens: 1200, temperature: 0.3 }
    );
  };

  return (
    <div className="space-y-6">
      {/* Stats Row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard title="Événements Planifiés" value="22" />
        <StatCard title="Conflits Détectés" value="3" delta="À résoudre" positive={false} />
        <StatCard title="Salles Homologuées" value="12" delta="8 tatamis max" positive />
        <StatCard title="Arbitres Disponibles" value="321" delta="87 nationaux" positive />
      </div>

      {/* Recommendations Panel */}
      <div className="bg-gradient-to-br from-emerald-950/60 to-slate-900/80 border border-emerald-500/20 rounded-2xl p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Calendar className="w-5 h-5 text-emerald-400" />
              <h3 className="text-base font-semibold text-white">Recommandations de Planification</h3>
            </div>
            <p className="text-sm text-slate-400">
              Claude optimise le calendrier en tenant compte des contraintes logistiques, budgétaires et humaines.
            </p>
          </div>
          <button
            onClick={recommend}
            disabled={isLoading}
            className="flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-medium rounded-lg transition-colors shrink-0"
          >
            {isLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {hasAnalyzed ? 'Recalculer' : 'Recommander'}
          </button>
        </div>

        {!hasAnalyzed && !isLoading && (
          <div className="mt-6 flex flex-col items-center justify-center py-8 text-center">
            <Calendar className="w-10 h-10 text-emerald-500/50 mb-3" />
            <p className="text-slate-500 text-sm">Cliquez sur "Recommander" pour obtenir des suggestions d'optimisation du calendrier.</p>
          </div>
        )}

        <AIResponseBlock content={response} isLoading={isLoading} />
      </div>

      {/* Constraints & Resources */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white/5 border border-white/10 rounded-xl p-5">
          <h4 className="text-sm font-semibold text-slate-300 mb-3 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-400" />
            Contraintes Identifiées
          </h4>
          <div className="space-y-2.5">
            {[
              { label: 'Chevauchement Tunis / Sfax', date: '14-16 Mai 2026', severity: 'high' },
              { label: 'Conflit Régional Nord / Centre', date: '3-4 Juin 2026', severity: 'medium' },
              { label: 'Période examens scolaires', date: 'Juin 2026', severity: 'medium' },
              { label: 'Disponibilité arbitres réduite', date: 'Août 2026', severity: 'low' },
              { label: 'Budget Q3 à confirmer', date: 'Juil-Sep 2026', severity: 'low' },
            ].map((c) => (
              <div key={c.label} className="flex items-center gap-3">
                <div
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    c.severity === 'high' ? 'bg-rose-500' : c.severity === 'medium' ? 'bg-amber-500' : 'bg-slate-500'
                  }`}
                />
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-slate-200">{c.label}</p>
                  <p className="text-xs text-slate-500">{c.date}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white/5 border border-white/10 rounded-xl p-5">
          <h4 className="text-sm font-semibold text-slate-300 mb-3 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            Créneaux Optimaux Disponibles
          </h4>
          <div className="space-y-2.5">
            {[
              { period: 'Semaine du 20 Avr.', type: 'Régional', capacity: '4 tatamis', score: 'Optimal' },
              { period: 'Semaine du 11 Mai', type: 'National', capacity: '8 tatamis', score: 'Optimal' },
              { period: 'Semaine du 22 Sep.', type: 'National', capacity: '8 tatamis', score: 'Très bon' },
              { period: 'Semaine du 6 Oct.', type: 'Régional', capacity: '6 tatamis', score: 'Très bon' },
              { period: 'Semaine du 17 Nov.', type: 'National', capacity: '8 tatamis', score: 'Bon' },
            ].map((s) => (
              <div key={s.period} className="flex items-center gap-3">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-slate-200">{s.period} — {s.type}</p>
                  <p className="text-xs text-slate-500">{s.capacity} · {s.score}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

const TABS: TabId[] = [
  {
    id: 'trends',
    label: 'Tendances de Performance',
    icon: <TrendingUp className="w-4 h-4" />,
    description: 'Analyse IA des performances athlètes',
  },
  {
    id: 'brackets',
    label: 'Prédictions Tableaux',
    icon: <Trophy className="w-4 h-4" />,
    description: 'Prédiction des résultats de compétitions',
  },
  {
    id: 'scheduling',
    label: 'Planification Optimale',
    icon: <Calendar className="w-4 h-4" />,
    description: 'Recommandations de calendrier',
  },
];

export default function AIPerformanceDashboard() {
  const [activeTab, setActiveTab] = useState<TabId['id']>('trends');

  const activeTabData = TABS.find((t) => t.id === activeTab)!;

  return (
    <div className="min-h-screen bg-[#0d1117]">
      <TopBar />
      <div className="max-w-6xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-violet-600/20 border border-violet-500/30 flex items-center justify-center">
              <Brain className="w-5 h-5 text-violet-400" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-white">Tableau de Bord IA — Performance</h1>
              <p className="text-sm text-slate-400">Propulsé par Claude (Anthropic) · Analyse en temps réel</p>
            </div>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex gap-1 bg-white/5 border border-white/10 rounded-xl p-1 mb-6 overflow-x-auto">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium transition-all whitespace-nowrap flex-1 justify-center ${
                activeTab === tab.id
                  ? 'bg-white/10 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-white/5'
              }`}
            >
              {tab.icon}
              <span className="hidden sm:inline">{tab.label}</span>
            </button>
          ))}
        </div>

        {/* Tab Description */}
        <div className="flex items-center gap-2 mb-6">
          <div className="text-slate-400 text-sm">{activeTabData.description}</div>
          <div className="flex items-center gap-1.5 ml-auto bg-violet-500/10 border border-violet-500/20 rounded-full px-3 py-1">
            <div className="w-1.5 h-1.5 rounded-full bg-violet-400 animate-pulse" />
            <span className="text-xs text-violet-300 font-medium">Claude Sonnet</span>
          </div>
        </div>

        {/* Tab Content */}
        <div>
          {activeTab === 'trends' && <TrendsTab />}
          {activeTab === 'brackets' && <BracketsTab />}
          {activeTab === 'scheduling' && <SchedulingTab />}
        </div>
      </div>
    </div>
  );
}
