'use client';
import { formatCurrencyXOF } from '@/lib/countryProfile';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import {
  CheckCircle2, Clock, XCircle, AlertCircle, Shield, Trophy, CreditCard,
  Hash, Tag, Weight, User, Mail, Phone, Calendar, Building2,
  RefreshCw, ChevronRight, Award, FileText, Loader2, BadgeCheck,
  Banknote, Smartphone, Landmark, Wallet, Info, Star,
} from 'lucide-react';
import Link from '@/lib/next-compat/link';
import Icon from '../../components/ui/AppIcon';



// ─── Types ────────────────────────────────────────────────────────────────────

interface PublicRegistration {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  date_of_birth: string | null;
  gender: string | null;
  belt_grade: string | null;
  license_no: string | null;
  club_name_manual: string | null;
  discipline: string | null;
  category: string | null;
  weight_class: string | null;
  registration_status: 'pending' | 'approved' | 'rejected' | 'contacted';
  review_notes: string | null;
  created_at: string;
  updated_at: string;
}

interface CompetitionEntry {
  id: string;
  competition_id: string;
  athlete_full_name: string;
  athlete_license_no: string | null;
  category_name: string | null;
  entry_status: 'pending' | 'confirmed' | 'approved' | 'rejected' | 'cancelled';
  payment_status: 'unpaid' | 'pending_verification' | 'paid' | 'refunded' | 'waived';
  entry_fee: number | null;
  payment_mode: string | null;
  confirmation_code: string | null;
  confirmed_at: string | null;
  rejection_reason: string | null;
  payment_rejection_reason: string | null;
  created_at: string;
  competitions?: { name: string; date_start: string; venue: string; city: string; comp_type: string } | null;
}

interface LicenseRecord {
  id: string;
  license_number: string;
  discipline: string | null;
  category: string | null;
  belt_grade: string | null;
  club_name: string | null;
  license_status: 'active' | 'suspended' | 'expired' | 'revoked';
  issued_at: string | null;
  valid_until: string | null;
  notes: string | null;
}

// ─── Status helpers ───────────────────────────────────────────────────────────

const REG_STATUS_CONFIG = {
  pending: { label: 'En attente', icon: Clock, bg: 'bg-amber-50', border: 'border-amber-200', text: 'text-amber-700', dot: 'bg-amber-400' },
  approved: { label: 'Approuvée', icon: CheckCircle2, bg: 'bg-emerald-50', border: 'border-emerald-200', text: 'text-emerald-700', dot: 'bg-emerald-500' },
  rejected: { label: 'Rejetée', icon: XCircle, bg: 'bg-red-50', border: 'border-red-200', text: 'text-red-700', dot: 'bg-red-500' },
  contacted: { label: 'Contacté', icon: Info, bg: 'bg-blue-50', border: 'border-blue-200', text: 'text-blue-700', dot: 'bg-blue-400' },
};

const ENTRY_STATUS_CONFIG = {
  pending: { label: 'En attente', icon: Clock, bg: 'bg-amber-50', border: 'border-amber-200', text: 'text-amber-700' },
  confirmed: { label: 'Confirmée', icon: CheckCircle2, bg: 'bg-emerald-50', border: 'border-emerald-200', text: 'text-emerald-700' },
  approved: { label: 'Approuvée', icon: BadgeCheck, bg: 'bg-emerald-50', border: 'border-emerald-200', text: 'text-emerald-700' },
  rejected: { label: 'Rejetée', icon: XCircle, bg: 'bg-red-50', border: 'border-red-200', text: 'text-red-700' },
  cancelled: { label: 'Annulée', icon: XCircle, bg: 'bg-gray-50', border: 'border-gray-200', text: 'text-gray-500' },
};

const PAYMENT_STATUS_CONFIG = {
  unpaid: { label: 'Non payé', icon: AlertCircle, bg: 'bg-red-50', border: 'border-red-200', text: 'text-red-700' },
  pending_verification: { label: 'Vérification en cours', icon: Clock, bg: 'bg-amber-50', border: 'border-amber-200', text: 'text-amber-700' },
  paid: { label: 'Payé', icon: CheckCircle2, bg: 'bg-emerald-50', border: 'border-emerald-200', text: 'text-emerald-700' },
  refunded: { label: 'Remboursé', icon: RefreshCw, bg: 'bg-blue-50', border: 'border-blue-200', text: 'text-blue-700' },
  waived: { label: 'Exonéré', icon: Star, bg: 'bg-purple-50', border: 'border-purple-200', text: 'text-purple-700' },
};

const LICENSE_STATUS_CONFIG = {
  active: { label: 'Active', bg: 'bg-emerald-50', border: 'border-emerald-200', text: 'text-emerald-700', dot: 'bg-emerald-500' },
  suspended: { label: 'Suspendue', bg: 'bg-amber-50', border: 'border-amber-200', text: 'text-amber-700', dot: 'bg-amber-400' },
  expired: { label: 'Expirée', bg: 'bg-red-50', border: 'border-red-200', text: 'text-red-700', dot: 'bg-red-500' },
  revoked: { label: 'Révoquée', bg: 'bg-gray-50', border: 'border-gray-200', text: 'text-gray-600', dot: 'bg-gray-400' },
};

const PAYMENT_MODE_LABELS: Record<string, { label: string; icon: React.ElementType }> = {
  orange_money: { label: 'Orange Money', icon: Smartphone },
  mtn_momo: { label: 'MTN MoMo', icon: Smartphone },
  wave: { label: 'Wave', icon: Smartphone },
  virement: { label: 'Virement bancaire', icon: Landmark },
  especes: { label: 'Espèces', icon: Banknote },
  card: { label: 'Carte bancaire', icon: CreditCard },
};

const COMP_TYPE_LABELS: Record<string, string> = {
  kyorugi: 'Kyorugi', poomsae: 'Poomsae', casse: 'Casse', mixed: 'Mixte',
};

function formatDate(d: string | null) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function AthleteSelfServicePage() {
  const { user } = useAuth();
  const supabase = createClient();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [registration, setRegistration] = useState<PublicRegistration | null>(null);
  const [entries, setEntries] = useState<CompetitionEntry[]>([]);
  const [license, setLicense] = useState<LicenseRecord | null>(null);
  const [searchEmail, setSearchEmail] = useState('');
  const [searchMode, setSearchMode] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState('');

  const fetchData = useCallback(async (emailOverride?: string) => {
    const targetEmail = emailOverride ?? user?.email;
    if (!targetEmail) { setLoading(false); return; }

    setRefreshing(true);
    try {
      // 1. Registration
      const { data: regData } = await supabase
        .from('public_registrations')
        .select('*')
        .eq('email', targetEmail)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      setRegistration(regData ?? null);

      // 2. Competition entries
      const { data: entriesData } = await supabase
        .from('competition_public_entries')
        .select(`
          id, competition_id, athlete_full_name, athlete_license_no,
          category_name, entry_status, payment_status, entry_fee,
          payment_mode, confirmation_code, confirmed_at, rejection_reason,
          payment_rejection_reason, created_at,
          competitions(name, date_start, venue, city, comp_type)`)
        .eq('submitter_email', targetEmail)
        .order('created_at', { ascending: false });

      setEntries((entriesData as unknown as CompetitionEntry[]) ?? []);

      // 3. License
      const { data: licData } = await supabase
        .from('license_registry')
        .select('*')
        .eq('athlete_email', targetEmail)
        .order('issued_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      setLicense(licData ?? null);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user, supabase]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchEmail.trim()) return;
    setSearchLoading(true);
    setSearchError('');
    try {
      await fetchData(searchEmail.trim());
      setSearchMode(true);
    } catch {
      setSearchError('Erreur lors de la recherche. Veuillez réessayer.');
    } finally {
      setSearchLoading(false);
    }
  };

  // ─── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-[hsl(var(--background))]">
      <TopBar />

      <div className="max-w-4xl mx-auto px-4 py-8 space-y-6">

        {/* ── Header ── */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[hsl(var(--foreground))] tracking-tight">
              Espace Athlète — Self-Service
            </h1>
            <p className="text-sm text-[hsl(var(--muted-foreground))] mt-1">
              Consultez votre inscription, statut de paiement, licence et entrées en compétition.
            </p>
          </div>
          <button
            onClick={() => fetchData(searchMode ? searchEmail : undefined)}
            disabled={refreshing}
            className="flex items-center gap-2 px-3 py-2 rounded-lg border border-[hsl(var(--border))] bg-white text-sm font-medium text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--muted))] transition-colors disabled:opacity-50"
          >
            <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
            Actualiser
          </button>
        </div>

        {/* ── Email search (for non-logged-in or lookup) ── */}
        {!user && (
          <div className="bg-white rounded-xl border border-[hsl(var(--border))] p-5 shadow-sm">
            <p className="text-sm font-semibold text-[hsl(var(--foreground))] mb-3 flex items-center gap-2">
              <Mail size={15} className="text-[hsl(var(--primary))]" />
              Rechercher par adresse e-mail
            </p>
            <form onSubmit={handleSearch} className="flex gap-3">
              <input
                type="email"
                value={searchEmail}
                onChange={e => setSearchEmail(e.target.value)}
                placeholder="votre@email.com"
                className="flex-1 px-3 py-2 rounded-lg border border-[hsl(var(--border))] text-sm focus:outline-none focus:ring-2 focus:ring-[hsl(var(--primary))/30] bg-[hsl(var(--background))]"
              />
              <button
                type="submit"
                disabled={searchLoading || !searchEmail.trim()}
                className="px-4 py-2 rounded-lg bg-[hsl(var(--primary))] text-white text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center gap-2"
              >
                {searchLoading && <Loader2 size={14} className="animate-spin" />}
                Rechercher
              </button>
            </form>
            {searchError && <p className="text-xs text-red-600 mt-2">{searchError}</p>}
          </div>
        )}

        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3">
            <Loader2 size={32} className="animate-spin text-[hsl(var(--primary))]" />
            <p className="text-sm text-[hsl(var(--muted-foreground))]">Chargement de vos données…</p>
          </div>
        ) : (!registration && entries.length === 0 && !license) ? (
          <div className="bg-white rounded-xl border border-[hsl(var(--border))] p-10 text-center shadow-sm">
            <div className="w-14 h-14 rounded-full bg-[hsl(var(--muted))] flex items-center justify-center mx-auto mb-4">
              <User size={24} className="text-[hsl(var(--muted-foreground))]" />
            </div>
            <p className="font-semibold text-[hsl(var(--foreground))]">Aucune donnée trouvée</p>
            <p className="text-sm text-[hsl(var(--muted-foreground))] mt-1 max-w-sm mx-auto">
              {user
                ? 'Aucune inscription ou licence associée à votre compte pour le moment.' :'Saisissez votre adresse e-mail pour consulter vos informations.'}
            </p>
            <Link
              href="/athlete-registration-portal"
              className="inline-flex items-center gap-2 mt-5 px-4 py-2 rounded-lg bg-[hsl(var(--primary))] text-white text-sm font-semibold hover:opacity-90 transition-opacity"
            >
              S'inscrire maintenant <ChevronRight size={14} />
            </Link>
          </div>
        ) : (
          <div className="space-y-5">

            {/* ── 1. Registration Confirmation ── */}
            {registration && (
              <section className="bg-white rounded-xl border border-[hsl(var(--border))] shadow-sm overflow-hidden">
                <div className="px-5 py-4 border-b border-[hsl(var(--border))] flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <FileText size={16} className="text-[hsl(var(--primary))]" />
                    <span className="font-semibold text-[hsl(var(--foreground))] text-sm">Confirmation d'inscription</span>
                  </div>
                  {(() => {
                    const cfg = REG_STATUS_CONFIG[registration.registration_status] ?? REG_STATUS_CONFIG.pending;
                    const Icon = cfg.icon;
                    return (
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${cfg.bg} ${cfg.border} ${cfg.text}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
                        <Icon size={11} />
                        {cfg.label}
                      </span>
                    );
                  })()}
                </div>

                <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <InfoRow icon={User} label="Nom complet" value={registration.full_name} />
                  <InfoRow icon={Mail} label="Email" value={registration.email} />
                  {registration.phone && <InfoRow icon={Phone} label="Téléphone" value={registration.phone} />}
                  {registration.date_of_birth && <InfoRow icon={Calendar} label="Date de naissance" value={formatDate(registration.date_of_birth)} />}
                  {registration.belt_grade && <InfoRow icon={Award} label="Grade de ceinture" value={registration.belt_grade} />}
                  {registration.club_name_manual && <InfoRow icon={Building2} label="Club" value={registration.club_name_manual} />}
                  {registration.discipline && <InfoRow icon={Trophy} label="Discipline" value={registration.discipline} />}
                  {registration.category && <InfoRow icon={Tag} label="Catégorie" value={registration.category} />}
                  {registration.weight_class && <InfoRow icon={Weight} label="Classe de poids" value={registration.weight_class} />}
                  <InfoRow icon={Calendar} label="Date d'inscription" value={formatDate(registration.created_at)} />
                </div>

                {registration.review_notes && (
                  <div className="mx-5 mb-5 p-3 rounded-lg bg-blue-50 border border-blue-100 text-xs text-blue-700 flex gap-2">
                    <Info size={13} className="shrink-0 mt-0.5" />
                    <span>{registration.review_notes}</span>
                  </div>
                )}
              </section>
            )}

            {/* ── 2. Approved License ── */}
            {license && (
              <section className="bg-white rounded-xl border border-[hsl(var(--border))] shadow-sm overflow-hidden">
                <div className="px-5 py-4 border-b border-[hsl(var(--border))] flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Shield size={16} className="text-[hsl(var(--secondary))]" />
                    <span className="font-semibold text-[hsl(var(--foreground))] text-sm">Licence TKD Approuvée</span>
                  </div>
                  {(() => {
                    const cfg = LICENSE_STATUS_CONFIG[license.license_status] ?? LICENSE_STATUS_CONFIG.active;
                    return (
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${cfg.bg} ${cfg.border} ${cfg.text}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
                        {cfg.label}
                      </span>
                    );
                  })()}
                </div>

                {/* TKD Code highlight */}
                <div className="px-5 pt-5 pb-3">
                  <div className="rounded-xl bg-gradient-to-br from-[hsl(var(--secondary)/10)] to-[hsl(var(--primary)/8)] border border-[hsl(var(--secondary)/20)] p-4 flex items-center gap-4">
                    <div className="w-12 h-12 rounded-xl bg-[hsl(var(--secondary))] flex items-center justify-center shrink-0">
                      <Hash size={22} className="text-white" />
                    </div>
                    <div>
                      <p className="text-xs text-[hsl(var(--muted-foreground))] font-medium uppercase tracking-wide">Code TKD / N° Licence</p>
                      <p className="text-xl font-bold text-[hsl(var(--foreground))] font-tabular tracking-wider mt-0.5">
                        {license.license_number}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="px-5 pb-5 grid grid-cols-1 sm:grid-cols-2 gap-4 mt-1">
                  {license.discipline && <InfoRow icon={Trophy} label="Discipline" value={license.discipline} />}
                  {license.category && <InfoRow icon={Tag} label="Catégorie" value={license.category} />}
                  {license.belt_grade && <InfoRow icon={Award} label="Grade de ceinture" value={license.belt_grade} />}
                  {license.club_name && <InfoRow icon={Building2} label="Club" value={license.club_name} />}
                  {license.issued_at && <InfoRow icon={Calendar} label="Date d'émission" value={formatDate(license.issued_at)} />}
                  {license.valid_until && (
                    <InfoRow
                      icon={Calendar}
                      label="Valide jusqu'au"
                      value={formatDate(license.valid_until)}
                      highlight={new Date(license.valid_until) < new Date() ? 'expired' : undefined}
                    />
                  )}
                </div>
              </section>
            )}

            {/* ── 3. Competition Entries ── */}
            {entries.length > 0 && (
              <section className="bg-white rounded-xl border border-[hsl(var(--border))] shadow-sm overflow-hidden">
                <div className="px-5 py-4 border-b border-[hsl(var(--border))] flex items-center gap-2">
                  <Trophy size={16} className="text-[hsl(var(--primary))]" />
                  <span className="font-semibold text-[hsl(var(--foreground))] text-sm">
                    Entrées en Compétition
                  </span>
                  <span className="ml-auto text-xs font-semibold text-[hsl(var(--muted-foreground))] bg-[hsl(var(--muted))] px-2 py-0.5 rounded-full">
                    {entries.length}
                  </span>
                </div>

                <div className="divide-y divide-[hsl(var(--border))]">
                  {entries.map(entry => {
                    const entryCfg = ENTRY_STATUS_CONFIG[entry.entry_status] ?? ENTRY_STATUS_CONFIG.pending;
                    const paymentCfg = PAYMENT_STATUS_CONFIG[entry.payment_status] ?? PAYMENT_STATUS_CONFIG.unpaid;
                    const EntryIcon = entryCfg.icon;
                    const PayIcon = paymentCfg.icon;
                    const payMode = entry.payment_mode ? PAYMENT_MODE_LABELS[entry.payment_mode] : null;
                    const PayModeIcon = payMode?.icon ?? Wallet;

                    return (
                      <div key={entry.id} className="p-5 space-y-4">
                        {/* Competition name + type */}
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="font-semibold text-[hsl(var(--foreground))] text-sm leading-tight">
                              {entry.competitions?.name ?? 'Compétition'}
                            </p>
                            <div className="flex items-center gap-2 mt-1 flex-wrap">
                              {entry.competitions?.comp_type && (
                                <span className="text-xs text-[hsl(var(--muted-foreground))] bg-[hsl(var(--muted))] px-2 py-0.5 rounded-full">
                                  {COMP_TYPE_LABELS[entry.competitions.comp_type] ?? entry.competitions.comp_type}
                                </span>
                              )}
                              {entry.competitions?.date_start && (
                                <span className="text-xs text-[hsl(var(--muted-foreground))]">
                                  {formatDate(entry.competitions.date_start)}
                                </span>
                              )}
                              {entry.competitions?.city && (
                                <span className="text-xs text-[hsl(var(--muted-foreground))]">
                                  · {entry.competitions.city}
                                </span>
                              )}
                            </div>
                          </div>
                          {/* Entry status badge */}
                          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border shrink-0 ${entryCfg.bg} ${entryCfg.border} ${entryCfg.text}`}>
                            <EntryIcon size={11} />
                            {entryCfg.label}
                          </span>
                        </div>

                        {/* Details grid */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {entry.category_name && <InfoRow icon={Tag} label="Catégorie / Classe de poids" value={entry.category_name} />}
                          {entry.athlete_license_no && <InfoRow icon={Hash} label="N° Licence" value={entry.athlete_license_no} />}

                          {/* Payment status */}
                          <div className="flex items-start gap-2.5">
                            <div className="w-7 h-7 rounded-lg bg-[hsl(var(--muted))] flex items-center justify-center shrink-0 mt-0.5">
                              <CreditCard size={13} className="text-[hsl(var(--muted-foreground))]" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs text-[hsl(var(--muted-foreground))] font-medium">Statut paiement</p>
                              <span className={`inline-flex items-center gap-1 text-xs font-semibold mt-0.5 ${paymentCfg.text}`}>
                                <PayIcon size={11} />
                                {paymentCfg.label}
                                {entry.entry_fee != null && entry.entry_fee > 0 && (
                                  <span className="text-[hsl(var(--muted-foreground))] font-normal ml-1">
                                    ({formatCurrencyXOF(entry.entry_fee)})
                                  </span>
                                )}
                              </span>
                            </div>
                          </div>

                          {/* Payment mode */}
                          {entry.payment_mode && (
                            <div className="flex items-start gap-2.5">
                              <div className="w-7 h-7 rounded-lg bg-[hsl(var(--muted))] flex items-center justify-center shrink-0 mt-0.5">
                                <PayModeIcon size={13} className="text-[hsl(var(--muted-foreground))]" />
                              </div>
                              <div className="min-w-0">
                                <p className="text-xs text-[hsl(var(--muted-foreground))] font-medium">Mode de paiement</p>
                                <p className="text-sm font-semibold text-[hsl(var(--foreground))] truncate">
                                  {payMode?.label ?? entry.payment_mode}
                                </p>
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Confirmation code */}
                        {entry.confirmation_code && (
                          <div className="rounded-lg bg-emerald-50 border border-emerald-100 p-3 flex items-center gap-3">
                            <BadgeCheck size={18} className="text-emerald-600 shrink-0" />
                            <div>
                              <p className="text-xs text-emerald-600 font-medium">Code de confirmation</p>
                              <p className="text-sm font-bold text-emerald-800 font-tabular tracking-widest">
                                {entry.confirmation_code}
                              </p>
                              {entry.confirmed_at && (
                                <p className="text-xs text-emerald-600 mt-0.5">Confirmé le {formatDate(entry.confirmed_at)}</p>
                              )}
                            </div>
                          </div>
                        )}

                        {/* Rejection reasons */}
                        {entry.rejection_reason && (
                          <div className="rounded-lg bg-red-50 border border-red-100 p-3 flex gap-2 text-xs text-red-700">
                            <XCircle size={13} className="shrink-0 mt-0.5" />
                            <span><strong>Motif de rejet :</strong> {entry.rejection_reason}</span>
                          </div>
                        )}
                        {entry.payment_rejection_reason && (
                          <div className="rounded-lg bg-amber-50 border border-amber-100 p-3 flex gap-2 text-xs text-amber-700">
                            <AlertCircle size={13} className="shrink-0 mt-0.5" />
                            <span><strong>Paiement refusé :</strong> {entry.payment_rejection_reason}</span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* ── CTA: register for competition ── */}
            <div className="flex flex-col sm:flex-row gap-3">
              <Link
                href="/athlete-registration-portal"
                className="flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[hsl(var(--primary))] text-white text-sm font-semibold hover:opacity-90 transition-opacity"
              >
                <Trophy size={15} />
                S'inscrire à une compétition
                <ChevronRight size={14} />
              </Link>
              <Link
                href="/athlete-license-renewal"
                className="flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-[hsl(var(--border))] bg-white text-sm font-semibold text-[hsl(var(--foreground))] hover:bg-[hsl(var(--muted))] transition-colors"
              >
                <Shield size={15} />
                Renouveler ma licence
              </Link>
            </div>

          </div>
        )}
      </div>
    </div>
  );
}

// ─── InfoRow sub-component ────────────────────────────────────────────────────

interface InfoRowProps {
  icon: React.ElementType;
  label: string;
  value: string;
  highlight?: 'expired';
}

function InfoRow({ icon: Icon, label, value, highlight }: InfoRowProps) {
  return (
    <div className="flex items-start gap-2.5">
      <div className="w-7 h-7 rounded-lg bg-[hsl(var(--muted))] flex items-center justify-center shrink-0 mt-0.5">
        <Icon size={13} className="text-[hsl(var(--muted-foreground))]" />
      </div>
      <div className="min-w-0">
        <p className="text-xs text-[hsl(var(--muted-foreground))] font-medium">{label}</p>
        <p className={`text-sm font-semibold truncate ${highlight === 'expired' ? 'text-red-600' : 'text-[hsl(var(--foreground))]'}`}>
          {value}
        </p>
      </div>
    </div>
  );
}
