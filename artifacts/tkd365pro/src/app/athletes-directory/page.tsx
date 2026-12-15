'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { Search, X, RotateCcw, User, Building2, Star, Scale, Hash, Trophy, ChevronDown, Swords, Layers, Zap, CheckCircle2, Clock, AlertCircle, Users, MapPin, Filter, ShieldCheck, ShieldAlert, ShieldX, Eye, FileText, CreditCard, Stethoscope, Award, ChevronRight, XCircle } from 'lucide-react';
import Icon from '../../components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

type BeltId = 'blanche' | 'jaune' | 'orange' | 'verte' | 'bleue' | 'rouge' | '1dan' | '2dan' | '3dan' | '4dan' | '5dan' | '6dan';
type Discipline = 'Kyorugi' | 'Poomsae' | 'Casse' | '';
type RegStatus = 'pending' | 'approved' | 'rejected' | 'waitlisted' | '';

interface Athlete {
  id: string;
  name: string;
  license_no: string;
  club: string;
  ligue: string;
  belt: BeltId;
  status: 'actif' | 'inactif' | 'suspendu';
  age: number;
  gender: string;
  weight: string;
  category: string;
  coach: string;
  join_date: string;
  profile_photo_url?: string | null;
  national_ranking?: number | null;
  bio?: string | null;
}

interface CompetitionEntry {
  id: string;
  competition_id: string;
  competition_name: string;
  competition_discipline: string;
  entry_discipline: string;
  weight_category: string | null;
  belt_category: string | null;
  registration_status: string;
  medical_cert_valid: boolean;
  license_valid: boolean;
  payment_status: string;
  is_eligible: boolean;
}

interface Competition {
  id: string;
  name: string;
  competition_type: string;
}

interface Filters {
  search: string;
  club: string;
  belt: BeltId | '';
  athleteStatus: string;
  gender: string;
  ligue: string;
  competition: string;
  discipline: Discipline;
  weightCategory: string;
  registrationStatus: RegStatus;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const BELT_CONFIG: Record<BeltId, { label: string; bg: string; text: string; dot: string }> = {
  blanche:  { label: 'Blanche',  bg: 'bg-slate-100',  text: 'text-slate-700', dot: 'bg-white border border-slate-300' },
  jaune:    { label: 'Jaune',    bg: 'bg-yellow-100', text: 'text-yellow-800', dot: 'bg-yellow-400' },
  orange:   { label: 'Orange',   bg: 'bg-orange-100', text: 'text-orange-800', dot: 'bg-orange-500' },
  verte:    { label: 'Verte',    bg: 'bg-green-100',  text: 'text-green-800',  dot: 'bg-green-500' },
  bleue:    { label: 'Bleue',    bg: 'bg-blue-100',   text: 'text-blue-800',   dot: 'bg-blue-500' },
  rouge:    { label: 'Rouge',    bg: 'bg-red-100',    text: 'text-red-800',    dot: 'bg-red-500' },
  '1dan':   { label: '1er Dan',  bg: 'bg-slate-800',  text: 'text-white',      dot: 'bg-slate-900' },
  '2dan':   { label: '2e Dan',   bg: 'bg-slate-800',  text: 'text-white',      dot: 'bg-slate-900' },
  '3dan':   { label: '3e Dan',   bg: 'bg-slate-800',  text: 'text-white',      dot: 'bg-slate-900' },
  '4dan':   { label: '4e Dan',   bg: 'bg-slate-900',  text: 'text-yellow-300', dot: 'bg-yellow-400' },
  '5dan':   { label: '5e Dan',   bg: 'bg-slate-900',  text: 'text-yellow-300', dot: 'bg-yellow-400' },
  '6dan':   { label: '6e Dan',   bg: 'bg-slate-900',  text: 'text-yellow-300', dot: 'bg-yellow-400' },
};

const BELT_OPTIONS: BeltId[] = ['blanche','jaune','orange','verte','bleue','rouge','1dan','2dan','3dan','4dan','5dan','6dan'];

const STATUS_CONFIG = {
  actif:    { label: 'Actif',    color: 'text-green-700', bg: 'bg-green-50 border border-green-200', icon: CheckCircle2 },
  inactif:  { label: 'Inactif',  color: 'text-slate-500',  bg: 'bg-slate-50 border border-slate-200',  icon: Clock },
  suspendu: { label: 'Suspendu', color: 'text-red-700',   bg: 'bg-red-50 border border-red-200',   icon: AlertCircle },
};

const REG_STATUS_CONFIG: Record<string, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  approved:   { label: 'Approuvé',    color: 'text-green-700',  bg: 'bg-green-50 border-green-200',  icon: CheckCircle2 },
  pending:    { label: 'En attente',  color: 'text-amber-700',  bg: 'bg-amber-50 border-amber-200',  icon: Clock },
  rejected:   { label: 'Refusé',      color: 'text-red-700',    bg: 'bg-red-50 border-red-200',      icon: XCircle },
  waitlisted: { label: 'Liste att.', color: 'text-blue-700',   bg: 'bg-blue-50 border-blue-200',    icon: Users },
};

const DISCIPLINE_CONFIG: Record<string, { icon: React.ReactNode; color: string; bg: string }> = {
  Kyorugi: { icon: <Swords className="w-3 h-3" />, color: 'text-red-700',   bg: 'bg-red-50 border border-red-200' },
  Poomsae: { icon: <Layers className="w-3 h-3" />, color: 'text-blue-700',  bg: 'bg-blue-50 border border-blue-200' },
  Casse:   { icon: <Zap className="w-3 h-3" />,   color: 'text-amber-700', bg: 'bg-amber-50 border border-amber-200' },
};

const DEFAULT_FILTERS: Filters = {
  search: '', club: '', belt: '', athleteStatus: '', gender: '', ligue: '',
  competition: '', discipline: '', weightCategory: '', registrationStatus: '',
};

// ─── Eligibility Badge ────────────────────────────────────────────────────────

function EligibilityBadge({ entry }: { entry: CompetitionEntry }) {
  const checks = [
    { ok: entry.license_valid,       label: 'Licence',    icon: FileText },
    { ok: entry.medical_cert_valid,  label: 'Médical',    icon: Stethoscope },
    { ok: entry.payment_status === 'approved', label: 'Paiement', icon: CreditCard },
  ];
  const allOk = checks.every(c => c.ok);

  return (
    <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-xs font-semibold ${allOk ? 'bg-green-50 border-green-200 text-green-700' : 'bg-red-50 border-red-200 text-red-700'}`}>
      {allOk ? <ShieldCheck className="w-3.5 h-3.5" /> : <ShieldAlert className="w-3.5 h-3.5" />}
      {allOk ? 'Éligible' : 'Non éligible'}
      <div className="flex gap-0.5 ml-1">
        {checks.map(c => (
          <span key={c.label} title={c.label} className={c.ok ? 'text-green-500' : 'text-red-400'}>
            <c.icon className="w-3 h-3" />
          </span>
        ))}
      </div>
    </div>
  );
}

// ─── Profile Modal ────────────────────────────────────────────────────────────

function ProfileModal({ athlete, onClose }: { athlete: Athlete; onClose: () => void }) {
  const [entries, setEntries] = useState<CompetitionEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const supabase = createClient();
  const overlayRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const fetchEntries = async () => {
      setLoading(true);
      try {
        const { data } = await supabase
          .from('athlete_eligibility_view')
          .select('entry_id, competition_id, competition_name, competition_discipline, entry_discipline, weight_category, belt_category, registration_status, medical_cert_valid, license_valid, payment_status, is_eligible')
          .eq('athlete_id', athlete.id)
          .not('entry_id', 'is', null)
          .order('competition_name', { ascending: true });
        setEntries((data || []).map((r: Record<string, unknown>) => ({
          id: r.entry_id as string,
          competition_id: r.competition_id as string,
          competition_name: r.competition_name as string,
          competition_discipline: r.competition_discipline as string,
          entry_discipline: r.entry_discipline as string,
          weight_category: r.weight_category as string | null,
          belt_category: r.belt_category as string | null,
          registration_status: r.registration_status as string,
          medical_cert_valid: r.medical_cert_valid as boolean,
          license_valid: r.license_valid as boolean,
          payment_status: r.payment_status as string,
          is_eligible: r.is_eligible as boolean,
        })));
      } finally {
        setLoading(false);
      }
    };
    fetchEntries();
  }, [athlete.id, supabase]);

  const belt = BELT_CONFIG[athlete.belt] ?? BELT_CONFIG['blanche'];
  const statusCfg = STATUS_CONFIG[athlete.status] ?? STATUS_CONFIG['inactif'];
  const StatusIcon = statusCfg.icon;

  const handleOverlayClick = (e: React.MouseEvent) => {
    if (e.target === overlayRef.current) onClose();
  };

  return (
    <div
      ref={overlayRef}
      onClick={handleOverlayClick}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
    >
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="sticky top-0 bg-white border-b border-slate-100 px-6 py-4 flex items-center justify-between rounded-t-2xl z-10">
          <h2 className="text-lg font-bold text-slate-900">Profil Athlète</h2>
          <button onClick={onClose} className="p-2 rounded-xl hover:bg-slate-100 text-slate-500 transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {/* Identity */}
          <div className="flex items-start gap-4">
            <div className="flex-shrink-0">
              {athlete.profile_photo_url ? (
                <img
                  src={athlete.profile_photo_url}
                  alt={`Photo de ${athlete.name}`}
                  className="w-20 h-20 rounded-2xl object-cover border-2 border-slate-100"
                />
              ) : (
                <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-primary-500 to-secondary-600 flex items-center justify-center border-2 border-slate-100">
                  <span className="text-white font-bold text-2xl">{athlete.name.charAt(0).toUpperCase()}</span>
                </div>
              )}
            </div>
            <div className="flex-1 min-w-0">
              <h3 className="text-xl font-bold text-slate-900">{athlete.name}</h3>
              <div className="flex items-center gap-1.5 mt-1">
                <Hash className="w-3.5 h-3.5 text-slate-400" />
                <span className="text-sm text-slate-500 font-medium">{athlete.license_no}</span>
              </div>
              <div className="flex flex-wrap gap-2 mt-2">
                <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${belt.bg} ${belt.text}`}>
                  <span className={`w-2 h-2 rounded-full flex-shrink-0 ${belt.dot}`} />
                  {belt.label}
                </span>
                <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${statusCfg.bg} ${statusCfg.color}`}>
                  <StatusIcon className="w-3 h-3" />
                  {statusCfg.label}
                </span>
                {athlete.national_ranking && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 border border-amber-200 text-amber-700">
                    <Star className="w-3 h-3" />
                    Rang #{athlete.national_ranking}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Details Grid */}
          <div className="grid grid-cols-2 gap-3">
            {[
              { icon: Building2, label: 'Club', value: athlete.club || '—' },
              { icon: MapPin,    label: 'Ligue', value: athlete.ligue || '—' },
              { icon: User,      label: 'Genre', value: athlete.gender === 'F' ? 'Féminin' : 'Masculin' },
              { icon: Scale,     label: 'Poids', value: athlete.weight || '—' },
              { icon: Award,     label: 'Catégorie', value: athlete.category || '—' },
              { icon: Users,     label: 'Coach', value: athlete.coach || '—' },
            ].map(({ icon: Icon, label, value }) => (
              <div key={label} className="flex items-center gap-2.5 p-3 bg-slate-50 rounded-xl">
                <Icon className="w-4 h-4 text-slate-400 flex-shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs text-slate-400">{label}</p>
                  <p className="text-sm font-semibold text-slate-700 truncate">{value}</p>
                </div>
              </div>
            ))}
          </div>

          {/* Bio */}
          {athlete.bio && (
            <div className="p-4 bg-slate-50 rounded-xl">
              <p className="text-xs font-semibold text-slate-500 mb-1">Biographie</p>
              <p className="text-sm text-slate-700 leading-relaxed">{athlete.bio}</p>
            </div>
          )}

          {/* Competition Registrations & Eligibility */}
          <div>
            <h4 className="text-sm font-bold text-slate-800 mb-3 flex items-center gap-2">
              <Trophy className="w-4 h-4 text-amber-500" />
              Inscriptions & Éligibilité
            </h4>
            {loading ? (
              <div className="flex items-center justify-center py-8">
                <div className="w-6 h-6 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
              </div>
            ) : entries.length === 0 ? (
              <div className="text-center py-8 bg-slate-50 rounded-xl">
                <Trophy className="w-10 h-10 text-slate-200 mx-auto mb-2" />
                <p className="text-sm text-slate-400">Aucune inscription enregistrée</p>
              </div>
            ) : (
              <div className="space-y-3">
                {entries.map(entry => {
                  const disc = DISCIPLINE_CONFIG[entry.entry_discipline || entry.competition_discipline] ?? DISCIPLINE_CONFIG['Kyorugi'];
                  const regCfg = REG_STATUS_CONFIG[entry.registration_status] ?? REG_STATUS_CONFIG['pending'];
                  const RegIcon = regCfg.icon;
                  return (
                    <div key={entry.id} className="p-4 bg-slate-50 rounded-xl border border-slate-100">
                      <div className="flex items-start justify-between gap-3 mb-3">
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-800 truncate">{entry.competition_name || '—'}</p>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1">
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${disc.bg} ${disc.color}`}>
                              {disc.icon}
                              {entry.entry_discipline || entry.competition_discipline || '—'}
                            </span>
                            {entry.weight_category && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600">
                                <Scale className="w-3 h-3" />
                                {entry.weight_category}
                              </span>
                            )}
                            {entry.belt_category && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600">
                                {entry.belt_category}
                              </span>
                            )}
                          </div>
                        </div>
                        <span className={`flex-shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${regCfg.bg} ${regCfg.color}`}>
                          <RegIcon className="w-3 h-3" />
                          {regCfg.label}
                        </span>
                      </div>
                      {/* Eligibility checks */}
                      <div className="flex flex-wrap items-center gap-2">
                        <EligibilityBadge entry={entry} />
                        <div className="flex gap-2">
                          {[
                            { ok: entry.license_valid,      label: 'Licence valide',    icon: FileText },
                            { ok: entry.medical_cert_valid, label: 'Certificat médical', icon: Stethoscope },
                            { ok: entry.payment_status === 'approved', label: 'Paiement validé', icon: CreditCard },
                          ].map(c => (
                            <span key={c.label} title={c.label} className={`flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-medium border ${c.ok ? 'bg-green-50 border-green-200 text-green-700' : 'bg-red-50 border-red-200 text-red-600'}`}>
                              <c.icon className="w-3 h-3" />
                              {c.ok ? '✓' : '✗'}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Athlete Card ─────────────────────────────────────────────────────────────

function AthleteCard({
  athlete,
  competitionEntries,
  onViewProfile,
}: {
  athlete: Athlete;
  competitionEntries: CompetitionEntry[];
  onViewProfile: (a: Athlete) => void;
}) {
  const belt = BELT_CONFIG[athlete.belt] ?? BELT_CONFIG['blanche'];
  const statusCfg = STATUS_CONFIG[athlete.status] ?? STATUS_CONFIG['inactif'];
  const StatusIcon = statusCfg.icon;

  const eligibleCount = competitionEntries.filter(e => e.is_eligible).length;
  const totalEntries = competitionEntries.length;

  return (
    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 flex flex-col">
      <div className="p-5 flex-1">
        <div className="flex items-start gap-3">
          {/* Avatar */}
          <div className="flex-shrink-0">
            {athlete.profile_photo_url ? (
              <img
                src={athlete.profile_photo_url}
                alt={`Photo de ${athlete.name}`}
                className="w-12 h-12 rounded-xl object-cover border-2 border-slate-100"
              />
            ) : (
              <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-primary-500 to-secondary-600 flex items-center justify-center border-2 border-slate-100">
                <span className="text-white font-bold text-base">{athlete.name.charAt(0).toUpperCase()}</span>
              </div>
            )}
          </div>

          {/* Info */}
          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="font-bold text-slate-900 text-sm leading-tight truncate">{athlete.name}</h3>
                <div className="flex items-center gap-1 mt-0.5">
                  <Hash className="w-3 h-3 text-slate-400 flex-shrink-0" />
                  <span className="text-xs text-slate-400 font-medium">{athlete.license_no}</span>
                </div>
              </div>
              {athlete.national_ranking && (
                <div className="flex-shrink-0 flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-50 border border-amber-200">
                  <Star className="w-3 h-3 text-amber-500" />
                  <span className="text-xs font-bold text-amber-700">#{athlete.national_ranking}</span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-1 mt-1.5">
              <Building2 className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
              <span className="text-xs text-slate-500 truncate">{athlete.club || '—'}</span>
            </div>
            {athlete.ligue && (
              <div className="flex items-center gap-1 mt-0.5">
                <MapPin className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                <span className="text-xs text-slate-400 truncate">{athlete.ligue}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5 mt-2">
              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${belt.bg} ${belt.text}`}>
                <span className={`w-2 h-2 rounded-full flex-shrink-0 ${belt.dot}`} />
                {belt.label}
              </span>
              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${statusCfg.bg} ${statusCfg.color}`}>
                <StatusIcon className="w-3 h-3" />
                {statusCfg.label}
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600">
                {athlete.gender === 'F' ? '♀' : '♂'} {athlete.age} ans
              </span>
              {athlete.weight && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600">
                  <Scale className="w-3 h-3" />
                  {athlete.weight}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Competition entries summary */}
        {totalEntries > 0 && (
          <div className="mt-3 p-2.5 bg-slate-50 rounded-xl border border-slate-100">
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-500 font-medium">
                {totalEntries} inscription{totalEntries > 1 ? 's' : ''}
              </span>
              <div className="flex items-center gap-1">
                {eligibleCount === totalEntries ? (
                  <span className="flex items-center gap-1 text-xs font-semibold text-green-700">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    {eligibleCount}/{totalEntries} éligible{eligibleCount > 1 ? 's' : ''}
                  </span>
                ) : eligibleCount > 0 ? (
                  <span className="flex items-center gap-1 text-xs font-semibold text-amber-700">
                    <ShieldAlert className="w-3.5 h-3.5" />
                    {eligibleCount}/{totalEntries} éligible{eligibleCount > 1 ? 's' : ''}
                  </span>
                ) : (
                  <span className="flex items-center gap-1 text-xs font-semibold text-red-600">
                    <ShieldX className="w-3.5 h-3.5" />
                    Non éligible
                  </span>
                )}
              </div>
            </div>
            <div className="flex flex-wrap gap-1 mt-1.5">
              {competitionEntries.slice(0, 3).map(e => {
                const disc = DISCIPLINE_CONFIG[e.entry_discipline || e.competition_discipline] ?? DISCIPLINE_CONFIG['Kyorugi'];
                return (
                  <span key={e.id} className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-xs font-medium border ${disc.bg} ${disc.color}`}>
                    {disc.icon}
                    {e.entry_discipline || e.competition_discipline}
                  </span>
                );
              })}
              {totalEntries > 3 && (
                <span className="text-xs text-slate-400 px-1.5 py-0.5">+{totalEntries - 3}</span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* View Profile Button */}
      <div className="px-5 pb-4">
        <button
          onClick={() => onViewProfile(athlete)}
          className="w-full flex items-center justify-center gap-2 py-2 rounded-xl bg-primary-50 hover:bg-primary-100 text-primary-700 text-xs font-semibold transition-colors border border-primary-100"
        >
          <Eye className="w-3.5 h-3.5" />
          Voir le profil complet
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function AthletesDirectoryPage() {
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [entriesMap, setEntriesMap] = useState<Record<string, CompetitionEntry[]>>({});
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [showFilters, setShowFilters] = useState(false);
  const [clubs, setClubs] = useState<string[]>([]);
  const [ligues, setLigues] = useState<string[]>([]);
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [weightCategories, setWeightCategories] = useState<string[]>([]);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [totalCount, setTotalCount] = useState(0);
  const [selectedAthlete, setSelectedAthlete] = useState<Athlete | null>(null);
  const { showToast, toasts, removeToast } = useToast();
  const supabase = createClient();
  const PAGE_SIZE = 24;

  const activeFilterCount = Object.entries(filters).filter(([k, v]) => k !== 'search' && v !== '').length;

  // Load filter options
  useEffect(() => {
    const loadOptions = async () => {
      const [clubData, ligueData, compData, weightData] = await Promise.all([
        supabase.from('athletes').select('club').not('club', 'is', null),
        supabase.from('athletes').select('ligue').not('ligue', 'is', null),
        supabase.from('competitions').select('id, name, competition_type:comp_type').order('name'),
        supabase.from('athlete_competition_entries').select('weight_category').not('weight_category', 'is', null),
      ]);
      setClubs([...new Set((clubData.data || []).map((r: { club: string }) => r.club).filter(Boolean))].sort() as string[]);
      setLigues([...new Set((ligueData.data || []).map((r: { ligue: string }) => r.ligue).filter(Boolean))].sort() as string[]);
      setCompetitions((compData.data || []) as Competition[]);
      setWeightCategories([...new Set((weightData.data || []).map((r: { weight_category: string }) => r.weight_category).filter(Boolean))].sort() as string[]);
    };
    loadOptions();
  }, [supabase]);

  const fetchAthletes = useCallback(async (currentFilters: Filters, currentPage: number, append = false) => {
    setLoading(true);
    try {
      // If competition/discipline/registration filters active, query via eligibility view
      const hasCompFilter = currentFilters.competition || currentFilters.discipline || currentFilters.registrationStatus || currentFilters.weightCategory;

      let athleteIds: string[] | null = null;

      if (hasCompFilter) {
        let viewQuery = supabase
          .from('athlete_eligibility_view')
          .select('athlete_id');

        if (currentFilters.competition) viewQuery = viewQuery.eq('competition_id', currentFilters.competition);
        if (currentFilters.discipline) viewQuery = viewQuery.eq('entry_discipline', currentFilters.discipline);
        if (currentFilters.registrationStatus) viewQuery = viewQuery.eq('registration_status', currentFilters.registrationStatus);
        if (currentFilters.weightCategory) viewQuery = viewQuery.eq('weight_category', currentFilters.weightCategory);

        const { data: viewData } = await viewQuery;
        const resolvedIds: string[] = [...new Set(((viewData as Array<{ athlete_id: string }> | null) || []).map((r) => r.athlete_id))];
        athleteIds = resolvedIds;
        if (resolvedIds.length === 0) {
          setAthletes(append ? prev => prev : []);
          setTotalCount(0);
          setHasMore(false);
          setLoading(false);
          return;
        }
      }

      let query = supabase
        .from('athletes')
        .select('id, name, license_no, club, ligue, belt, status, age, gender, weight, category, coach, join_date, profile_photo_url, national_ranking, bio', { count: 'exact' })
        .order('name', { ascending: true })
        .range(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE - 1);

      if (athleteIds) query = query.in('id', athleteIds);
      if (currentFilters.search) query = query.or(`name.ilike.%${currentFilters.search}%,license_no.ilike.%${currentFilters.search}%,club.ilike.%${currentFilters.search}%`);
      if (currentFilters.club) query = query.eq('club', currentFilters.club);
      if (currentFilters.belt) query = query.eq('belt', currentFilters.belt);
      if (currentFilters.athleteStatus) query = query.eq('status', currentFilters.athleteStatus);
      if (currentFilters.gender) query = query.eq('gender', currentFilters.gender);
      if (currentFilters.ligue) query = query.eq('ligue', currentFilters.ligue);

      const { data, error, count } = await query;
      if (error) throw error;

      const rows = (data as Athlete[]) || [];
      setTotalCount(count ?? 0);
      setHasMore(rows.length === PAGE_SIZE);
      setAthletes(prev => append ? [...prev, ...rows] : rows);

      // Fetch competition entries for displayed athletes
      if (rows.length > 0) {
        const ids = rows.map(a => a.id);
        const { data: entryData } = await supabase
          .from('athlete_eligibility_view')
          .select('athlete_id, entry_id, competition_id, competition_name, competition_discipline, entry_discipline, weight_category, belt_category, registration_status, medical_cert_valid, license_valid, payment_status, is_eligible')
          .in('athlete_id', ids)
          .not('entry_id', 'is', null);

        const map: Record<string, CompetitionEntry[]> = {};
        (entryData || []).forEach((r: Record<string, unknown>) => {
          const aid = r.athlete_id as string;
          if (!map[aid]) map[aid] = [];
          map[aid].push({
            id: r.entry_id as string,
            competition_id: r.competition_id as string,
            competition_name: r.competition_name as string,
            competition_discipline: r.competition_discipline as string,
            entry_discipline: r.entry_discipline as string,
            weight_category: r.weight_category as string | null,
            belt_category: r.belt_category as string | null,
            registration_status: r.registration_status as string,
            medical_cert_valid: r.medical_cert_valid as boolean,
            license_valid: r.license_valid as boolean,
            payment_status: r.payment_status as string,
            is_eligible: r.is_eligible as boolean,
          });
        });
        setEntriesMap(prev => append ? { ...prev, ...map } : map);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur lors du chargement';
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [supabase, showToast]);

  useEffect(() => {
    setPage(0);
    fetchAthletes(filters, 0, false);
  }, [filters]);

  const handleLoadMore = () => {
    const nextPage = page + 1;
    setPage(nextPage);
    fetchAthletes(filters, nextPage, true);
  };

  const handleReset = () => {
    setFilters(DEFAULT_FILTERS);
    setShowFilters(false);
  };

  const updateFilter = (key: keyof Filters, value: string) => {
    setFilters(prev => ({ ...prev, [key]: value }));
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {selectedAthlete && (
        <ProfileModal athlete={selectedAthlete} onClose={() => setSelectedAthlete(null)} />
      )}

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-primary-500 flex items-center justify-center">
              <Users className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900">Annuaire des Athlètes</h1>
              <p className="text-sm text-slate-500">
                {loading ? 'Chargement…' : `${totalCount} athlète${totalCount !== 1 ? 's' : ''} trouvé${totalCount !== 1 ? 's' : ''}`}
              </p>
            </div>
          </div>
        </div>

        {/* Search + Filter Bar */}
        <div className="flex flex-col sm:flex-row gap-3 mb-6">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder="Rechercher par nom, licence, club…"
              value={filters.search}
              onChange={e => updateFilter('search', e.target.value)}
              className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400"
            />
            {filters.search && (
              <button onClick={() => updateFilter('search', '')} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <button
            onClick={() => setShowFilters(v => !v)}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-semibold transition-colors ${showFilters || activeFilterCount > 0 ? 'bg-primary-50 border-primary-300 text-primary-700' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'}`}
          >
            <Filter className="w-4 h-4" />
            Filtres avancés
            {activeFilterCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-primary-500 text-white text-xs font-bold">{activeFilterCount}</span>
            )}
          </button>

          {(activeFilterCount > 0 || filters.search) && (
            <button
              onClick={handleReset}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-600 hover:bg-slate-50 transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              Réinitialiser
            </button>
          )}
        </div>

        {/* Filter Panel */}
        {showFilters && (
          <div className="bg-white rounded-2xl border border-slate-200 p-5 mb-6">
            {/* Section: Compétition */}
            <div className="mb-4">
              <p className="text-xs font-bold text-slate-500 uppercase tracking-wide mb-3 flex items-center gap-1.5">
                <Trophy className="w-3.5 h-3.5" />
                Filtres Compétition
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                {/* Competition */}
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">Compétition</label>
                  <select
                    value={filters.competition}
                    onChange={e => updateFilter('competition', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-primary-300"
                  >
                    <option value="">Toutes</option>
                    {competitions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>

                {/* Discipline */}
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">Discipline</label>
                  <select
                    value={filters.discipline}
                    onChange={e => updateFilter('discipline', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-primary-300"
                  >
                    <option value="">Toutes</option>
                    <option value="Kyorugi">Kyorugi</option>
                    <option value="Poomsae">Poomsae</option>
                    <option value="Casse">Casse</option>
                  </select>
                </div>

                {/* Weight Category */}
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">Catégorie Poids</label>
                  <select
                    value={filters.weightCategory}
                    onChange={e => updateFilter('weightCategory', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-primary-300"
                  >
                    <option value="">Toutes</option>
                    {weightCategories.map(w => <option key={w} value={w}>{w}</option>)}
                  </select>
                </div>

                {/* Registration Status */}
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">Statut Inscription</label>
                  <select
                    value={filters.registrationStatus}
                    onChange={e => updateFilter('registrationStatus', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-primary-300"
                  >
                    <option value="">Tous</option>
                    <option value="approved">Approuvé</option>
                    <option value="pending">En attente</option>
                    <option value="rejected">Refusé</option>
                    <option value="waitlisted">Liste d&apos;attente</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="border-t border-slate-100 pt-4">
              <p className="text-xs font-bold text-slate-500 uppercase tracking-wide mb-3 flex items-center gap-1.5">
                <User className="w-3.5 h-3.5" />
                Filtres Athlète
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
                {/* Belt */}
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">Ceinture</label>
                  <select
                    value={filters.belt}
                    onChange={e => updateFilter('belt', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-primary-300"
                  >
                    <option value="">Toutes</option>
                    {BELT_OPTIONS.map(b => <option key={b} value={b}>{BELT_CONFIG[b].label}</option>)}
                  </select>
                </div>

                {/* Gender */}
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">Genre</label>
                  <select
                    value={filters.gender}
                    onChange={e => updateFilter('gender', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-primary-300"
                  >
                    <option value="">Tous</option>
                    <option value="M">Masculin</option>
                    <option value="F">Féminin</option>
                  </select>
                </div>

                {/* Athlete Status */}
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">Statut</label>
                  <select
                    value={filters.athleteStatus}
                    onChange={e => updateFilter('athleteStatus', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-primary-300"
                  >
                    <option value="">Tous</option>
                    <option value="actif">Actif</option>
                    <option value="inactif">Inactif</option>
                    <option value="suspendu">Suspendu</option>
                  </select>
                </div>

                {/* Club */}
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">Club</label>
                  <select
                    value={filters.club}
                    onChange={e => updateFilter('club', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-primary-300"
                  >
                    <option value="">Tous les clubs</option>
                    {clubs.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>

                {/* Ligue */}
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">Ligue</label>
                  <select
                    value={filters.ligue}
                    onChange={e => updateFilter('ligue', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-primary-300"
                  >
                    <option value="">Toutes les ligues</option>
                    {ligues.map(l => <option key={l} value={l}>{l}</option>)}
                  </select>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Active filter chips */}
        {activeFilterCount > 0 && (
          <div className="flex flex-wrap gap-2 mb-4">
            {filters.competition && competitions.find(c => c.id === filters.competition) && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary-50 border border-primary-200 text-primary-700 text-xs font-semibold">
                <Trophy className="w-3 h-3" />
                {competitions.find(c => c.id === filters.competition)?.name}
                <button onClick={() => updateFilter('competition', '')}><X className="w-3 h-3" /></button>
              </span>
            )}
            {filters.discipline && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary-50 border border-primary-200 text-primary-700 text-xs font-semibold">
                {filters.discipline}
                <button onClick={() => updateFilter('discipline', '')}><X className="w-3 h-3" /></button>
              </span>
            )}
            {filters.registrationStatus && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary-50 border border-primary-200 text-primary-700 text-xs font-semibold">
                {REG_STATUS_CONFIG[filters.registrationStatus]?.label}
                <button onClick={() => updateFilter('registrationStatus', '')}><X className="w-3 h-3" /></button>
              </span>
            )}
            {filters.weightCategory && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary-50 border border-primary-200 text-primary-700 text-xs font-semibold">
                <Scale className="w-3 h-3" />
                {filters.weightCategory}
                <button onClick={() => updateFilter('weightCategory', '')}><X className="w-3 h-3" /></button>
              </span>
            )}
            {filters.belt && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary-50 border border-primary-200 text-primary-700 text-xs font-semibold">
                Ceinture: {BELT_CONFIG[filters.belt as BeltId]?.label}
                <button onClick={() => updateFilter('belt', '')}><X className="w-3 h-3" /></button>
              </span>
            )}
          </div>
        )}

        {/* Athletes Grid */}
        {loading && athletes.length === 0 ? (
          <div className="flex items-center justify-center py-24">
            <div className="text-center">
              <div className="w-10 h-10 border-2 border-primary-500 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
              <p className="text-sm text-slate-500">Chargement de l&apos;annuaire…</p>
            </div>
          </div>
        ) : athletes.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <User className="w-16 h-16 text-slate-200 mb-4" />
            <h3 className="text-lg font-bold text-slate-700 mb-2">Aucun athlète trouvé</h3>
            <p className="text-sm text-slate-400 max-w-sm">
              Aucun athlète ne correspond à vos critères. Essayez de modifier les filtres.
            </p>
            {(activeFilterCount > 0 || filters.search) && (
              <button onClick={handleReset} className="mt-4 flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-50 text-primary-700 text-sm font-semibold hover:bg-primary-100 transition-colors">
                <RotateCcw className="w-4 h-4" />
                Réinitialiser les filtres
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {athletes.map(athlete => (
                <AthleteCard
                  key={athlete.id}
                  athlete={athlete}
                  competitionEntries={entriesMap[athlete.id] || []}
                  onViewProfile={setSelectedAthlete}
                />
              ))}
            </div>

            {hasMore && (
              <div className="mt-8 flex justify-center">
                <button
                  onClick={handleLoadMore}
                  disabled={loading}
                  className="flex items-center gap-2 px-6 py-3 rounded-xl bg-white border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors"
                >
                  {loading ? (
                    <div className="w-4 h-4 border-2 border-slate-400 border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                  Charger plus d&apos;athlètes
                </button>
              </div>
            )}

            {!hasMore && athletes.length > 0 && (
              <p className="mt-8 text-center text-xs text-slate-400">
                {athletes.length} athlète{athletes.length !== 1 ? 's' : ''} affiché{athletes.length !== 1 ? 's' : ''}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
