'use client';
import React, { useState, useEffect, useCallback } from 'react';
import { Tv, Trophy, Crown, RefreshCw, ChevronLeft, ChevronRight } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

interface LeaderboardEntry {
  id: string;
  entity_type: string;
  entity_name: string;
  gold_medals: number;
  silver_medals: number;
  bronze_medals: number;
  total_points: number;
  rank_position: number;
  category_name: string;
}

interface Competition {
  id: string;
  name: string;
  date_start: string;
  location: string;
}

const PODIUM_COLORS = [
  { bg: 'bg-yellow-400', text: 'text-yellow-900', border: 'border-yellow-300', glow: 'shadow-yellow-400/50', medal: '🥇', label: '1er' },
  { bg: 'bg-slate-300', text: 'text-slate-800', border: 'border-slate-200', glow: 'shadow-slate-300/50', medal: '🥈', label: '2e' },
  { bg: 'bg-orange-400', text: 'text-orange-900', border: 'border-orange-300', glow: 'shadow-orange-400/50', medal: '🥉', label: '3e' },
];

export default function TVCeremonyPage() {
  const supabase = createClient();
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<string>('');
  const [leaderboards, setLeaderboards] = useState<LeaderboardEntry[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [entityType, setEntityType] = useState<string>('athlete');
  const [loading, setLoading] = useState(false);
  const [slide, setSlide] = useState(0);
  const [autoPlay, setAutoPlay] = useState(false);

  const fetchData = useCallback(async () => {
    if (!selectedComp) return;
    setLoading(true);
    const { data } = await supabase.from('event_leaderboards').select('*')
      .eq('competition_id', selectedComp).eq('is_published', true).order('rank_position');
    if (data) {
      setLeaderboards(data as LeaderboardEntry[]);
      const cats = [...new Set((data as LeaderboardEntry[]).map(l => l.category_name).filter(Boolean))];
      setCategories(cats);
      if (cats.length > 0 && !selectedCategory) setSelectedCategory(cats[0]);
    }
    setLoading(false);
  }, [selectedComp]);

  useEffect(() => {
    const fetchComps = async () => {
      const { data } = await supabase.from('competitions').select('id, name, date_start, location').order('date_start', { ascending: false });
      if (data) setCompetitions(data as Competition[]);
    };
    fetchComps();
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  useEffect(() => {
    if (!autoPlay) return;
    const interval = setInterval(() => {
      setSlide(prev => (prev + 1) % Math.max(categories.length, 1));
    }, 8000);
    return () => clearInterval(interval);
  }, [autoPlay, categories.length]);

  useEffect(() => {
    if (categories[slide]) setSelectedCategory(categories[slide]);
  }, [slide, categories]);

  const podiumEntries = leaderboards
    .filter(l => l.entity_type === entityType && (!selectedCategory || l.category_name === selectedCategory))
    .sort((a, b) => a.rank_position - b.rank_position)
    .slice(0, 3);

  const selectedCompData = competitions.find(c => c.id === selectedComp);

  return (
    <div className="min-h-screen bg-gradient-to-br from-navy-950 via-navy-900 to-navy-800 text-white overflow-hidden">
      {/* Control bar */}
      <div className="bg-black/40 border-b border-white/10 px-6 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Tv size={18} className="text-yellow-400" />
          <span className="text-white font-700">Mode TV — Cérémonie de Remise des Prix</span>
        </div>
        <div className="flex items-center gap-3">
          <select value={selectedComp} onChange={e => setSelectedComp(e.target.value)}
            className="px-3 py-1.5 rounded-lg bg-white/10 border border-white/20 text-white text-sm focus:outline-none">
            <option value="">Sélectionner une compétition...</option>
            {competitions.map(c => <option key={c.id} value={c.id} className="text-navy-800 bg-white">{c.name}</option>)}
          </select>
          <select value={entityType} onChange={e => setEntityType(e.target.value)}
            className="px-3 py-1.5 rounded-lg bg-white/10 border border-white/20 text-white text-sm focus:outline-none">
            <option value="athlete">Athlètes</option>
            <option value="club">Clubs</option>
            <option value="team">Équipes</option>
          </select>
          <button onClick={() => setAutoPlay(p => !p)}
            className={`px-3 py-1.5 rounded-lg text-xs font-600 transition-all ${autoPlay ? 'bg-green-500 text-white' : 'bg-white/10 text-white/60 hover:bg-white/20'}`}>
            {autoPlay ? '⏸ Pause' : '▶ Auto'}
          </button>
          <button onClick={fetchData} className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* Main ceremony display */}
      <div className="flex flex-col items-center justify-center min-h-[calc(100vh-60px)] px-8 py-12">
        {!selectedComp ? (
          <div className="text-center">
            <Tv size={64} className="text-white/20 mx-auto mb-6" />
            <p className="text-white/40 text-2xl font-300">Sélectionnez une compétition pour commencer</p>
          </div>
        ) : (
          <>
            {/* Competition title */}
            <div className="text-center mb-8">
              <div className="flex items-center justify-center gap-3 mb-3">
                <div className="h-px w-24 bg-gradient-to-r from-transparent to-yellow-400/50" />
                <Crown size={24} className="text-yellow-400" />
                <div className="h-px w-24 bg-gradient-to-l from-transparent to-yellow-400/50" />
              </div>
              <h1 className="text-4xl lg:text-5xl font-900 text-white mb-2">{selectedCompData?.name}</h1>
              {selectedCompData?.location && <p className="text-white/50 text-lg">{selectedCompData.location}</p>}
            </div>

            {/* Category navigation */}
            {categories.length > 0 && (
              <div className="flex items-center gap-4 mb-8">
                <button onClick={() => setSlide(s => Math.max(0, s - 1))} className="p-2 rounded-full bg-white/10 hover:bg-white/20">
                  <ChevronLeft size={20} />
                </button>
                <div className="flex gap-2 flex-wrap justify-center max-w-2xl">
                  {categories.map((cat, idx) => (
                    <button key={cat} onClick={() => { setSelectedCategory(cat); setSlide(idx); }}
                      className={`px-3 py-1.5 rounded-xl text-sm font-600 transition-all ${selectedCategory === cat ? 'bg-yellow-400 text-navy-900' : 'bg-white/10 text-white/60 hover:bg-white/20'}`}>
                      {cat}
                    </button>
                  ))}
                </div>
                <button onClick={() => setSlide(s => Math.min(categories.length - 1, s + 1))} className="p-2 rounded-full bg-white/10 hover:bg-white/20">
                  <ChevronRight size={20} />
                </button>
              </div>
            )}

            {/* Category title */}
            {selectedCategory && (
              <div className="text-center mb-10">
                <h2 className="text-2xl lg:text-3xl font-700 text-yellow-300">{selectedCategory}</h2>
                <p className="text-white/40 text-sm mt-1 capitalize">{entityType === 'athlete' ? 'Classement Athlètes' : entityType === 'club' ? 'Classement Clubs' : 'Classement Équipes'}</p>
              </div>
            )}

            {/* Podium */}
            {podiumEntries.length === 0 ? (
              <div className="text-center">
                <Trophy size={48} className="text-white/20 mx-auto mb-4" />
                <p className="text-white/40 text-xl">Aucun classement publié pour cette catégorie</p>
              </div>
            ) : (
              <div className="flex items-end justify-center gap-6 mb-12">
                {/* 2nd place */}
                {podiumEntries[1] && (
                  <div className="flex flex-col items-center">
                    <div className="text-4xl mb-3">🥈</div>
                    <div className="bg-white/10 backdrop-blur-sm border border-white/20 rounded-2xl px-8 py-6 text-center mb-2 min-w-[180px]">
                      <div className="text-white font-700 text-xl mb-1">{podiumEntries[1].entity_name}</div>
                      <div className="text-white/50 text-sm">{podiumEntries[1].gold_medals}🥇 {podiumEntries[1].silver_medals}🥈 {podiumEntries[1].bronze_medals}🥉</div>
                    </div>
                    <div className="bg-slate-400 rounded-t-xl w-full h-24 flex items-center justify-center">
                      <span className="text-slate-800 text-4xl font-900">2</span>
                    </div>
                  </div>
                )}

                {/* 1st place */}
                {podiumEntries[0] && (
                  <div className="flex flex-col items-center">
                    <div className="text-5xl mb-3 animate-bounce">🥇</div>
                    <div className="bg-yellow-400/20 backdrop-blur-sm border border-yellow-400/40 rounded-2xl px-10 py-8 text-center mb-2 min-w-[220px] shadow-2xl shadow-yellow-400/20">
                      <Crown size={24} className="text-yellow-400 mx-auto mb-2" />
                      <div className="text-white font-800 text-2xl mb-1">{podiumEntries[0].entity_name}</div>
                      <div className="text-yellow-300/70 text-sm">{podiumEntries[0].gold_medals}🥇 {podiumEntries[0].silver_medals}🥈 {podiumEntries[0].bronze_medals}🥉</div>
                      <div className="text-yellow-400 font-700 text-lg mt-2">{podiumEntries[0].total_points} pts</div>
                    </div>
                    <div className="bg-yellow-400 rounded-t-xl w-full h-36 flex items-center justify-center">
                      <span className="text-yellow-900 text-5xl font-900">1</span>
                    </div>
                  </div>
                )}

                {/* 3rd place */}
                {podiumEntries[2] && (
                  <div className="flex flex-col items-center">
                    <div className="text-4xl mb-3">🥉</div>
                    <div className="bg-white/10 backdrop-blur-sm border border-white/20 rounded-2xl px-8 py-6 text-center mb-2 min-w-[180px]">
                      <div className="text-white font-700 text-xl mb-1">{podiumEntries[2].entity_name}</div>
                      <div className="text-white/50 text-sm">{podiumEntries[2].gold_medals}🥇 {podiumEntries[2].silver_medals}🥈 {podiumEntries[2].bronze_medals}🥉</div>
                    </div>
                    <div className="bg-orange-400 rounded-t-xl w-full h-16 flex items-center justify-center">
                      <span className="text-orange-900 text-3xl font-900">3</span>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Full rankings below podium */}
            {leaderboards.filter(l => l.entity_type === entityType && (!selectedCategory || l.category_name === selectedCategory)).length > 3 && (
              <div className="w-full max-w-2xl">
                <div className="bg-white/5 backdrop-blur-sm rounded-2xl border border-white/10 overflow-hidden">
                  <div className="divide-y divide-white/10">
                    {leaderboards.filter(l => l.entity_type === entityType && (!selectedCategory || l.category_name === selectedCategory)).slice(3, 8).map(entry => (
                      <div key={entry.id} className="px-6 py-3 flex items-center gap-4">
                        <span className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-white/60 font-700 text-sm">{entry.rank_position}</span>
                        <span className="flex-1 text-white/80 font-600">{entry.entity_name}</span>
                        <span className="text-white/40 text-sm">{entry.gold_medals}🥇 {entry.silver_medals}🥈 {entry.bronze_medals}🥉</span>
                        <span className="text-white/60 font-700">{entry.total_points} pts</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
