'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { createClient } from '@/lib/supabase/client';
import { Form } from '@/components/ui/form';
import { Archive, Check, ExternalLink, Handshake, Loader2, Pencil, Plus, RotateCcw, Save, X } from 'lucide-react';

export type SponsorEventType = 'competition' | 'activity';

type SponsorStatus = 'prospect' | 'agreed' | 'active' | 'completed' | 'archived';
type RecognitionLevel = 'partenaire' | 'bronze' | 'argent' | 'or' | 'principal';
type SupportType = 'cash' | 'in_kind' | 'services' | 'mixed';

interface EventSponsor {
  id: string;
  organization_name: string;
  public_name: string | null;
  recognition_level: RecognitionLevel;
  support_type: SupportType;
  promised_cash_fcfa: number;
  received_cash_fcfa: number;
  promised_in_kind: string | null;
  received_in_kind: string | null;
  contact_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  website_url: string | null;
  logo_url: string | null;
  status: SponsorStatus;
  show_public: boolean;
  starts_on: string | null;
  ends_on: string | null;
  internal_notes: string | null;
  sort_order: number;
}

interface SponsorDeliverable {
  id: string;
  sponsor_id: string;
  title: string;
  due_on: string | null;
  status: 'planned' | 'in_progress' | 'done' | 'cancelled';
}

interface SponsorDraft {
  organization_name: string;
  public_name: string;
  recognition_level: RecognitionLevel;
  support_type: SupportType;
  promised_cash_fcfa: string;
  received_cash_fcfa: string;
  promised_in_kind: string;
  received_in_kind: string;
  contact_name: string;
  contact_email: string;
  contact_phone: string;
  website_url: string;
  logo_url: string;
  status: SponsorStatus;
  show_public: boolean;
  starts_on: string;
  ends_on: string;
  internal_notes: string;
}

const blankDraft = (): SponsorDraft => ({
  organization_name: '',
  public_name: '',
  recognition_level: 'partenaire',
  support_type: 'cash',
  promised_cash_fcfa: '0',
  received_cash_fcfa: '0',
  promised_in_kind: '',
  received_in_kind: '',
  contact_name: '',
  contact_email: '',
  contact_phone: '',
  website_url: '',
  logo_url: '',
  status: 'prospect',
  show_public: false,
  starts_on: '',
  ends_on: '',
  internal_notes: '',
});

const statusLabels: Record<SponsorStatus, string> = {
  prospect: 'Prospect',
  agreed: 'Accord conclu',
  active: 'En cours',
  completed: 'Terminé',
  archived: 'Archivé',
};

export function safePublicHttpsUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  if (!value.trim()) return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

function formatFcfa(value: number) {
  return new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(value) + ' FCFA';
}

function toDraft(sponsor: EventSponsor): SponsorDraft {
  return {
    organization_name: sponsor.organization_name,
    public_name: sponsor.public_name ?? '',
    recognition_level: sponsor.recognition_level,
    support_type: sponsor.support_type,
    promised_cash_fcfa: String(sponsor.promised_cash_fcfa ?? 0),
    received_cash_fcfa: String(sponsor.received_cash_fcfa ?? 0),
    promised_in_kind: sponsor.promised_in_kind ?? '',
    received_in_kind: sponsor.received_in_kind ?? '',
    contact_name: sponsor.contact_name ?? '',
    contact_email: sponsor.contact_email ?? '',
    contact_phone: sponsor.contact_phone ?? '',
    website_url: sponsor.website_url ?? '',
    logo_url: sponsor.logo_url ?? '',
    status: sponsor.status,
    show_public: sponsor.show_public,
    starts_on: sponsor.starts_on ?? '',
    ends_on: sponsor.ends_on ?? '',
    internal_notes: sponsor.internal_notes ?? '',
  };
}

export function PublicEventSponsors({
  eventType,
  eventId,
  className = '',
}: {
  eventType: SponsorEventType;
  eventId: string;
  className?: string;
}) {
  const [sponsors, setSponsors] = useState<Array<{
    sponsor_id: string;
    display_name: string;
    recognition_level: string;
    logo_url: string | null;
    website_url: string | null;
  }>>([]);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      const { data, error } = await createClient().rpc('list_public_event_sponsors', {
        p_event_type: eventType,
        p_event_id: eventId,
      });
      if (!active) return;
      setLoadError(Boolean(error));
      if (!error) setSponsors((data ?? []) as typeof sponsors);
    };
    load();
    return () => { active = false; };
  }, [eventId, eventType]);

  if (loadError) return <p className={`text-xs text-slate-500 ${className}`}>Les partenaires publics ne sont pas disponibles pour le moment.</p>;
  if (!sponsors.length) return null;
  return (
    <section className={`rounded-xl border border-slate-200 bg-white p-4 ${className}`} aria-label="Partenaires de l'événement">
      <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-800">
        <Handshake className="h-4 w-4 text-amber-600" />
        Partenaires de l’événement
      </h3>
      <div className="flex flex-wrap items-center gap-3">
        {sponsors.map((sponsor) => {
          const logo = safePublicHttpsUrl(sponsor.logo_url);
          const website = safePublicHttpsUrl(sponsor.website_url);
          const content = (
            <span className="inline-flex items-center gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
              {logo && <img src={logo} alt={`Logo de ${sponsor.display_name}`} loading="lazy" className="h-8 w-12 object-contain" />}
              <span>
                <span className="block text-sm font-medium text-slate-800">{sponsor.display_name}</span>
                <span className="block text-xs capitalize text-slate-500">{sponsor.recognition_level}</span>
              </span>
            </span>
          );
          return website ? (
            <a key={sponsor.sponsor_id} href={website} target="_blank" rel="noreferrer" aria-label={`${sponsor.display_name}, site externe`}>
              {content}<ExternalLink className="sr-only" />
            </a>
          ) : <span key={sponsor.sponsor_id}>{content}</span>;
        })}
      </div>
    </section>
  );
}

export default function EventSponsorsPanel({
  eventType,
  eventId,
  eventName,
  canManage,
}: {
  eventType: SponsorEventType;
  eventId: string;
  eventName: string;
  canManage: boolean;
}) {
  const supabase = createClient();
  const form = useForm<SponsorDraft>({ defaultValues: blankDraft() });
  const [sponsors, setSponsors] = useState<EventSponsor[]>([]);
  const [deliverables, setDeliverables] = useState<SponsorDeliverable[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [deliverableDrafts, setDeliverableDrafts] = useState<Record<string, string>>({});
  const [deliverableDueDates, setDeliverableDueDates] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    if (!canManage) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      let query = supabase.from('event_sponsors').select('*').order('sort_order').order('organization_name');
      query = eventType === 'competition' ? query.eq('competition_id', eventId) : query.eq('tkd_event_id', eventId);
      const { data, error: queryError } = await query;
      if (queryError) throw queryError;
      const rows = (data ?? []) as EventSponsor[];
      setSponsors(rows);
      if (rows.length) {
        const { data: childRows, error: childError } = await supabase
          .from('event_sponsor_deliverables')
          .select('id,sponsor_id,title,due_on,status')
          .in('sponsor_id', rows.map((row) => row.id))
          .order('due_on');
        if (childError) throw childError;
        setDeliverables((childRows ?? []) as SponsorDeliverable[]);
      } else {
        setDeliverables([]);
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Impossible de charger les sponsors.');
    } finally {
      setLoading(false);
    }
  }, [canManage, eventId, eventType, supabase]);

  useEffect(() => { void load(); }, [load]);

  const visibleSponsors = useMemo(
    () => sponsors.filter((sponsor) => showArchived || sponsor.status !== 'archived'),
    [showArchived, sponsors],
  );
  const totals = useMemo(() => sponsors.reduce((sum, sponsor) => ({
    promised: sum.promised + Number(sponsor.promised_cash_fcfa || 0),
    received: sum.received + Number(sponsor.received_cash_fcfa || 0),
  }), { promised: 0, received: 0 }), [sponsors]);
  const openDeliverables = deliverables.filter((item) => item.status === 'planned' || item.status === 'in_progress').length;

  const resetEditor = () => {
    setEditingId(null);
    form.reset(blankDraft());
  };

  const saveSponsor = async (draft: SponsorDraft) => {
    if (!canManage) return;
    const promised = Number(draft.promised_cash_fcfa || 0);
    const received = Number(draft.received_cash_fcfa || 0);
    if (!Number.isSafeInteger(promised) || promised < 0 || !Number.isSafeInteger(received) || received < 0) {
      setError('Les montants doivent être des nombres entiers positifs en FCFA.');
      return;
    }
    const website = safePublicHttpsUrl(draft.website_url);
    const logo = safePublicHttpsUrl(draft.logo_url);
    if ((draft.website_url && !website) || (draft.logo_url && !logo)) {
      setError('Les liens du site et du logo doivent commencer par https://.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const payload = {
        organization_name: draft.organization_name.trim(),
        public_name: draft.public_name.trim() || null,
        recognition_level: draft.recognition_level,
        support_type: draft.support_type,
        promised_cash_fcfa: promised,
        received_cash_fcfa: received,
        promised_in_kind: draft.promised_in_kind.trim() || null,
        received_in_kind: draft.received_in_kind.trim() || null,
        contact_name: draft.contact_name.trim() || null,
        contact_email: draft.contact_email.trim() || null,
        contact_phone: draft.contact_phone.trim() || null,
        website_url: website,
        logo_url: logo,
        status: draft.status,
        show_public: draft.show_public,
        starts_on: draft.starts_on || null,
        ends_on: draft.ends_on || null,
        internal_notes: draft.internal_notes.trim() || null,
      };
      const eventReference = eventType === 'competition'
        ? { competition_id: eventId, tkd_event_id: null }
        : { competition_id: null, tkd_event_id: eventId };
      const result = editingId
        ? await supabase.from('event_sponsors').update(payload).eq('id', editingId)
        : await supabase.from('event_sponsors').insert({ ...payload, ...eventReference });
      if (result.error) throw result.error;
      resetEditor();
      await load();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Impossible d’enregistrer ce sponsor.');
    } finally {
      setSaving(false);
    }
  };

  const updateSponsorStatus = async (sponsor: EventSponsor, status: SponsorStatus) => {
    const { error: updateError } = await supabase.from('event_sponsors').update({ status }).eq('id', sponsor.id);
    if (updateError) setError(updateError.message);
    else await load();
  };

  const addDeliverable = async (sponsorId: string) => {
    const title = (deliverableDrafts[sponsorId] ?? '').trim();
    if (!title) return;
    const { error: insertError } = await supabase.from('event_sponsor_deliverables').insert({
      sponsor_id: sponsorId,
      title,
      due_on: deliverableDueDates[sponsorId] || null,
    });
    if (insertError) setError(insertError.message);
    else {
      setDeliverableDrafts((current) => ({ ...current, [sponsorId]: '' }));
      setDeliverableDueDates((current) => ({ ...current, [sponsorId]: '' }));
      await load();
    }
  };

  const toggleDeliverable = async (item: SponsorDeliverable) => {
    const status = item.status === 'done' ? 'planned' : 'done';
    const { error: updateError } = await supabase.from('event_sponsor_deliverables').update({ status }).eq('id', item.id);
    if (updateError) setError(updateError.message);
    else await load();
  };

  if (!canManage) {
    return <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-sm text-slate-600">Le suivi privé est réservé à la Fédération et au groupe responsable de l’événement.</div>;
  }

  return (
    <section className="space-y-5" aria-label={`Sponsors de ${eventName}`}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Sponsors suivis</p>
          <p className="mt-1 text-xl font-bold text-slate-900">{sponsors.filter((item) => item.status !== 'archived').length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Engagements en numéraire</p>
          <p className="mt-1 text-lg font-bold text-slate-900">{formatFcfa(totals.promised)}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Reçus · livrables ouverts</p>
          <p className="mt-1 text-lg font-bold text-emerald-700">{formatFcfa(totals.received)} · {openDeliverables}</p>
        </div>
      </div>

      {error && (
        <div role="alert" data-testid="status-event-sponsors-error" className="flex items-start justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          <span>Erreur du suivi des sponsors : {error}</span>
          <button type="button" onClick={() => void load()} className="shrink-0 underline">Réessayer</button>
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h3 className="font-semibold text-slate-900">{editingId ? 'Modifier le sponsor' : 'Ajouter un sponsor'}</h3>
            <p className="mt-1 text-xs text-slate-500">Les données financières, contacts et engagements restent privés.</p>
          </div>
          {editingId && <button type="button" onClick={resetEditor} aria-label="Annuler la modification" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={17} /></button>}
        </div>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(saveSponsor)} className="space-y-4" data-testid="form-event-sponsor">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <label className="text-xs font-medium text-slate-600">Entreprise ou organisation *
                <input {...form.register('organization_name', { required: 'Nom obligatoire', minLength: 2 })} required maxLength={180} data-testid="input-sponsor-organization" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="text-xs font-medium text-slate-600">Nom affiché publiquement
                <input {...form.register('public_name')} maxLength={180} data-testid="input-sponsor-public-name" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="text-xs font-medium text-slate-600">Statut
                <select {...form.register('status')} data-testid="select-sponsor-status" className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                  {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <label className="text-xs font-medium text-slate-600">Niveau de visibilité
                <select {...form.register('recognition_level')} data-testid="select-sponsor-level" className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                  <option value="partenaire">Partenaire</option><option value="bronze">Bronze</option><option value="argent">Argent</option><option value="or">Or</option><option value="principal">Principal</option>
                </select>
              </label>
              <label className="text-xs font-medium text-slate-600">Type de soutien
                <select {...form.register('support_type')} data-testid="select-sponsor-support-type" className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                  <option value="cash">Numéraire</option><option value="in_kind">En nature</option><option value="services">Services</option><option value="mixed">Mixte</option>
                </select>
              </label>
              <label className="text-xs font-medium text-slate-600">Montant promis · FCFA
                <input type="number" min="0" step="1" {...form.register('promised_cash_fcfa')} data-testid="input-sponsor-promised-cash" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="text-xs font-medium text-slate-600">Montant reçu · FCFA
                <input type="number" min="0" step="1" {...form.register('received_cash_fcfa')} data-testid="input-sponsor-received-cash" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="text-xs font-medium text-slate-600">Apport en nature promis
                <input {...form.register('promised_in_kind')} maxLength={1000} data-testid="input-sponsor-promised-in-kind" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="text-xs font-medium text-slate-600">Apport en nature reçu
                <input {...form.register('received_in_kind')} maxLength={1000} data-testid="input-sponsor-received-in-kind" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="text-xs font-medium text-slate-600">Contact
                <input {...form.register('contact_name')} maxLength={160} data-testid="input-sponsor-contact-name" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="text-xs font-medium text-slate-600">Email privé
                <input type="email" {...form.register('contact_email')} maxLength={254} data-testid="input-sponsor-contact-email" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="text-xs font-medium text-slate-600">Téléphone privé
                <input type="tel" {...form.register('contact_phone')} maxLength={40} data-testid="input-sponsor-contact-phone" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="text-xs font-medium text-slate-600">Site web public · HTTPS
                <input type="url" placeholder="https://…" {...form.register('website_url')} maxLength={1000} data-testid="input-sponsor-website" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="text-xs font-medium text-slate-600">Logo public · HTTPS
                <input type="url" placeholder="https://…" {...form.register('logo_url')} maxLength={1000} data-testid="input-sponsor-logo" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="text-xs font-medium text-slate-600">Début de l’engagement
                <input type="date" {...form.register('starts_on')} data-testid="input-sponsor-start-date" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="text-xs font-medium text-slate-600">Fin de l’engagement
                <input type="date" {...form.register('ends_on')} data-testid="input-sponsor-end-date" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </label>
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" {...form.register('show_public')} data-testid="checkbox-sponsor-public" className="h-4 w-4 rounded border-slate-300" />
              Autoriser le nom, le logo et le niveau sur les pages publiques
            </label>
            <label className="block text-xs font-medium text-slate-600">Notes internes
              <textarea {...form.register('internal_notes')} rows={2} maxLength={4000} data-testid="input-sponsor-internal-notes" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <div className="flex flex-wrap justify-end gap-2">
              {editingId && <button type="button" onClick={resetEditor} className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700">Annuler</button>}
              <button type="submit" disabled={saving} data-testid="button-save-sponsor" className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : editingId ? <Save className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                {editingId ? 'Enregistrer' : 'Ajouter le sponsor'}
              </button>
            </div>
          </form>
        </Form>
      </div>

      <div className="flex items-center justify-between gap-3">
        <h3 className="font-semibold text-slate-900">Suivi des engagements</h3>
        <button type="button" onClick={() => setShowArchived((value) => !value)} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700">
          {showArchived ? <RotateCcw size={14} /> : <Archive size={14} />}
          {showArchived ? 'Masquer les archives' : 'Voir les archives'}
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white py-12 text-slate-500"><Loader2 className="mr-2 h-5 w-5 animate-spin" />Chargement…</div>
      ) : visibleSponsors.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white py-10 text-center text-sm text-slate-500">Aucun sponsor {showArchived ? 'dans cette vue' : 'enregistré pour cet événement'}.</div>
      ) : visibleSponsors.map((sponsor) => {
        const items = deliverables.filter((item) => item.sponsor_id === sponsor.id);
        return (
          <article key={sponsor.id} data-testid={`card-event-sponsor-${sponsor.id}`} className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="font-semibold text-slate-900">{sponsor.organization_name}</h4>
                  <span className="rounded-full bg-blue-50 px-2 py-1 text-xs capitalize text-blue-700">{statusLabels[sponsor.status]}</span>
                  {sponsor.show_public && <span className="rounded-full bg-emerald-50 px-2 py-1 text-xs text-emerald-700">Affichage public autorisé</span>}
                </div>
                <p className="mt-1 text-xs text-slate-500">Niveau : {sponsor.recognition_level} · Type : {sponsor.support_type.replace('_', ' ')}</p>
                {sponsor.contact_name && <p className="mt-2 text-sm text-slate-600">{sponsor.contact_name}{sponsor.contact_email ? ` · ${sponsor.contact_email}` : ''}{sponsor.contact_phone ? ` · ${sponsor.contact_phone}` : ''}</p>}
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => { setEditingId(sponsor.id); form.reset(toDraft(sponsor)); }} data-testid={`button-edit-sponsor-${sponsor.id}`} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-700"><Pencil size={13} />Modifier</button>
                <select aria-label={`Statut de ${sponsor.organization_name}`} value={sponsor.status} onChange={(event) => void updateSponsorStatus(sponsor, event.target.value as SponsorStatus)} data-testid={`select-sponsor-status-${sponsor.id}`} className="rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs">
                  {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
                {sponsor.status !== 'archived' && <button type="button" onClick={() => void updateSponsorStatus(sponsor, 'archived')} data-testid={`button-archive-sponsor-${sponsor.id}`} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-700"><Archive size={13} />Archiver</button>}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-3">
              <div><p className="text-xs text-slate-500">Promis</p><p className="font-semibold text-slate-800">{formatFcfa(Number(sponsor.promised_cash_fcfa))}</p></div>
              <div><p className="text-xs text-slate-500">Reçu</p><p className="font-semibold text-emerald-700">{formatFcfa(Number(sponsor.received_cash_fcfa))}</p></div>
              <div className="col-span-2 sm:col-span-1"><p className="text-xs text-slate-500">Reste</p><p className="font-semibold text-slate-800">{formatFcfa(Math.max(0, Number(sponsor.promised_cash_fcfa) - Number(sponsor.received_cash_fcfa)))}</p></div>
            </div>
            {(sponsor.promised_in_kind || sponsor.received_in_kind) && (
              <div className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
                {sponsor.promised_in_kind && <p className="text-slate-600"><span className="font-medium">En nature promis :</span> {sponsor.promised_in_kind}</p>}
                {sponsor.received_in_kind && <p className="text-slate-600"><span className="font-medium">En nature reçu :</span> {sponsor.received_in_kind}</p>}
              </div>
            )}
            {sponsor.internal_notes && <p className="whitespace-pre-wrap text-sm text-slate-600">{sponsor.internal_notes}</p>}

            <div className="border-t border-slate-100 pt-3">
              <div className="mb-2 flex items-center gap-2 text-sm font-medium text-slate-700"><Check size={15} />Livrables ({items.filter((item) => item.status === 'done').length}/{items.length})</div>
              {items.map((item) => (
                <label key={item.id} className="flex items-center gap-2 py-1.5 text-sm text-slate-600">
                  <input type="checkbox" checked={item.status === 'done'} onChange={() => void toggleDeliverable(item)} data-testid={`checkbox-deliverable-${item.id}`} className="h-4 w-4 rounded border-slate-300" />
                  <span className={item.status === 'done' ? 'text-slate-400 line-through' : ''}>{item.title}</span>
                  {item.due_on && <span className="ml-auto text-xs text-slate-400">{item.due_on}</span>}
                </label>
              ))}
              {sponsor.status !== 'archived' && (
                <div className="mt-2 flex gap-2">
                  <input value={deliverableDrafts[sponsor.id] ?? ''} onChange={(event) => setDeliverableDrafts((current) => ({ ...current, [sponsor.id]: event.target.value }))} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void addDeliverable(sponsor.id); } }} placeholder="Ex. logo sur les affiches" maxLength={180} data-testid={`input-deliverable-${sponsor.id}`} className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  <input type="date" aria-label="Échéance du livrable" value={deliverableDueDates[sponsor.id] ?? ''} onChange={(event) => setDeliverableDueDates((current) => ({ ...current, [sponsor.id]: event.target.value }))} data-testid={`input-deliverable-due-${sponsor.id}`} className="rounded-lg border border-slate-300 px-2 py-2 text-xs" />
                  <button type="button" onClick={() => void addDeliverable(sponsor.id)} data-testid={`button-add-deliverable-${sponsor.id}`} className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-3 py-2 text-xs font-medium text-white"><Plus size={14} />Ajouter</button>
                </div>
              )}
            </div>
          </article>
        );
      })}
    </section>
  );
}
