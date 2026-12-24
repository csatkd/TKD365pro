'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { uppercasePersonName } from '@/lib/normalizePersonName';
import { Database, Search, X, Save, RefreshCw, Pencil, Hash, Users, CheckCircle2, AlertCircle, Clock, LayoutGrid, List, SlidersHorizontal, ChevronLeft, ChevronRight } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import AdvancedSearchModal, { AdvancedSearchFilters } from '@/components/AdvancedSearchModal';
import { issueNextOfficialLicenseNumber } from '@/lib/officialLicense';

type AthleteStatus = 'actif' | 'inactif' | 'suspendu';
type Gender = 'H' | 'F';

interface Athlete {
  id: string;
  name: string;
  license_no: string;
  club: string;
  ligue: string;
  belt: string;
  status: AthleteStatus;
  age: number;
  gender: Gender;
  weight: string;
  category: string;
  coach: string;
  phone: string;
  join_date: string;
  medical_cert_valid?: boolean;
  passport_no?: string;
  id_photo_url?: string;
}

const statusConfig: Record<AthleteStatus, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  actif:    { label: 'Actif',    color: 'text-green-700', bg: 'bg-green-50 border border-green-200', icon: CheckCircle2 },
  inactif:  { label: 'Inactif',  color: 'text-navy-500',  bg: 'bg-navy-50 border border-navy-200',   icon: Clock },
  suspendu: { label: 'Suspendu', color: 'text-red-700',   bg: 'bg-red-50 border border-red-200',     icon: AlertCircle },
};

const BELT_OPTIONS = ['Blanche','Jaune','Orange','Verte','Bleue','Rouge','1er Dan','2e Dan','3e Dan','4e Dan','5e Dan','6e Dan'];

const DB_PAGE_SIZE = 25;

function computeCategory(age: number, gender: Gender, weight: string, belt: string): string {
  const w = parseFloat(weight);
  const gLabel = gender === 'H' ? 'H' : 'F';
  if (belt && (belt.includes('Dan') || belt === 'rouge')) {
    if (age < 12) return `Poomsae Poussin ${gLabel}`;
    if (age < 15) return `Poomsae Minime ${gLabel}`;
    if (age < 18) return `Poomsae Cadet ${gLabel}`;
    if (age < 22) return `Poomsae Junior ${gLabel}`;
    return `Poomsae Senior ${gLabel}`;
  }
  let ageGroup = 'Senior';
  if (age < 12) ageGroup = 'Poussin';
  else if (age < 15) ageGroup = 'Minime';
  else if (age < 18) ageGroup = 'Cadet';
  else if (age < 22) ageGroup = 'Junior';
  if (!w || isNaN(w)) return `${ageGroup} ${gLabel}`;
  const weightCats = gender === 'H'
    ? [{ max: 45, label: '-45kg' }, { max: 48, label: '-48kg' }, { max: 54, label: '-54kg' }, { max: 58, label: '-58kg' }, { max: 63, label: '-63kg' }, { max: 68, label: '-68kg' }, { max: 74, label: '-74kg' }, { max: 80, label: '-80kg' }, { max: 87, label: '-87kg' }, { max: 999, label: '+87kg' }]
    : [{ max: 42, label: '-42kg' }, { max: 46, label: '-46kg' }, { max: 49, label: '-49kg' }, { max: 53, label: '-53kg' }, { max: 57, label: '-57kg' }, { max: 62, label: '-62kg' }, { max: 67, label: '-67kg' }, { max: 73, label: '-73kg' }, { max: 999, label: '+73kg' }];
  const cat = weightCats.find(c => w <= c.max);
  return `${ageGroup} ${gLabel} ${cat?.label || ''}`;
}

export default function AthleteDatabasePage() {
  const supabase = createClient();
  const { role, isSuperAdmin } = useAuth();
  const canCreateOfficialAthlete = isSuperAdmin || role === 'federation';
  const { toasts, addToast, removeToast } = useToast();

  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [genderFilter, setGenderFilter] = useState<string>('all');
  const [beltFilter, setBeltFilter] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('list');
  const [showModal, setShowModal] = useState(false);
  const [editingAthlete, setEditingAthlete] = useState<Partial<Athlete> | null>(null);
  const [showAdvancedSearch, setShowAdvancedSearch] = useState(false);
  const [advancedFilters, setAdvancedFilters] = useState<AdvancedSearchFilters | null>(null);
  const [page, setPage] = useState(1);

  const fetchData = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.from('athletes').select('*').order('name');
    if (error) addToast({ type: 'error', message: error.message });
    else setAthletes((data as Athlete[]) || []);
    setLoading(false);
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const saveAthlete = async () => {
    if (!editingAthlete) return;
    setSaving(true);
    const isNewAthlete = !editingAthlete.id;
    let licenseNumber = editingAthlete.license_no || '';
    if (isNewAthlete) {
      if (!canCreateOfficialAthlete) {
        setSaving(false);
        addToast({ type: 'error', message: 'La création de nouveaux profils est réservée à la Fédération.' });
        return;
      }
      try {
        licenseNumber = await issueNextOfficialLicenseNumber();
      } catch (error) {
        setSaving(false);
        addToast({
          type: 'error',
          message: error instanceof Error ? error.message : 'Attribution automatique de la licence impossible.',
        });
        return;
      }
    }
    const autoCategory = computeCategory(editingAthlete.age || 0, editingAthlete.gender || 'H', editingAthlete.weight || '', editingAthlete.belt || '');
    const payload = {
      name: uppercasePersonName(editingAthlete.name || ''),
      license_no: licenseNumber,
      club: editingAthlete.club || '',
      ligue: editingAthlete.ligue || '',
      belt: editingAthlete.belt || 'blanche',
      status: editingAthlete.status || 'actif',
      age: editingAthlete.age || 0,
      gender: editingAthlete.gender || 'H',
      weight: editingAthlete.weight || '',
      category: autoCategory,
      coach: uppercasePersonName(editingAthlete.coach || ''),
      phone: editingAthlete.phone || '',
      join_date: editingAthlete.join_date || new Date().toISOString().split('T')[0],
    };
    let saveError: unknown = null;
    if (editingAthlete.id) {
      ({ error: saveError } = await supabase.from('athletes').update(payload).eq('id', editingAthlete.id));
    } else {
      ({ error: saveError } = await supabase.from('athletes').insert({
        ...payload,
        license_status: 'active',
      }));
    }
    setSaving(false);
    if (saveError) addToast({ type: 'error', message: (saveError as any).message });
    else {
      addToast({
        type: 'success',
        message: isNewAthlete
          ? `Athlète enregistré. Licence ${licenseNumber} attribuée automatiquement.`
          : 'Profil athlète mis à jour.',
      });
      setShowModal(false);
      setEditingAthlete(null);
      fetchData();
    }
  };

  const filtered = athletes.filter(a => {
    if (advancedFilters) {
      const matchName = !advancedFilters.name || a.name?.toLowerCase().includes(advancedFilters.name.toLowerCase());
      const matchTkd = !advancedFilters.tkdCode || a.license_no?.toLowerCase().includes(advancedFilters.tkdCode.toLowerCase());
      const matchBelt = !advancedFilters.belt || a.belt === advancedFilters.belt;
      const matchClub = !advancedFilters.club || a.club?.toLowerCase().includes(advancedFilters.club.toLowerCase());
      const matchStatus = !advancedFilters.status || a.status === advancedFilters.status;
      const matchGender = !advancedFilters.gender || a.gender === advancedFilters.gender;
      const matchLigue = !advancedFilters.ligue || a.ligue?.toLowerCase().includes(advancedFilters.ligue.toLowerCase());
      return matchName && matchTkd && matchBelt && matchClub && matchStatus && matchGender && matchLigue;
    }
    const matchSearch = !search || a.name?.toLowerCase().includes(search.toLowerCase()) || a.license_no?.toLowerCase().includes(search.toLowerCase()) || a.club?.toLowerCase().includes(search.toLowerCase());
    const matchStatus = statusFilter === 'all' || a.status === statusFilter;
    const matchGender = genderFilter === 'all' || a.gender === genderFilter;
    const matchBelt = beltFilter === 'all' || a.belt === beltFilter;
    return matchSearch && matchStatus && matchGender && matchBelt;
  });

  // Reset page on filter change
  useEffect(() => { setPage(1); }, [search, statusFilter, genderFilter, beltFilter, advancedFilters]);

  const totalPages = Math.ceil(filtered.length / DB_PAGE_SIZE);
  const paginated = filtered.slice((page - 1) * DB_PAGE_SIZE, page * DB_PAGE_SIZE);

  const stats = {
    total: athletes.length,
    actif: athletes.filter(a => a.status === 'actif').length,
    H: athletes.filter(a => a.gender === 'H').length,
    F: athletes.filter(a => a.gender === 'F').length,
  };

  const inputClass = 'w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all bg-white';

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 left-0 w-96 h-96 bg-blue-500 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 rounded-xl bg-blue-500/20 border border-blue-500/30">
                  <Database size={20} className="text-blue-300" />
                </div>
                <h1 className="text-2xl lg:text-3xl font-800 text-white">Base de Données Athlètes</h1>
              </div>
              <p className="text-navy-300 text-sm">Gestion centralisée — licence, certificat médical, grade, catégorie automatique</p>
            </div>
            <div className="flex items-center gap-2">
              <button onClick={() => setViewMode(v => v === 'grid' ? 'list' : 'grid')}
                className="p-2 rounded-xl border border-white/20 bg-white/10 text-white hover:bg-white/20 transition-all">
                {viewMode === 'grid' ? <List size={16} /> : <LayoutGrid size={16} />}
              </button>
              <button onClick={() => setShowAdvancedSearch(true)}
                className="flex items-center gap-2 px-4 py-2 rounded-xl border border-white/20 bg-white/10 text-white text-sm font-600 hover:bg-white/20 transition-all">
                <SlidersHorizontal size={14} /> Recherche avancée
                {advancedFilters && Object.values(advancedFilters).some(v => v !== '') && (
                  <span className="w-2 h-2 rounded-full bg-yellow-400" />
                )}
              </button>
              {canCreateOfficialAthlete && (
                <button onClick={() => { setEditingAthlete({}); setShowModal(true); }}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-500 text-white text-sm font-600 hover:bg-blue-600 transition-all">
                  <Users size={14} /> Ajouter athlète
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-6 space-y-6">
        {/* Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {[
            { label: 'Total athlètes', value: stats.total, color: 'text-navy-700', bg: 'bg-white' },
            { label: 'Actifs', value: stats.actif, color: 'text-green-700', bg: 'bg-green-50' },
            { label: 'Hommes', value: stats.H, color: 'text-blue-700', bg: 'bg-blue-50' },
            { label: 'Femmes', value: stats.F, color: 'text-pink-700', bg: 'bg-pink-50' },
          ].map(s => (
            <div key={s.label} className={`${s.bg} rounded-2xl border border-navy-100 p-4 text-center`}>
              <div className={`text-2xl font-800 ${s.color}`}>{s.value}</div>
              <div className="text-xs text-navy-500 mt-1">{s.label}</div>
            </div>
          ))}
        </div>

        {/* Filters */}
        <div className="bg-white rounded-2xl border border-navy-100 p-4 flex flex-col sm:flex-row gap-3 flex-wrap">
          {advancedFilters && Object.values(advancedFilters).some(v => v !== '') ? (
            <div className="flex-1 flex items-center gap-3">
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-primary-50 border border-primary-200 text-primary-700 text-sm">
                <SlidersHorizontal size={13} />
                <span className="font-600">Filtres avancés actifs</span>
                <span className="px-1.5 py-0.5 rounded-full bg-primary-200 text-primary-800 text-xs font-700">
                  {Object.values(advancedFilters).filter(v => v !== '').length}
                </span>
              </div>
              <button onClick={() => { setAdvancedFilters(null); }} className="flex items-center gap-1 px-3 py-2 rounded-xl border border-navy-200 text-xs text-navy-500 hover:bg-navy-50 transition-all">
                <X size={11} /> Effacer
              </button>
              <button onClick={() => setShowAdvancedSearch(true)} className="flex items-center gap-1 px-3 py-2 rounded-xl border border-primary-200 text-xs text-primary-600 hover:bg-primary-50 transition-all">
                Modifier les filtres
              </button>
            </div>
          ) : (
            <>
              <div className="relative flex-1 min-w-[200px]">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Nom, licence, club..."
                  className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" />
              </div>
              <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none">
                <option value="all">Tous statuts</option>
                <option value="actif">Actif</option>
                <option value="inactif">Inactif</option>
                <option value="suspendu">Suspendu</option>
              </select>
              <select value={genderFilter} onChange={e => setGenderFilter(e.target.value)} className="px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none">
                <option value="all">Tous sexes</option>
                <option value="H">Hommes</option>
                <option value="F">Femmes</option>
              </select>
              <select value={beltFilter} onChange={e => setBeltFilter(e.target.value)} className="px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none">
                <option value="all">Tous grades</option>
                {BELT_OPTIONS.map(b => <option key={b} value={b.toLowerCase().replace(' ', '')}>{b}</option>)}
              </select>
            </>
          )}
          <button onClick={fetchData} className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-600 hover:bg-navy-50">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>

        {/* Table */}
        <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-navy-50 border-b border-navy-100">
                <tr>
                  {['Athlète / Licence', 'Club / Ligue', 'Grade', 'Catégorie auto', 'Âge / Poids', 'Statut', 'Actions'].map(h => (
                    <th key={h} className="px-4 py-3 text-left text-xs font-700 text-navy-600 uppercase tracking-wide">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-navy-50">
                {loading ? (
                  <tr><td colSpan={7} className="px-4 py-12 text-center text-navy-400">Chargement...</td></tr>
                ) : filtered.length === 0 ? (
                  <tr><td colSpan={7} className="px-4 py-12 text-center">
                    <Database size={32} className="text-navy-200 mx-auto mb-2" />
                    <p className="text-navy-400 text-sm">Aucun athlète trouvé</p>
                  </td></tr>
                ) : paginated.map(a => {
                  const sc = statusConfig[a.status];
                  const StatusIcon = sc.icon;
                  const autocat = computeCategory(a.age, a.gender, a.weight, a.belt);
                  return (
                    <tr key={a.id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-4 py-3">
                        <div className="font-600 text-navy-800">{a.name}</div>
                        <div className="text-xs text-navy-400 flex items-center gap-1 mt-0.5">
                          <Hash size={10} />{a.license_no || 'N/A'} · {a.gender}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-navy-700">{a.club || '—'}</div>
                        <div className="text-xs text-navy-400">{a.ligue}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="px-2 py-1 rounded-lg bg-navy-50 text-navy-700 text-xs font-600">{a.belt || '—'}</span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="px-2 py-1 rounded-lg bg-primary-50 text-primary-700 text-xs font-600">{autocat}</span>
                      </td>
                      <td className="px-4 py-3 text-navy-600 text-xs">
                        <div>{a.age} ans</div>
                        <div>{a.weight ? `${a.weight} kg` : '—'}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-600 ${sc.bg} ${sc.color}`}>
                          <StatusIcon size={10} />{sc.label}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <button onClick={() => { setEditingAthlete(a); setShowModal(true); }}
                          className="p-1.5 rounded-lg bg-navy-50 text-navy-600 hover:bg-navy-100 transition-all">
                          <Pencil size={13} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {/* Pagination */}
          {!loading && filtered.length > 0 && (
            <div className="border-t border-navy-100 px-4 py-3 flex items-center justify-between">
              <p className="text-xs text-navy-500">{filtered.length} athlète{filtered.length > 1 ? 's' : ''} — Page {page} sur {totalPages}</p>
              <div className="flex items-center gap-1">
                <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}
                  className="p-1.5 rounded-lg border border-navy-200 text-navy-500 hover:bg-navy-50 disabled:opacity-40">
                  <ChevronLeft size={14} />
                </button>
                {Array.from({ length: Math.min(totalPages, 5) }, (_, i) => {
                  const p = totalPages <= 5 ? i + 1 : page <= 3 ? i + 1 : page >= totalPages - 2 ? totalPages - 4 + i : page - 2 + i;
                  return (
                    <button key={p} onClick={() => setPage(p)}
                      className={`w-8 h-8 rounded-lg text-xs font-600 ${p === page ? 'bg-blue-500 text-white' : 'border border-navy-200 text-navy-600 hover:bg-navy-50'}`}>
                      {p}
                    </button>
                  );
                })}
                <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages}
                  className="p-1.5 rounded-lg border border-navy-200 text-navy-500 hover:bg-navy-50 disabled:opacity-40">
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Advanced Search Modal */}
      <AdvancedSearchModal
        isOpen={showAdvancedSearch}
        onClose={() => setShowAdvancedSearch(false)}
        onApplyFilters={(f) => { setAdvancedFilters(f); setShowAdvancedSearch(false); }}
        initialFilters={advancedFilters || undefined}
      />

      {/* Edit Modal */}
      {showModal && editingAthlete !== null && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-6 border-b border-navy-100">
              <h2 className="text-lg font-700 text-navy-800">{editingAthlete.id ? 'Modifier l\'athlète' : 'Nouvel athlète'}</h2>
              <button onClick={() => { setShowModal(false); setEditingAthlete(null); }} className="p-2 rounded-xl hover:bg-navy-50">
                <X size={18} className="text-navy-500" />
              </button>
            </div>
            <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Nom complet *</label>
                <input value={editingAthlete.name || ''} onChange={e => setEditingAthlete(p => ({ ...p, name: uppercasePersonName(e.target.value) }))} className={inputClass} placeholder="Prénom Nom" />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">N° Licence / Passeport fédéral</label>
                {editingAthlete.id ? (
                  <input value={editingAthlete.license_no || ''} readOnly className={inputClass} />
                ) : (
                  <p className="rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs text-blue-800">
                    Le numéro officiel sera attribué automatiquement à l’enregistrement.
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Club</label>
                <input value={editingAthlete.club || ''} onChange={e => setEditingAthlete(p => ({ ...p, club: e.target.value }))} className={inputClass} placeholder="Nom du club" />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Ligue</label>
                <input value={editingAthlete.ligue || ''} onChange={e => setEditingAthlete(p => ({ ...p, ligue: e.target.value }))} className={inputClass} placeholder="Ligue régionale" />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Sexe</label>
                <select value={editingAthlete.gender || 'H'} onChange={e => setEditingAthlete(p => ({ ...p, gender: e.target.value as Gender }))} className={inputClass}>
                  <option value="H">Homme</option>
                  <option value="F">Femme</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Âge</label>
                <input type="number" value={editingAthlete.age || ''} onChange={e => setEditingAthlete(p => ({ ...p, age: parseInt(e.target.value) }))} className={inputClass} placeholder="Ex: 18" />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Poids (kg)</label>
                <input value={editingAthlete.weight || ''} onChange={e => setEditingAthlete(p => ({ ...p, weight: e.target.value }))} className={inputClass} placeholder="Ex: 67.5" />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Grade / Ceinture</label>
                <select value={editingAthlete.belt || ''} onChange={e => setEditingAthlete(p => ({ ...p, belt: e.target.value }))} className={inputClass}>
                  <option value="">Sélectionner...</option>
                  {BELT_OPTIONS.map(b => <option key={b} value={b}>{b}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Catégorie auto-calculée</label>
                <div className="px-3.5 py-2.5 rounded-xl border border-navy-100 bg-primary-50 text-primary-700 text-sm font-600">
                  {computeCategory(editingAthlete.age || 0, editingAthlete.gender || 'H', editingAthlete.weight || '', editingAthlete.belt || '')}
                </div>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Statut</label>
                <select value={editingAthlete.status || 'actif'} onChange={e => setEditingAthlete(p => ({ ...p, status: e.target.value as AthleteStatus }))} className={inputClass}>
                  <option value="actif">Actif</option>
                  <option value="inactif">Inactif</option>
                  <option value="suspendu">Suspendu</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Coach</label>
                <input value={editingAthlete.coach || ''} onChange={e => setEditingAthlete(p => ({ ...p, coach: uppercasePersonName(e.target.value) }))} className={inputClass} placeholder="Nom du coach" />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Téléphone</label>
                <input value={editingAthlete.phone || ''} onChange={e => setEditingAthlete(p => ({ ...p, phone: e.target.value }))} className={inputClass} placeholder="+225 XX XX XX XX XX" />
              </div>
            </div>
            <div className="flex justify-end gap-3 p-6 border-t border-navy-100">
              <button onClick={() => { setShowModal(false); setEditingAthlete(null); }} className="px-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-600 hover:bg-navy-50">Annuler</button>
              <button onClick={saveAthlete} disabled={saving}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-500 text-white text-sm font-600 hover:bg-blue-600 disabled:opacity-60">
                <Save size={14} />{saving ? 'Sauvegarde...' : 'Sauvegarder'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
