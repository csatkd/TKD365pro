'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import TopBar from '@/components/TopBar';
import { useAuth } from '@/contexts/AuthContext';
import { Form } from '@/components/ui/form';
import { createClient } from '@/lib/supabase/client';
import { Building2, CalendarDays, Check, ChevronDown, CircleAlert, ExternalLink, FileText, Handshake, LoaderCircle, LockKeyhole, Pencil, Plus, Search, ShieldCheck, X } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { formatCurrencyXOF, formatDateCI } from '@/lib/countryProfile';

type Category = 'institution' | 'entreprise' | 'media' | 'sponsor' | 'autre';
type PartnerStatus = 'prospect' | 'active' | 'inactive' | 'archived';
type SupportType = 'cash' | 'in_kind' | 'services' | 'mixed';
type AgreementStatus = 'draft' | 'active' | 'completed' | 'cancelled';
type AgreementExpiryFilter = 'all' | 'ending_soon' | 'expired';

interface Partner {
  id: string;
  organization_name: string;
  category: Category;
  contact_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  website_url: string | null;
  logo_url: string | null;
  status: PartnerStatus;
  show_on_public_page: boolean;
  public_sort_order: number;
  last_contact_date: string | null;
  notes: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

interface Agreement {
  id: string;
  partner_id: string;
  title: string;
  support_type: SupportType;
  amount_fcfa: number | string | null;
  support_description: string | null;
  starts_on: string | null;
  ends_on: string | null;
  status: AgreementStatus;
  notes: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

type PartnerDraft = Omit<Partner, 'id' | 'created_by' | 'updated_by' | 'created_at' | 'updated_at'>;
type AgreementDraft = Omit<Agreement, 'id' | 'partner_id' | 'created_by' | 'updated_by' | 'created_at' | 'updated_at'>;

const categories: { value: Category; label: string }[] = [
  { value: 'institution', label: 'Institution' },
  { value: 'entreprise', label: 'Entreprise' },
  { value: 'media', label: 'Média' },
  { value: 'sponsor', label: 'Sponsor' },
  { value: 'autre', label: 'Autre' },
];
const partnerStatuses: { value: PartnerStatus; label: string }[] = [
  { value: 'prospect', label: 'Prospect' },
  { value: 'active', label: 'Actif' },
  { value: 'inactive', label: 'Inactif' },
  { value: 'archived', label: 'Archivé' },
];
const supportTypes: { value: SupportType; label: string }[] = [
  { value: 'cash', label: 'Numéraire' },
  { value: 'in_kind', label: 'En nature' },
  { value: 'services', label: 'Services' },
  { value: 'mixed', label: 'Mixte' },
];
const agreementStatuses: { value: AgreementStatus; label: string }[] = [
  { value: 'draft', label: 'Brouillon' },
  { value: 'active', label: 'Actif' },
  { value: 'completed', label: 'Terminé' },
  { value: 'cancelled', label: 'Annulé' },
];
const partnerStatusStyle: Record<PartnerStatus, string> = {
  prospect: 'bg-amber-50 text-amber-800 ring-amber-200',
  active: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  inactive: 'bg-slate-100 text-slate-600 ring-slate-200',
  archived: 'bg-stone-100 text-stone-500 ring-stone-200',
};
const agreementStatusStyle: Record<AgreementStatus, string> = {
  draft: 'bg-amber-50 text-amber-800',
  active: 'bg-emerald-50 text-emerald-800',
  completed: 'bg-slate-100 text-slate-600',
  cancelled: 'bg-rose-50 text-rose-700',
};
const inputClass = 'mt-1.5 w-full rounded-xl border border-[#d9e1e0] bg-white px-3.5 py-2.5 text-sm text-[#253b42] outline-none transition focus:border-[#c6603b] focus:ring-2 focus:ring-[#c6603b]/15';

const blankPartner = (): PartnerDraft => ({
  organization_name: '', category: 'institution', contact_name: '', contact_email: '', contact_phone: '',
  website_url: '', logo_url: '', status: 'prospect', show_on_public_page: false, public_sort_order: 0,
  last_contact_date: '', notes: '',
});
const blankAgreement = (): AgreementDraft => ({
  title: '', support_type: 'cash', amount_fcfa: null, support_description: '',
  starts_on: '', ends_on: '', status: 'draft', notes: '',
});
const clean = (value: string | null | undefined) => value?.trim() || null;
const urlIsValid = (value: string) => {
  if (!value.trim()) return true;
  try { return ['http:', 'https:'].includes(new URL(value).protocol); } catch { return false; }
};
const dateLabel = (value: string | null) => value ? formatDateCI(`${value}T00:00:00Z`, { day: '2-digit', month: 'short', year: 'numeric' }) : 'Non renseignée';
const moneyLabel = (value: number | string | null) => value == null ? null : formatCurrencyXOF(value);
const categoryLabel = (value: Category) => categories.find((item) => item.value === value)?.label ?? value;
const statusLabel = (value: PartnerStatus) => partnerStatuses.find((item) => item.value === value)?.label ?? value;
const supportLabel = (value: SupportType) => supportTypes.find((item) => item.value === value)?.label ?? value;

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return <label className="block text-sm font-semibold text-[#40565b]">{label}{children}{hint && <span className="mt-1 block text-xs font-normal text-[#819092]">{hint}</span>}</label>;
}

function FormModal({ title, eyebrow, onClose, children }: { title: string; eyebrow: string; onClose: () => void; children: React.ReactNode }) {
  return <div className="fixed inset-0 z-[100] flex items-end justify-center bg-[#152b31]/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-5" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-label={title} className="max-h-[94dvh] w-full max-w-2xl overflow-y-auto rounded-t-[26px] border border-[#dce4e1] bg-[#fbfcfa] shadow-[0_28px_90px_rgba(18,43,48,.22)] sm:rounded-[26px]">
      <header className="sticky top-0 z-10 flex items-start justify-between border-b border-[#e6ece9] bg-[#fbfcfa]/95 px-5 py-4 backdrop-blur sm:px-7">
        <div><p className="text-[11px] font-bold uppercase tracking-[.18em] text-[#bd6040]">{eyebrow}</p><h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#19363d]">{title}</h2></div>
         <button type="button" aria-label="Fermer" data-testid="button-close-dialog" onClick={onClose} className="rounded-xl p-2 text-[#6f8385] transition hover:bg-[#edf2ef] hover:text-[#19363d]"><X size={19} /></button>
      </header>
      {children}
    </section>
  </div>;
}

export default function FederationPartnersPage() {
  const { profile, loading: authLoading } = useAuth();
  const supabase = useMemo(() => createClient(), []);
  const isAllowed = profile?.isActive === true && (profile.role === 'federation' || profile.isSuperAdmin === true);
  const profileId = profile?.id ?? null;
  const currentUserId = useRef(profileId);
  currentUserId.current = profileId;
  const [partners, setPartners] = useState<Partner[]>([]);
  const [agreements, setAgreements] = useState<Agreement[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | PartnerStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | Category>('all');
  const [agreementExpiryFilter, setAgreementExpiryFilter] = useState<AgreementExpiryFilter>('all');
  const [modal, setModal] = useState<'partner' | 'agreement' | null>(null);
  const [editingPartner, setEditingPartner] = useState<Partner | null>(null);
  const [editingAgreement, setEditingAgreement] = useState<Agreement | null>(null);
  const partnerForm = useForm<PartnerDraft>({ defaultValues: blankPartner() });
  const agreementForm = useForm<AgreementDraft>({ defaultValues: blankAgreement() });
  const partnerDraft = partnerForm.watch();
  const agreementDraft = agreementForm.watch();
  const partnerStatusField = partnerForm.register('status');
  const agreementSupportField = agreementForm.register('support_type');
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');

  const loadData = useCallback(async (quiet = false) => {
    const requestedUserId = profileId;
    if (!isAllowed || !requestedUserId) return;
    if (quiet) setRefreshing(true); else setLoading(true);
    setLoadError('');
    try {
      const [partnerResult, agreementResult] = await Promise.all([
        supabase.from('federation_partners').select('*').order('updated_at', { ascending: false }),
        supabase.from('federation_partner_agreements').select('*').order('starts_on', { ascending: false }),
      ]);
      if (requestedUserId !== currentUserId.current) return;
      const error = partnerResult.error || agreementResult.error;
      if (error) {
        setLoadError(error.message);
        setPartners([]);
        setAgreements([]);
      } else {
        const partnerRows = (partnerResult.data ?? []) as Partner[];
        setPartners(partnerRows);
        setAgreements((agreementResult.data ?? []) as Agreement[]);
        setSelectedId((current) => current && partnerRows.some((partner) => partner.id === current) ? current : partnerRows[0]?.id ?? null);
      }
    } catch (error) {
      if (requestedUserId !== currentUserId.current) return;
      setLoadError(error instanceof Error ? error.message : 'La connexion à Supabase a échoué.');
      setPartners([]);
      setAgreements([]);
    } finally {
      if (requestedUserId === currentUserId.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [isAllowed, profileId, supabase]);

  useEffect(() => {
    setPartners([]);
    setAgreements([]);
    setSelectedId(null);
    setLoadError('');
    setActionError('');
    setLoading(true);
  }, [profileId]);
  useEffect(() => { void loadData(); }, [loadData]);
  useEffect(() => {
    const refreshIfVisible = () => {
      if (document.visibilityState === 'visible') void loadData(true);
    };
    window.addEventListener('focus', refreshIfVisible);
    document.addEventListener('visibilitychange', refreshIfVisible);
    return () => {
      window.removeEventListener('focus', refreshIfVisible);
      document.removeEventListener('visibilitychange', refreshIfVisible);
    };
  }, [loadData]);
  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => setNotice(''), 3600);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const today = new Date().toISOString().slice(0, 10);
  const endingSoonThrough = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const filteredPartners = useMemo(() => partners.filter((partner) => {
    const searchText = `${partner.organization_name} ${partner.contact_name ?? ''} ${partner.contact_email ?? ''}`.toLocaleLowerCase('fr');
    const activeAgreements = agreements.filter((agreement) => agreement.partner_id === partner.id && agreement.status === 'active');
    const matchesExpiry = agreementExpiryFilter === 'all' ||
      (agreementExpiryFilter === 'expired' && activeAgreements.some((agreement) => agreement.ends_on && agreement.ends_on < today)) ||
      (agreementExpiryFilter === 'ending_soon' && activeAgreements.some((agreement) => agreement.ends_on && agreement.ends_on >= today && agreement.ends_on <= endingSoonThrough));
    return (!query || searchText.includes(query.toLocaleLowerCase('fr'))) &&
      (statusFilter === 'all' || partner.status === statusFilter) &&
      (categoryFilter === 'all' || partner.category === categoryFilter) &&
      matchesExpiry;
  }), [partners, agreements, query, statusFilter, categoryFilter, agreementExpiryFilter, today, endingSoonThrough]);
  const selected = filteredPartners.find((partner) => partner.id === selectedId) ?? filteredPartners[0] ?? null;
  const selectedAgreements = agreements.filter((agreement) => agreement.partner_id === selected?.id);
  const activeCount = partners.filter((partner) => partner.status === 'active').length;
  const publicCount = partners.filter((partner) => partner.status === 'active' && partner.show_on_public_page).length;
  useEffect(() => {
    if (filteredPartners.length && !filteredPartners.some((partner) => partner.id === selectedId)) {
      setSelectedId(filteredPartners[0].id);
    }
  }, [filteredPartners, selectedId]);

  const openPartner = (partner?: Partner) => {
    setEditingPartner(partner ?? null);
    partnerForm.reset(partner ? {
      organization_name: partner.organization_name, category: partner.category, contact_name: partner.contact_name ?? '',
      contact_email: partner.contact_email ?? '', contact_phone: partner.contact_phone ?? '', website_url: partner.website_url ?? '',
      logo_url: partner.logo_url ?? '', status: partner.status, show_on_public_page: partner.show_on_public_page,
      public_sort_order: partner.public_sort_order, last_contact_date: partner.last_contact_date ?? '', notes: partner.notes ?? '',
    } : blankPartner());
    setFormError('');
    setModal('partner');
  };
  const openAgreement = (agreement?: Agreement) => {
    setEditingAgreement(agreement ?? null);
    agreementForm.reset(agreement ? {
      title: agreement.title, support_type: agreement.support_type, amount_fcfa: agreement.amount_fcfa,
      support_description: agreement.support_description ?? '', starts_on: agreement.starts_on ?? '',
      ends_on: agreement.ends_on ?? '', status: agreement.status, notes: agreement.notes ?? '',
    } : blankAgreement());
    setFormError('');
    setModal('agreement');
  };

  const savePartner = async (values: PartnerDraft) => {
    setFormError('');
    setActionError('');
    const name = values.organization_name.trim();
    if (name.length < 2 || name.length > 180) return setFormError('Le nom doit contenir entre 2 et 180 caractères.');
    if (values.contact_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.contact_email.trim())) return setFormError('Adresse e-mail invalide.');
    if (!urlIsValid(values.website_url ?? '') || !urlIsValid(values.logo_url ?? '')) return setFormError('Les adresses web doivent commencer par http:// ou https://.');
    const payload = {
      organization_name: name, category: values.category,
      contact_name: clean(values.contact_name), contact_email: clean(values.contact_email),
      contact_phone: clean(values.contact_phone), website_url: clean(values.website_url),
      logo_url: clean(values.logo_url), status: values.status,
      show_on_public_page: values.show_on_public_page && values.status === 'active',
      public_sort_order: Math.trunc(Number(values.public_sort_order) || 0),
      last_contact_date: clean(values.last_contact_date), notes: clean(values.notes),
    };
    setSaving(true);
    try {
      const result = editingPartner
        ? await supabase.from('federation_partners').update(payload).eq('id', editingPartner.id)
        : await supabase.from('federation_partners').insert(payload);
      if (result.error) return setFormError(result.error.message);
      setModal(null);
      setNotice(editingPartner ? 'Profil partenaire mis à jour.' : 'Profil partenaire créé.');
      await loadData(true);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Enregistrement impossible. Réessayez.');
    } finally {
      setSaving(false);
    }
  };

  const saveAgreement = async (values: AgreementDraft) => {
    setFormError('');
    setActionError('');
    if (!selected?.id) return setFormError('Sélectionnez un partenaire avant d’ajouter un accord.');
    if (values.title.trim().length < 2 || values.title.trim().length > 180) return setFormError('Le titre doit contenir entre 2 et 180 caractères.');
    if (values.starts_on && values.ends_on && values.ends_on < values.starts_on) return setFormError('La date de fin doit être postérieure à la date de début.');
    const description = clean(values.support_description);
    const cash = values.support_type === 'cash' || values.support_type === 'mixed';
    const amount = values.amount_fcfa == null ? null : Number(values.amount_fcfa);
    if (cash && (amount == null || !Number.isFinite(amount) || !Number.isInteger(amount) || amount < 0)) return setFormError('Indiquez un montant entier positif ou nul en FCFA, sans décimales.');
    if (values.support_type !== 'cash' && !description) return setFormError('Décrivez le soutien en nature ou le service.');
    if (values.support_type === 'mixed' && !description) return setFormError('Décrivez la part non monétaire du soutien mixte.');
    const payload = {
      partner_id: selected.id, title: values.title.trim(), support_type: values.support_type,
      amount_fcfa: cash ? amount : null,
      support_description: description, starts_on: clean(values.starts_on), ends_on: clean(values.ends_on),
      status: values.status, notes: clean(values.notes),
    };
    setSaving(true);
    try {
      const result = editingAgreement
        ? await supabase.from('federation_partner_agreements').update(payload).eq('id', editingAgreement.id)
        : await supabase.from('federation_partner_agreements').insert(payload);
      if (result.error) return setFormError(result.error.message);
      setModal(null);
      setNotice(editingAgreement ? 'Accord mis à jour.' : 'Accord ajouté.');
      await loadData(true);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Enregistrement impossible. Réessayez.');
    } finally {
      setSaving(false);
    }
  };

  const archivePartner = async (partner: Partner) => {
    if (partner.status === 'archived' || !window.confirm(`Archiver le profil de « ${partner.organization_name} » ?`)) return;
    setActionError('');
    try {
      const { error } = await supabase.from('federation_partners').update({ status: 'archived', show_on_public_page: false }).eq('id', partner.id);
      if (error) setActionError(error.message);
      else { setNotice('Profil archivé. Aucune donnée n’a été supprimée.'); await loadData(true); }
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Archivage impossible. Réessayez.');
    }
  };

  if (authLoading) return <div className="min-h-[100dvh] bg-[#f2f5f2]"><TopBar /><div className="mx-auto max-w-6xl px-4 py-10"><div className="h-9 w-52 animate-pulse rounded-lg bg-[#dce5df]" /><div className="mt-7 h-52 animate-pulse rounded-3xl bg-[#e4ebe6]" /></div></div>;
  if (!isAllowed) return <main className="min-h-[100dvh] bg-[#f2f5f2]"><TopBar /><div className="mx-auto max-w-xl px-5 py-24 text-center"><div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[#e6ece8] text-[#476369]"><LockKeyhole /></div><h1 className="mt-5 font-display text-3xl font-bold text-[#19363d]">Accès réservé</h1><p className="mt-2 text-sm leading-6 text-[#687b7d]">Cet espace est accessible uniquement aux profils fédéraux autorisés.</p></div></main>;

  return <div className="min-h-[100dvh] bg-[#f2f5f2] text-[#19363d]">
    <TopBar />
    <main className="mx-auto max-w-[1480px] px-4 pb-12 pt-5 sm:px-6 lg:px-9">
      <div className="mb-5 flex items-center gap-2 text-xs font-semibold text-[#708486]"><span>Fédération</span><span className="text-[#bd6040]">/</span><span className="text-[#29484d]">Partenaires</span></div>
      <header className="relative isolate overflow-hidden rounded-[26px] bg-[#19383d] px-5 py-6 text-[#f7f7ef] shadow-[0_16px_36px_rgba(30,64,65,.14)] sm:px-8 sm:py-8">
        <div className="pointer-events-none absolute -right-12 -top-28 -z-10 h-72 w-72 rounded-full border-[1px] border-white/10" />
        <div className="pointer-events-none absolute -right-1 -top-16 -z-10 h-56 w-56 rounded-full border-[1px] border-white/10" />
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div className="max-w-2xl">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[.07] px-3 py-1.5 text-xs font-medium text-[#d5e0dc]"><ShieldCheck size={14} className="text-[#d88762]" />Espace fédéral · accès confidentiel</div>
            <h1 className="font-display text-[2rem] font-bold leading-tight tracking-[-.04em] sm:text-[2.7rem]">Partenaires fédéraux</h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-[#c0ceca]">Retrouvez les organisations, leurs contacts et le suivi des accords au même endroit.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
             <button type="button" data-testid="button-refresh-partners" onClick={() => void loadData(true)} disabled={refreshing} className="inline-flex h-11 items-center gap-2 rounded-xl border border-white/20 px-4 text-sm font-semibold text-white transition hover:bg-white/10 disabled:opacity-60"><LoaderCircle size={15} className={refreshing ? 'animate-spin' : ''} />Actualiser</button>
             <button type="button" data-testid="button-new-partner" onClick={() => openPartner()} className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#cf704a] px-4 text-sm font-bold text-white shadow-sm transition hover:bg-[#dd805b] active:scale-[.98]"><Plus size={16} />Nouveau partenaire</button>
          </div>
        </div>
        <div className="mt-7 grid max-w-[760px] grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-white/10 bg-white/[.06] px-4 py-3"><p className="text-xs text-[#b6c7c1]">Dossiers suivis</p><p className="mt-1 font-mono text-2xl font-semibold tabular-nums">{loading ? '—' : partners.length}</p></div>
          <div className="rounded-2xl border border-white/10 bg-white/[.06] px-4 py-3"><p className="text-xs text-[#b6c7c1]">Partenaires actifs</p><p className="mt-1 font-mono text-2xl font-semibold tabular-nums">{loading ? '—' : activeCount}</p></div>
          <div className="col-span-2 rounded-2xl border border-white/10 bg-white/[.06] px-4 py-3 sm:col-span-1"><p className="text-xs text-[#b6c7c1]">Visibles publiquement</p><p className="mt-1 font-mono text-2xl font-semibold tabular-nums">{loading ? '—' : publicCount}</p></div>
        </div>
      </header>

      {notice && <div role="status" data-testid="status-partner-action-success" className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800"><Check size={16} />{notice}</div>}
      {actionError && <div role="alert" data-testid="alert-partner-action-error" className="mt-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"><CircleAlert size={16} />{actionError}</div>}
       {loadError && <div role="alert" data-testid="alert-partner-load-error" className="mt-4 flex items-start gap-3 rounded-2xl border border-[#eac8b6] bg-[#fff6ef] p-4 text-sm text-[#77482f]"><CircleAlert className="mt-0.5 shrink-0" size={18} /><div className="min-w-0 flex-1"><p className="font-bold">Impossible de charger l’annuaire</p><p className="mt-1 break-words">{loadError}</p><p className="mt-2 text-xs leading-5">Vérifiez que la migration <code className="rounded bg-white/70 px-1">20261225_federation_partner_directory.sql</code> a été appliquée et que les politiques RLS sont actives. Cette interface ne l’applique pas.</p></div><button type="button" data-testid="button-retry-partner-load" aria-label="Réessayer" onClick={() => void loadData()} className="rounded-lg px-3 py-1.5 font-semibold hover:bg-[#f8e8dc]">Réessayer</button></div>}

      <section className="mt-5 overflow-hidden rounded-[24px] border border-[#dfe7e2] bg-[#fbfcfa] shadow-[0_8px_25px_rgba(31,62,63,.04)]">
        <div className="border-b border-[#e6ece8] p-4 sm:p-5">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <div><h2 className="font-display text-xl font-bold tracking-tight">Répertoire</h2><p className="mt-1 text-xs text-[#809091]">{loading ? 'Chargement des dossiers…' : `${filteredPartners.length} résultat${filteredPartners.length > 1 ? 's' : ''} sur ${partners.length}`}</p></div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <label className="relative block sm:min-w-[245px]"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8a9a98]" /><input aria-label="Rechercher un partenaire" data-testid="input-partner-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nom, contact ou e-mail" className="h-10 w-full rounded-xl border border-[#dfe6e2] bg-white pl-9 pr-3 text-sm outline-none transition focus:border-[#c6603b] focus:ring-2 focus:ring-[#c6603b]/10" /></label>
              <label className="relative"><span className="sr-only">Filtrer par statut</span><select data-testid="filter-partner-status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as 'all' | PartnerStatus)} className="h-10 w-full appearance-none rounded-xl border border-[#dfe6e2] bg-white pl-3 pr-9 text-sm text-[#52696d] outline-none focus:border-[#c6603b] sm:min-w-[145px]"><option value="all">Tous les statuts</option>{partnerStatuses.map((status) => <option key={status.value} value={status.value}>{status.label}</option>)}</select><ChevronDown size={14} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[#819294]" /></label>
               <label className="relative"><span className="sr-only">Filtrer par catégorie</span><select data-testid="filter-partner-category" value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value as 'all' | Category)} className="h-10 w-full appearance-none rounded-xl border border-[#dfe6e2] bg-white pl-3 pr-9 text-sm text-[#52696d] outline-none focus:border-[#c6603b] sm:min-w-[150px]"><option value="all">Toutes catégories</option>{categories.map((category) => <option key={category.value} value={category.value}>{category.label}</option>)}</select><ChevronDown size={14} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[#819294]" /></label>
               <label className="relative"><span className="sr-only">Filtrer par échéance d’accord</span><select data-testid="filter-partner-agreement-expiry" value={agreementExpiryFilter} onChange={(event) => setAgreementExpiryFilter(event.target.value as AgreementExpiryFilter)} className="h-10 w-full appearance-none rounded-xl border border-[#dfe6e2] bg-white pl-3 pr-9 text-sm text-[#52696d] outline-none focus:border-[#c6603b] sm:min-w-[155px]"><option value="all">Toutes échéances</option><option value="ending_soon">À échéance sous 30 jours</option><option value="expired">Échues</option></select><ChevronDown size={14} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[#819294]" /></label>
            </div>
          </div>
        </div>
        {loading ? <div className="grid gap-4 p-4 md:grid-cols-[.9fr_1.1fr] sm:p-5"><div className="space-y-2">{[1, 2, 3, 4].map((item) => <div key={item} className="h-[74px] animate-pulse rounded-2xl bg-[#edf2ee]" />)}</div><div className="hidden h-[290px] animate-pulse rounded-2xl bg-[#edf2ee] md:block" /></div>
          : loadError ? <div className="p-10 text-center text-sm text-[#809091]">Les données seront affichées une fois la connexion rétablie.</div>
             : partners.length === 0 ? <div className="px-6 py-16 text-center" data-testid="empty-federation-partners"><div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[#edf2ee] text-[#718786]"><Handshake size={23} /></div><h3 className="mt-4 font-display text-xl font-bold">Aucun dossier pour le moment</h3><p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-[#7d8c8b]">Ajoutez un profil partenaire pour centraliser ses coordonnées et ses accords.</p><button type="button" data-testid="button-create-partner-empty" onClick={() => openPartner()} className="mt-5 inline-flex h-10 items-center gap-2 rounded-xl bg-[#19383d] px-4 text-sm font-bold text-white transition hover:bg-[#27545a]"><Plus size={15} />Créer un profil</button></div>
               : filteredPartners.length === 0 ? <div className="px-6 py-14 text-center" data-testid="empty-filtered-federation-partners"><p className="font-semibold text-[#496166]">Aucun résultat ne correspond aux filtres.</p><button type="button" data-testid="button-reset-partner-filters" onClick={() => { setQuery(''); setStatusFilter('all'); setCategoryFilter('all'); setAgreementExpiryFilter('all'); }} className="mt-3 text-sm font-semibold text-[#bc5d3d] hover:underline">Effacer les filtres</button></div>
                : <div className="grid min-h-[460px] md:grid-cols-[minmax(300px,.84fr)_minmax(0,1.16fr)]">
                  <div className="border-b border-[#e6ece8] p-3 md:border-b-0 md:border-r sm:p-4">
                    <div className="flex items-center justify-between px-2 py-1.5 text-[10px] font-bold uppercase tracking-[.16em] text-[#91a09e]"><span>Organisation</span><span>Statut</span></div>
                    <div className="mt-1 space-y-1">
                       {filteredPartners.map((partner) => <button type="button" key={partner.id} data-testid={`button-select-partner-${partner.id}`} onClick={() => setSelectedId(partner.id)} className={`group flex min-h-[70px] w-full items-center gap-3 rounded-2xl border px-3 py-2.5 text-left transition ${selected?.id === partner.id ? 'border-[#cf704a]/35 bg-[#fff8f3] shadow-[inset_3px_0_0_#cf704a]' : 'border-transparent hover:border-[#e4ebe6] hover:bg-[#f7f9f6]'}`}>
                        <div className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-xl border border-[#e3e9e5] bg-white text-[#718786]">{partner.logo_url ? <img src={partner.logo_url} alt="" className="h-full w-full object-contain p-1" /> : <Building2 size={17} />}</div>
                         <div className="min-w-0 flex-1"><p data-testid={`text-partner-name-${partner.id}`} className="truncate text-sm font-bold text-[#274349]">{partner.organization_name}</p><p className="mt-1 text-xs text-[#849391]">{categoryLabel(partner.category)}</p></div>
                         <span data-testid={`status-partner-${partner.id}`} className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-bold ring-1 ring-inset ${partnerStatusStyle[partner.status]}`}>{statusLabel(partner.status)}</span>
                      </button>)}
                    </div>
                  </div>
                  {selected ? <article data-testid={`detail-partner-${selected.id}`} className="min-w-0 p-4 sm:p-6">
                    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                      <div className="flex min-w-0 items-start gap-4">
                        <div className="grid h-[62px] w-[62px] shrink-0 place-items-center overflow-hidden rounded-[18px] border border-[#e1e8e3] bg-white text-[#809390] shadow-sm">{selected.logo_url ? <img src={selected.logo_url} alt={`Logo de ${selected.organization_name}`} className="h-full w-full object-contain p-2" /> : <Building2 size={23} />}</div>
                        <div className="min-w-0 pt-1"><div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-[#edf2ef] px-2.5 py-1 text-[11px] font-semibold text-[#607577]">{categoryLabel(selected.category)}</span><span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 ring-inset ${partnerStatusStyle[selected.status]}`}>{statusLabel(selected.status)}</span></div><h2 className="mt-2 break-words font-display text-2xl font-bold leading-tight tracking-[-.03em]">{selected.organization_name}</h2></div>
                      </div>
                       <div className="flex shrink-0 gap-2">
                         <button type="button" data-testid={`button-edit-partner-${selected.id}`} onClick={() => openPartner(selected)} className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#dce5df] px-3 text-xs font-bold text-[#50686a] transition hover:bg-[#f1f5f1]"><Pencil size={13} />Modifier</button>
                         {selected.status !== 'archived' && <button type="button" data-testid={`button-archive-partner-${selected.id}`} onClick={() => void archivePartner(selected)} className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#ead6cc] px-3 text-xs font-bold text-[#a65438] transition hover:bg-[#fff4ee]">Archiver</button>}
                      </div>
                    </div>
                    <div className="mt-5 grid gap-x-5 gap-y-4 rounded-2xl border border-[#e7ece8] bg-white p-4 sm:grid-cols-2">
                      <div><p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#9aa6a3]">Contact</p><p className="mt-1.5 text-sm font-semibold text-[#3c5559]">{selected.contact_name || 'Non renseigné'}</p></div>
                      <div><p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#9aa6a3]">Dernier contact</p><p className="mt-1.5 inline-flex items-center gap-1.5 text-sm font-semibold text-[#3c5559]"><CalendarDays size={14} className="text-[#b36a4c]" />{dateLabel(selected.last_contact_date)}</p></div>
                      <div className="min-w-0"><p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#9aa6a3]">E-mail</p>{selected.contact_email ? <a className="mt-1.5 block break-all text-sm font-medium text-[#b75f40] hover:underline" href={`mailto:${selected.contact_email}`}>{selected.contact_email}</a> : <p className="mt-1.5 text-sm text-[#738585]">Non renseigné</p>}</div>
                      <div><p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#9aa6a3]">Téléphone</p>{selected.contact_phone ? <a className="mt-1.5 block text-sm font-medium text-[#3c5559] hover:underline" href={`tel:${selected.contact_phone}`}>{selected.contact_phone}</a> : <p className="mt-1.5 text-sm text-[#738585]">Non renseigné</p>}</div>
                      <div className="sm:col-span-2"><p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#9aa6a3]">Site web</p>{selected.website_url ? <a href={selected.website_url} target="_blank" rel="noreferrer" className="mt-1.5 inline-flex max-w-full items-center gap-1.5 break-all text-sm font-medium text-[#b75f40] hover:underline"><span className="truncate">{selected.website_url}</span><ExternalLink size={13} className="shrink-0" /></a> : <p className="mt-1.5 text-sm text-[#738585]">Non renseigné</p>}</div>
                    </div>
                    {selected.notes && <div className="mt-4 rounded-2xl border border-[#e7ece8] bg-[#f7f9f6] p-4"><p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#9aa6a3]">Notes internes</p><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[#52696d]">{selected.notes}</p></div>}
                    <section className="mt-6">
                       <div className="flex items-center justify-between gap-3"><div><h3 className="font-display text-lg font-bold">Accords</h3><p className="mt-0.5 text-xs text-[#849391]">Suivi des engagements et périodes associés à ce partenaire.</p></div><button type="button" data-testid="button-add-partner-agreement" onClick={() => openAgreement()} className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-[#19383d] px-3 text-xs font-bold text-white transition hover:bg-[#27545a]"><Plus size={14} />Ajouter</button></div>
                       {selectedAgreements.length ? <div className="mt-3 space-y-2">{selectedAgreements.map((agreement) => <div key={agreement.id} data-testid={`card-partner-agreement-${agreement.id}`} className="rounded-2xl border border-[#e5ebe6] bg-white p-4 transition hover:border-[#d4dfd8]">
                         <div className="flex items-start justify-between gap-3"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h4 className="break-words text-sm font-bold text-[#345056]">{agreement.title}</h4><span className={`rounded-full px-2 py-1 text-[10px] font-bold ${agreementStatusStyle[agreement.status]}`}>{agreementStatuses.find((item) => item.value === agreement.status)?.label}</span></div><p className="mt-1.5 text-xs text-[#778987]">{supportLabel(agreement.support_type)}{agreement.starts_on || agreement.ends_on ? ` · ${agreement.starts_on ? dateLabel(agreement.starts_on) : 'Date à définir'} → ${agreement.ends_on ? dateLabel(agreement.ends_on) : 'Sans date de fin'}` : ''}</p>{agreement.support_description && <p className="mt-2 text-xs leading-5 text-[#6c7f7f]">{agreement.support_description}</p>}</div><button type="button" data-testid={`button-edit-partner-agreement-${agreement.id}`} onClick={() => openAgreement(agreement)} aria-label={`Modifier ${agreement.title}`} className="rounded-lg p-2 text-[#81918f] transition hover:bg-[#f0f4f0] hover:text-[#b75f40]"><Pencil size={14} /></button></div>
                         {agreement.amount_fcfa != null && <p data-testid={`amount-agreement-${agreement.id}`} className="mt-3 font-mono text-sm font-semibold tabular-nums text-[#294b4e]">{moneyLabel(agreement.amount_fcfa)}</p>}
                        {agreement.notes && <p className="mt-2 border-t border-[#edf0ed] pt-2 text-xs leading-5 text-[#84918f]">{agreement.notes}</p>}
                      </div>)}</div> : <div className="mt-3 rounded-2xl border border-dashed border-[#d9e3dd] px-4 py-7 text-center"><FileText size={18} className="mx-auto text-[#9aa9a4]" /><p className="mt-2 text-sm font-semibold text-[#667c7d]">Aucun accord enregistré</p><p className="mt-1 text-xs text-[#9aa7a4]">Les accords de ce partenaire apparaîtront ici.</p></div>}
                    </section>
                    <div className="mt-5 flex items-start gap-2 rounded-xl bg-[#f4f7f3] px-3.5 py-3 text-xs leading-5 text-[#758786]"><LockKeyhole size={14} className="mt-0.5 shrink-0 text-[#9d6650]" /><p>Les coordonnées, notes et accords sont réservés à l’espace fédéral. Seuls les logos rendus publics sont visibles sur la page fédérale.</p></div>
                  </article> : <div className="hidden place-items-center text-center text-sm text-[#869592] md:grid">Sélectionnez un dossier pour afficher ses informations.</div>}
                </div>}
      </section>
      <footer className="mt-4 flex items-center gap-2 px-1 text-[11px] text-[#879593]"><LockKeyhole size={12} />Accès contrôlé par le profil fédéral et les politiques RLS Supabase.</footer>
    </main>

    {modal === 'partner' && <FormModal title={editingPartner ? 'Modifier le partenaire' : 'Nouveau partenaire'} eyebrow="Profil partenaire" onClose={() => setModal(null)}>
      <Form {...partnerForm}>
      <form onSubmit={partnerForm.handleSubmit(savePartner)} className="space-y-5 px-5 py-5 sm:px-7">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Organisation *"><input data-testid="input-organization-name" className={inputClass} maxLength={180} required {...partnerForm.register('organization_name')} placeholder="Nom officiel" /></Field>
          <Field label="Catégorie"><select data-testid="select-partner-category" className={inputClass} {...partnerForm.register('category')}>{categories.map((category) => <option key={category.value} value={category.value}>{category.label}</option>)}</select></Field>
          <Field label="Nom du contact"><input data-testid="input-partner-contact-name" className={inputClass} {...partnerForm.register('contact_name')} /></Field>
          <Field label="Statut"><select data-testid="select-partner-status" className={inputClass} {...partnerStatusField} onChange={(event) => { void partnerStatusField.onChange(event); if (event.target.value !== 'active') partnerForm.setValue('show_on_public_page', false, { shouldDirty: true }); }}>{partnerStatuses.map((status) => <option key={status.value} value={status.value}>{status.label}</option>)}</select></Field>
          <Field label="E-mail"><input data-testid="input-partner-contact-email" type="email" className={inputClass} {...partnerForm.register('contact_email')} placeholder="contact@organisation.ci" /></Field>
          <Field label="Téléphone"><input data-testid="input-partner-contact-phone" type="tel" className={inputClass} {...partnerForm.register('contact_phone')} /></Field>
          <Field label="Site web"><input data-testid="input-partner-website" type="url" className={inputClass} {...partnerForm.register('website_url')} placeholder="https://" /></Field>
          <Field label="URL du logo"><input data-testid="input-partner-logo-url" type="url" className={inputClass} {...partnerForm.register('logo_url')} placeholder="https://" /></Field>
          <Field label="Dernier contact"><input data-testid="input-partner-last-contact" type="date" className={inputClass} {...partnerForm.register('last_contact_date')} /></Field>
          <Field label="Ordre public" hint="Utilisé pour ordonner les logos publics."><input data-testid="input-partner-public-order" type="number" step="1" className={inputClass} {...partnerForm.register('public_sort_order', { valueAsNumber: true })} /></Field>
          <div className="sm:col-span-2"><Field label="Notes internes"><textarea data-testid="input-partner-internal-notes" rows={3} className={`${inputClass} resize-y`} {...partnerForm.register('notes')} /></Field></div>
          <label className={`flex items-start gap-3 rounded-2xl border p-4 sm:col-span-2 ${partnerDraft.status === 'active' ? 'border-[#dce6df] bg-[#f4f8f3]' : 'border-[#e6ebe7] bg-[#f5f6f4] opacity-70'}`}>
            <input data-testid="input-partner-public-visibility" type="checkbox" disabled={partnerDraft.status !== 'active'} {...partnerForm.register('show_on_public_page')} className="mt-1 h-4 w-4 accent-[#bd6040]" />
            <span><span className="block text-sm font-bold text-[#345056]">Afficher le logo sur la page fédérale publique</span><span className="mt-1 block text-xs leading-5 text-[#7b8d89]">Visible uniquement si le profil est actif. Aucun contact, note ou accord ne sera exposé.</span></span>
          </label>
        </div>
        {formError && <p role="alert" data-testid="alert-partner-form-error" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800">{formError}</p>}
        <div className="flex flex-col-reverse gap-2 border-t border-[#e7ece8] pt-4 sm:flex-row sm:justify-end"><button type="button" data-testid="button-cancel-partner" onClick={() => setModal(null)} className="h-11 rounded-xl border border-[#dce4df] px-4 text-sm font-semibold text-[#5a7072] hover:bg-[#f2f5f2]">Annuler</button><button type="submit" data-testid="button-save-partner" disabled={saving} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#bd6040] px-5 text-sm font-bold text-white transition hover:bg-[#aa5336] disabled:opacity-60">{saving && <LoaderCircle size={15} className="animate-spin" />}{saving ? 'Enregistrement…' : 'Enregistrer le profil'}</button></div>
      </form>
      </Form>
    </FormModal>}

    {modal === 'agreement' && <FormModal title={editingAgreement ? 'Modifier l’accord' : 'Nouvel accord'} eyebrow={selected?.organization_name ?? 'Accord partenaire'} onClose={() => setModal(null)}>
      <Form {...agreementForm}>
      <form onSubmit={agreementForm.handleSubmit(saveAgreement)} className="space-y-5 px-5 py-5 sm:px-7">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2"><Field label="Titre *"><input data-testid="input-agreement-title" className={inputClass} maxLength={180} required {...agreementForm.register('title')} placeholder="Intitulé de l’accord" /></Field></div>
          <Field label="Type de soutien"><select data-testid="select-agreement-support-type" className={inputClass} {...agreementSupportField}>{supportTypes.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}</select></Field>
          <Field label="Statut"><select data-testid="select-agreement-status" className={inputClass} {...agreementForm.register('status')}>{agreementStatuses.map((status) => <option key={status.value} value={status.value}>{status.label}</option>)}</select></Field>
          {(agreementDraft.support_type === 'cash' || agreementDraft.support_type === 'mixed') && <Field label="Montant (FCFA) *" hint="Saisissez un nombre entier en FCFA, sans décimales."><input data-testid="input-agreement-amount-fcfa" type="number" min="0" step="1" inputMode="numeric" className={inputClass} value={agreementDraft.amount_fcfa ?? ''} onChange={(event) => agreementForm.setValue('amount_fcfa', event.target.value === '' ? null : event.target.value, { shouldDirty: true, shouldTouch: true })} placeholder="Montant entier" /></Field>}
          <Field label={agreementDraft.support_type === 'cash' ? 'Description du soutien' : 'Description du soutien *'}><input data-testid="input-agreement-support-description" className={inputClass} {...agreementForm.register('support_description')} placeholder="Détail du soutien" /></Field>
          <Field label="Date de début"><input data-testid="input-agreement-start-date" type="date" className={inputClass} {...agreementForm.register('starts_on')} /></Field>
          <Field label="Date de fin"><input data-testid="input-agreement-end-date" type="date" className={inputClass} {...agreementForm.register('ends_on')} /></Field>
          <div className="sm:col-span-2"><Field label="Notes"><textarea data-testid="input-agreement-notes" rows={3} className={`${inputClass} resize-y`} {...agreementForm.register('notes')} /></Field></div>
        </div>
        {formError && <p role="alert" data-testid="alert-agreement-form-error" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800">{formError}</p>}
        <div className="flex flex-col-reverse gap-2 border-t border-[#e7ece8] pt-4 sm:flex-row sm:justify-end"><button type="button" data-testid="button-cancel-agreement" onClick={() => setModal(null)} className="h-11 rounded-xl border border-[#dce4df] px-4 text-sm font-semibold text-[#5a7072] hover:bg-[#f2f5f2]">Annuler</button><button type="submit" data-testid="button-save-agreement" disabled={saving} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#19383d] px-5 text-sm font-bold text-white transition hover:bg-[#27545a] disabled:opacity-60">{saving && <LoaderCircle size={15} className="animate-spin" />}{saving ? 'Enregistrement…' : 'Enregistrer l’accord'}</button></div>
      </form>
      </Form>
    </FormModal>}
  </div>;
}
