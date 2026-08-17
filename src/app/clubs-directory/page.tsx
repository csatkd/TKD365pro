'use client';
import React, { useState, useMemo } from 'react';
import TopBar from '@/components/TopBar';
import { Search, MapPin, Users, Trophy, Star, Shield, ChevronRight, Target, Clock, Building2, X } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Club {
  id: string;
  name: string;
  acronym: string;
  city: string;
  region: string;
  ligue: string;
  president: string;
  coach: string;
  phone: string;
  email: string;
  founded: string;
  members_count: number;
  athletes_count: number;
  status: 'actif' | 'inactif';
  disciplines: string[];
  medals: { gold: number; silver: number; bronze: number };
  ranking_points: number;
  top_athlete: string;
  description: string;
}

interface ClubEvent {
  id: string;
  club_id: string;
  title: string;
  date: string;
  type: string;
  location: string;
}

interface ClubAthlete {
  id: string;
  club_id: string;
  name: string;
  category: string;
  rank: number;
  points: number;
  medals: { gold: number; silver: number; bronze: number };
}

// ─── Mock Data ────────────────────────────────────────────────────────────────

const CLUBS: Club[] = [
  {
    id: '1', name: 'Club Taekwondo Tunis', acronym: 'CTT', city: 'Tunis', region: 'Grand Tunis', ligue: 'Ligue de Tunis',
    president: 'Hedi Mansouri', coach: 'Karim Ben Salah', phone: '+216 71 234 567', email: 'ctt@tkd.tn',
    founded: '1985', members_count: 320, athletes_count: 180, status: 'actif',
    disciplines: ['Kyorugi', 'Poomsae'], medals: { gold: 12, silver: 8, bronze: 15 },
    ranking_points: 4820, top_athlete: 'Khalil Jendoubi',
    description: 'L\'un des clubs les plus titrés de Tunisie, formant des champions nationaux et internationaux depuis 1985.',
  },
  {
    id: '2', name: 'Club TKD Sfax', acronym: 'CTKS', city: 'Sfax', region: 'Sfax', ligue: 'Ligue de Sfax',
    president: 'Riadh Trabelsi', coach: 'Sonia Trabelsi', phone: '+216 74 234 567', email: 'ctks@tkd.tn',
    founded: '1990', members_count: 245, athletes_count: 140, status: 'actif',
    disciplines: ['Kyorugi'], medals: { gold: 8, silver: 11, bronze: 9 },
    ranking_points: 3650, top_athlete: 'Oussama Oueslati',
    description: 'Club de référence dans la région de Sfax, spécialisé dans la discipline Kyorugi.',
  },
  {
    id: '3', name: 'Club TKD Sousse', acronym: 'CTSO', city: 'Sousse', region: 'Sahel', ligue: 'Ligue du Sahel',
    president: 'Faouzi Chaabane', coach: 'Leila Chaabane', phone: '+216 73 234 567', email: 'ctso@tkd.tn',
    founded: '1992', members_count: 198, athletes_count: 115, status: 'actif',
    disciplines: ['Kyorugi', 'Poomsae'], medals: { gold: 7, silver: 6, bronze: 12 },
    ranking_points: 3120, top_athlete: 'Dorra Nasri',
    description: 'Club dynamique du Sahel, reconnu pour son programme de formation des jeunes athlètes.',
  },
  {
    id: '4', name: 'Club TKD Monastir', acronym: 'CTKM', city: 'Monastir', region: 'Sahel', ligue: 'Ligue du Sahel',
    president: 'Nabil Jebali', coach: 'Ahmed Jebali', phone: '+216 73 345 678', email: 'ctkm@tkd.tn',
    founded: '1995', members_count: 165, athletes_count: 95, status: 'actif',
    disciplines: ['Kyorugi'], medals: { gold: 5, silver: 7, bronze: 8 },
    ranking_points: 2780, top_athlete: 'Firas Katoussi',
    description: 'Club en pleine expansion, avec une équipe compétitive au niveau national.',
  },
  {
    id: '5', name: 'Club TKD Bizerte', acronym: 'CTKB', city: 'Bizerte', region: 'Nord', ligue: 'Ligue du Nord',
    president: 'Slim Salhi', coach: 'Ramzi Salhi', phone: '+216 72 234 567', email: 'ctkb@tkd.tn',
    founded: '1988', members_count: 142, athletes_count: 82, status: 'actif',
    disciplines: ['Kyorugi', 'Poomsae'], medals: { gold: 4, silver: 9, bronze: 6 },
    ranking_points: 2450, top_athlete: 'Ramzi Salhi',
    description: 'Club historique du nord de la Tunisie, avec une forte tradition dans les arts martiaux.',
  },
  {
    id: '6', name: 'Club TKD Nabeul', acronym: 'CTKN', city: 'Nabeul', region: 'Cap Bon', ligue: 'Ligue du Cap Bon',
    president: 'Mounir Belhaj', coach: 'Sarra Belhaj', phone: '+216 72 345 678', email: 'ctkn@tkd.tn',
    founded: '2001', members_count: 128, athletes_count: 74, status: 'actif',
    disciplines: ['Poomsae'], medals: { gold: 3, silver: 5, bronze: 10 },
    ranking_points: 2180, top_athlete: 'Sarra Belhaj',
    description: 'Club spécialisé en Poomsae, avec plusieurs champions nationaux dans cette discipline.',
  },
  {
    id: '7', name: 'Club TKD Kairouan', acronym: 'CTKK', city: 'Kairouan', region: 'Centre', ligue: 'Ligue du Centre',
    president: 'Abdelaziz Triki', coach: 'Yassine Triki', phone: '+216 77 234 567', email: 'ctkk@tkd.tn',
    founded: '1998', members_count: 110, athletes_count: 65, status: 'actif',
    disciplines: ['Kyorugi'], medals: { gold: 2, silver: 6, bronze: 7 },
    ranking_points: 1950, top_athlete: 'Yassine Triki',
    description: 'Club représentant la région du Centre, avec une présence croissante dans les compétitions nationales.',
  },
  {
    id: '8', name: 'Club TKD Gafsa', acronym: 'CTKG', city: 'Gafsa', region: 'Sud-Ouest', ligue: 'Ligue du Sud',
    president: 'Tarek Hamdi', coach: 'Imed Hamdi', phone: '+216 76 234 567', email: 'ctkg@tkd.tn',
    founded: '2005', members_count: 88, athletes_count: 52, status: 'inactif',
    disciplines: ['Kyorugi'], medals: { gold: 1, silver: 3, bronze: 5 },
    ranking_points: 1240, top_athlete: 'Imed Hamdi',
    description: 'Club du sud-ouest en développement, travaillant à promouvoir le Taekwondo dans la région.',
  },
];

const CLUB_EVENTS: ClubEvent[] = [
  { id: 'e1', club_id: '1', title: 'Tournoi Interne CTT', date: '20 Avril 2026', type: 'Tournoi', location: 'Salle CTT Tunis' },
  { id: 'e2', club_id: '1', title: 'Stage Technique Kyorugi', date: '5 Mai 2026', type: 'Stage', location: 'Salle CTT Tunis' },
  { id: 'e3', club_id: '2', title: 'Coupe Club Sfax', date: '18 Avril 2026', type: 'Coupe', location: 'Salle CTKS Sfax' },
  { id: 'e4', club_id: '3', title: 'Open Sousse Junior', date: '25 Avril 2026', type: 'Open', location: 'Salle CTSO Sousse' },
  { id: 'e5', club_id: '4', title: 'Tournoi Monastir', date: '10 Mai 2026', type: 'Tournoi', location: 'Salle CTKM Monastir' },
];

const CLUB_ATHLETES: ClubAthlete[] = [
  { id: 'a1', club_id: '1', name: 'Khalil Jendoubi', category: '-58kg Senior', rank: 1, points: 2840, medals: { gold: 5, silver: 2, bronze: 1 } },
  { id: 'a2', club_id: '1', name: 'Ines Boubakri', category: '-67kg Senior', rank: 4, points: 2280, medals: { gold: 3, silver: 2, bronze: 3 } },
  { id: 'a3', club_id: '2', name: 'Oussama Oueslati', category: '-80kg Senior', rank: 3, points: 2410, medals: { gold: 3, silver: 4, bronze: 1 } },
  { id: 'a4', club_id: '3', name: 'Dorra Nasri', category: '-57kg Senior', rank: 2, points: 2650, medals: { gold: 4, silver: 3, bronze: 2 } },
  { id: 'a5', club_id: '4', name: 'Firas Katoussi', category: '-68kg Senior', rank: 5, points: 2100, medals: { gold: 2, silver: 3, bronze: 4 } },
  { id: 'a6', club_id: '5', name: 'Ramzi Salhi', category: '-87kg Senior', rank: 6, points: 1980, medals: { gold: 2, silver: 4, bronze: 2 } },
];

// ─── Helper Components ────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: Club['status'] }) {
  return status === 'actif' ? (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-green-50 text-green-700 border border-green-200">
      <span className="w-1.5 h-1.5 rounded-full bg-green-500" /> Actif
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-gray-50 text-gray-500 border border-gray-200">
      <span className="w-1.5 h-1.5 rounded-full bg-gray-400" /> Inactif
    </span>
  );
}

// ─── Club Detail Modal ────────────────────────────────────────────────────────

function ClubDetailModal({ club, onClose }: { club: Club; onClose: () => void }) {
  const clubEvents = CLUB_EVENTS.filter((e) => e.club_id === club.id);
  const clubAthletes = CLUB_ATHLETES.filter((a) => a.club_id === club.id);
  const [tab, setTab] = useState<'info' | 'athletes' | 'events'>('info');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="bg-gradient-to-r from-primary-900 to-primary-700 text-white p-5 flex-shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center">
                <p className="text-sm font-black text-white">{club.acronym}</p>
              </div>
              <div>
                <h2 className="text-lg font-bold text-white">{club.name}</h2>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="text-white/70 text-xs flex items-center gap-1"><MapPin size={10} /> {club.city}, {club.region}</span>
                  <StatusBadge status={club.status} />
                </div>
              </div>
            </div>
            <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/10 text-white/70 hover:text-white transition-all">
              <X size={18} />
            </button>
          </div>
          {/* Stats */}
          <div className="grid grid-cols-3 gap-3 mt-4">
            {[
              { label: 'Membres', value: club.members_count },
              { label: 'Athlètes', value: club.athletes_count },
              { label: 'Points', value: club.ranking_points.toLocaleString() },
            ].map((s) => (
              <div key={s.label} className="bg-white/10 rounded-xl p-2.5 text-center">
                <p className="text-lg font-black text-white">{s.value}</p>
                <p className="text-[10px] text-white/70">{s.label}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-gray-200 flex-shrink-0">
          {[
            { value: 'info', label: 'Informations' },
            { value: 'athletes', label: `Athlètes (${clubAthletes.length})` },
            { value: 'events', label: `Événements (${clubEvents.length})` },
          ].map((t) => (
            <button
              key={t.value}
              onClick={() => setTab(t.value as any)}
              className={`flex-1 px-4 py-3 text-sm font-medium border-b-2 transition-all ${tab === t.value ? 'border-primary-600 text-primary-700' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5">
          {tab === 'info' && (
            <div className="space-y-4">
              <p className="text-sm text-gray-600 leading-relaxed">{club.description}</p>
              <div className="grid grid-cols-2 gap-3">
                {[
                  { label: 'Président', value: club.president },
                  { label: 'Entraîneur Principal', value: club.coach },
                  { label: 'Fondé en', value: club.founded },
                  { label: 'Ligue', value: club.ligue },
                  { label: 'Téléphone', value: club.phone },
                  { label: 'Email', value: club.email },
                ].map((item) => (
                  <div key={item.label} className="p-3 bg-gray-50 rounded-xl">
                    <p className="text-[10px] text-gray-400 uppercase tracking-wider">{item.label}</p>
                    <p className="text-sm font-semibold text-gray-800 mt-0.5">{item.value}</p>
                  </div>
                ))}
              </div>
              <div>
                <p className="text-xs font-semibold text-gray-600 mb-2">Disciplines</p>
                <div className="flex gap-2">
                  {club.disciplines.map((d) => (
                    <span key={d} className="px-2.5 py-1 rounded-full text-xs font-medium bg-primary-50 text-primary-700 border border-primary-200">{d}</span>
                  ))}
                </div>
              </div>
              <div>
                <p className="text-xs font-semibold text-gray-600 mb-2">Palmarès</p>
                <div className="flex gap-3">
                  <span className="flex items-center gap-1.5 text-sm font-bold text-yellow-600">🥇 {club.medals.gold}</span>
                  <span className="flex items-center gap-1.5 text-sm font-bold text-gray-500">🥈 {club.medals.silver}</span>
                  <span className="flex items-center gap-1.5 text-sm font-bold text-orange-600">🥉 {club.medals.bronze}</span>
                </div>
              </div>
            </div>
          )}

          {tab === 'athletes' && (
            <div className="space-y-2">
              {clubAthletes.length === 0 ? (
                <p className="text-sm text-gray-500 text-center py-8">Aucun athlète enregistré</p>
              ) : clubAthletes.map((a) => (
                <div key={a.id} className="flex items-center gap-3 p-3 rounded-xl border border-gray-100 hover:border-primary-200 hover:bg-primary-50/30 transition-all">
                  <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-black flex-shrink-0 ${a.rank === 1 ? 'bg-yellow-400 text-white' : a.rank <= 3 ? 'bg-orange-400 text-white' : 'bg-gray-100 text-gray-600'}`}>
                    {a.rank}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-gray-900">{a.name}</p>
                    <p className="text-xs text-gray-500">{a.category}</p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className="text-sm font-bold text-primary-700">{a.points.toLocaleString()} pts</p>
                    <p className="text-xs text-gray-400">🥇{a.medals.gold} 🥈{a.medals.silver} 🥉{a.medals.bronze}</p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'events' && (
            <div className="space-y-2">
              {clubEvents.length === 0 ? (
                <p className="text-sm text-gray-500 text-center py-8">Aucun événement programmé</p>
              ) : clubEvents.map((e) => (
                <div key={e.id} className="p-3 rounded-xl border border-gray-100 hover:border-blue-200 hover:bg-blue-50/30 transition-all">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-semibold text-gray-900">{e.title}</p>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 font-medium flex-shrink-0">{e.type}</span>
                  </div>
                  <div className="flex items-center gap-3 mt-1.5 text-xs text-gray-500">
                    <span className="flex items-center gap-1"><Clock size={10} /> {e.date}</span>
                    <span className="flex items-center gap-1"><MapPin size={10} /> {e.location}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function ClubsDirectoryPage() {
  const [search, setSearch] = useState('');
  const [filterRegion, setFilterRegion] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterDiscipline, setFilterDiscipline] = useState('all');
  const [sortBy, setSortBy] = useState<'name' | 'points' | 'members'>('points');
  const [selectedClub, setSelectedClub] = useState<Club | null>(null);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  const regions = ['all', ...Array.from(new Set(CLUBS.map((c) => c.region)))];
  const disciplines = ['all', 'Kyorugi', 'Poomsae'];

  const filtered = useMemo(() => {
    return CLUBS
      .filter((c) => {
        const matchSearch = !search || c.name.toLowerCase().includes(search.toLowerCase()) || c.city.toLowerCase().includes(search.toLowerCase()) || c.acronym.toLowerCase().includes(search.toLowerCase());
        const matchRegion = filterRegion === 'all' || c.region === filterRegion;
        const matchStatus = filterStatus === 'all' || c.status === filterStatus;
        const matchDiscipline = filterDiscipline === 'all' || c.disciplines.includes(filterDiscipline);
        return matchSearch && matchRegion && matchStatus && matchDiscipline;
      })
      .sort((a, b) => {
        if (sortBy === 'points') return b.ranking_points - a.ranking_points;
        if (sortBy === 'members') return b.members_count - a.members_count;
        return a.name.localeCompare(b.name);
      });
  }, [search, filterRegion, filterStatus, filterDiscipline, sortBy]);

  // Summary stats
  const totalMembers = CLUBS.reduce((s, c) => s + c.members_count, 0);
  const totalAthletes = CLUBS.reduce((s, c) => s + c.athletes_count, 0);
  const activeClubs = CLUBS.filter((c) => c.status === 'actif').length;
  const totalGold = CLUBS.reduce((s, c) => s + c.medals.gold, 0);

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />

      {/* Hero */}
      <div className="bg-gradient-to-br from-navy-900 via-primary-900 to-primary-800 text-white">
        <div className="max-w-7xl mx-auto px-4 py-10">
          <div className="flex items-center gap-3 mb-2">
            <Building2 size={20} className="text-white/60" />
            <span className="text-white/60 text-sm">Fédération Tunisienne de Taekwondo</span>
          </div>
          <h1 className="text-2xl md:text-3xl font-black text-white mb-2">Annuaire des Clubs</h1>
          <p className="text-white/70 text-sm max-w-xl">Découvrez tous les clubs affiliés à la Fédération Tunisienne de Taekwondo, leurs athlètes, événements et palmarès.</p>

          {/* Stats */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-6">
            {[
              { label: 'Clubs Actifs', value: activeClubs, icon: <Shield size={16} /> },
              { label: 'Total Membres', value: totalMembers.toLocaleString(), icon: <Users size={16} /> },
              { label: 'Athlètes', value: totalAthletes.toLocaleString(), icon: <Target size={16} /> },
              { label: 'Médailles d\'Or', value: totalGold, icon: <Trophy size={16} /> },
            ].map((s) => (
              <div key={s.label} className="bg-white/10 backdrop-blur-sm rounded-xl border border-white/20 p-3 flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center text-white/80 flex-shrink-0">
                  {s.icon}
                </div>
                <div>
                  <p className="text-lg font-black text-white leading-none">{s.value}</p>
                  <p className="text-[11px] text-white/60 mt-0.5">{s.label}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 py-6">
        {/* Filters */}
        <div className="bg-white rounded-2xl border border-gray-200 p-4 mb-6 shadow-sm">
          <div className="flex flex-col md:flex-row gap-3">
            {/* Search */}
            <div className="relative flex-1">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                placeholder="Rechercher un club, ville..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-gray-200 text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
              />
            </div>

            {/* Filters */}
            <div className="flex flex-wrap gap-2">
              <select value={filterRegion} onChange={(e) => setFilterRegion(e.target.value)} className="px-3 py-2 rounded-lg border border-gray-200 text-sm bg-white focus:ring-2 focus:ring-primary-500">
                {regions.map((r) => <option key={r} value={r}>{r === 'all' ? 'Toutes régions' : r}</option>)}
              </select>
              <select value={filterDiscipline} onChange={(e) => setFilterDiscipline(e.target.value)} className="px-3 py-2 rounded-lg border border-gray-200 text-sm bg-white focus:ring-2 focus:ring-primary-500">
                {disciplines.map((d) => <option key={d} value={d}>{d === 'all' ? 'Toutes disciplines' : d}</option>)}
              </select>
              <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className="px-3 py-2 rounded-lg border border-gray-200 text-sm bg-white focus:ring-2 focus:ring-primary-500">
                <option value="all">Tous statuts</option>
                <option value="actif">Actif</option>
                <option value="inactif">Inactif</option>
              </select>
              <select value={sortBy} onChange={(e) => setSortBy(e.target.value as any)} className="px-3 py-2 rounded-lg border border-gray-200 text-sm bg-white focus:ring-2 focus:ring-primary-500">
                <option value="points">Trier: Points</option>
                <option value="members">Trier: Membres</option>
                <option value="name">Trier: Nom</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between mt-3 pt-3 border-t border-gray-100">
            <p className="text-xs text-gray-500">{filtered.length} club{filtered.length !== 1 ? 's' : ''} trouvé{filtered.length !== 1 ? 's' : ''}</p>
            <div className="flex gap-1">
              {[
                { value: 'grid', icon: '⊞' },
                { value: 'list', icon: '☰' },
              ].map((v) => (
                <button
                  key={v.value}
                  onClick={() => setViewMode(v.value as any)}
                  className={`px-2.5 py-1 rounded-lg text-sm transition-all ${viewMode === v.value ? 'bg-primary-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
                >
                  {v.icon}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Clubs Grid */}
        {viewMode === 'grid' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filtered.map((club, idx) => (
              <div
                key={club.id}
                className={`bg-white rounded-2xl border shadow-sm overflow-hidden hover:shadow-md transition-all cursor-pointer group ${club.status === 'actif' ? 'border-gray-200' : 'border-gray-100 opacity-75'}`}
                onClick={() => setSelectedClub(club)}
              >
                {/* Rank bar */}
                <div className="h-1 w-full bg-gradient-to-r from-primary-600 to-blue-500" style={{ opacity: Math.max(0.2, 1 - idx * 0.1) }} />

                <div className="p-4">
                  {/* Header */}
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2">
                      <div className="w-10 h-10 rounded-xl bg-primary-50 border border-primary-100 flex items-center justify-center flex-shrink-0">
                        <p className="text-xs font-black text-primary-700">{club.acronym}</p>
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-semibold text-gray-900 text-sm leading-tight truncate">{club.name}</h3>
                        <p className="text-[10px] text-gray-500 flex items-center gap-0.5 mt-0.5">
                          <MapPin size={9} /> {club.city}
                        </p>
                      </div>
                    </div>
                    <StatusBadge status={club.status} />
                  </div>

                  {/* Stats */}
                  <div className="grid grid-cols-3 gap-1.5 mb-3">
                    {[
                      { label: 'Membres', value: club.members_count },
                      { label: 'Athlètes', value: club.athletes_count },
                      { label: 'Points', value: club.ranking_points.toLocaleString() },
                    ].map((s) => (
                      <div key={s.label} className="text-center p-1.5 bg-gray-50 rounded-lg">
                        <p className="text-xs font-bold text-gray-800">{s.value}</p>
                        <p className="text-[9px] text-gray-400">{s.label}</p>
                      </div>
                    ))}
                  </div>

                  {/* Medals */}
                  <div className="flex items-center gap-2 mb-3 text-xs">
                    <span className="text-yellow-600 font-bold">🥇 {club.medals.gold}</span>
                    <span className="text-gray-500 font-bold">🥈 {club.medals.silver}</span>
                    <span className="text-orange-600 font-bold">🥉 {club.medals.bronze}</span>
                  </div>

                  {/* Disciplines */}
                  <div className="flex gap-1 mb-3">
                    {club.disciplines.map((d) => (
                      <span key={d} className="text-[10px] px-1.5 py-0.5 rounded-full bg-primary-50 text-primary-700 border border-primary-100 font-medium">{d}</span>
                    ))}
                  </div>

                  {/* Top Athlete */}
                  <div className="flex items-center gap-1.5 text-[10px] text-gray-500 border-t border-gray-100 pt-2.5">
                    <Star size={10} className="text-yellow-500" />
                    <span className="font-medium text-gray-700">{club.top_athlete}</span>
                    <span className="text-gray-400">— Meilleur athlète</span>
                  </div>
                </div>

                <div className="px-4 pb-3">
                  <button className="w-full flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold bg-primary-50 text-primary-700 border border-primary-200 group-hover:bg-primary-100 transition-all">
                    Voir le profil <ChevronRight size={12} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-200">
                    <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Club</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Région</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Ligue</th>
                    <th className="text-center px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Membres</th>
                    <th className="text-center px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Points</th>
                    <th className="text-center px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Médailles</th>
                    <th className="text-center px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Statut</th>
                    <th className="px-4 py-3"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filtered.map((club) => (
                    <tr key={club.id} className="hover:bg-gray-50 transition-colors cursor-pointer" onClick={() => setSelectedClub(club)}>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <div className="w-8 h-8 rounded-lg bg-primary-50 border border-primary-100 flex items-center justify-center flex-shrink-0">
                            <p className="text-[10px] font-black text-primary-700">{club.acronym}</p>
                          </div>
                          <div>
                            <p className="text-sm font-semibold text-gray-900">{club.name}</p>
                            <p className="text-xs text-gray-500">{club.city}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-600">{club.region}</td>
                      <td className="px-4 py-3 text-sm text-gray-600">{club.ligue}</td>
                      <td className="px-4 py-3 text-center text-sm font-semibold text-gray-800">{club.members_count}</td>
                      <td className="px-4 py-3 text-center text-sm font-bold text-primary-700">{club.ranking_points.toLocaleString()}</td>
                      <td className="px-4 py-3 text-center text-xs">
                        <span className="text-yellow-600 font-bold">🥇{club.medals.gold}</span>{' '}
                        <span className="text-gray-500 font-bold">🥈{club.medals.silver}</span>{' '}
                        <span className="text-orange-600 font-bold">🥉{club.medals.bronze}</span>
                      </td>
                      <td className="px-4 py-3 text-center"><StatusBadge status={club.status} /></td>
                      <td className="px-4 py-3 text-right">
                        <button className="text-xs text-primary-600 font-medium hover:underline flex items-center gap-1 ml-auto">
                          Voir <ChevronRight size={12} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {filtered.length === 0 && (
          <div className="flex flex-col items-center justify-center h-48 bg-white rounded-2xl border border-dashed border-gray-300">
            <Building2 size={32} className="text-gray-300 mb-2" />
            <p className="text-gray-500 text-sm">Aucun club trouvé</p>
            <button onClick={() => { setSearch(''); setFilterRegion('all'); setFilterStatus('all'); setFilterDiscipline('all'); }} className="mt-2 text-primary-600 text-xs font-medium hover:underline">
              Réinitialiser les filtres
            </button>
          </div>
        )}
      </div>

      {/* Club Detail Modal */}
      {selectedClub && <ClubDetailModal club={selectedClub} onClose={() => setSelectedClub(null)} />}
    </div>
  );
}
