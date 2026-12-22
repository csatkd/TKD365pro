'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Building2, Check, Clock3, LoaderCircle, RefreshCw, Send, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';

type ClubCorrectionRequest = {
  id: string;
  reported_club_name: string | null;
  details: string;
  status: 'pending' | 'resolved';
  decision: 'corrected' | 'confirmed' | null;
  resolution_note: string | null;
  created_at: string;
  resolved_at: string | null;
};

type FederationCorrectionRequest = {
  id: string;
  user_id: string;
  user_name: string;
  user_email: string;
  reported_club_id: string | null;
  reported_club_name: string | null;
  details: string;
  created_at: string;
};

function formatRequestDate(value: string): string {
  return new Date(value).toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function decisionLabel(decision: ClubCorrectionRequest['decision']): string {
  return decision === 'corrected' ? 'Rattachement corrigé' : 'Rattachement confirmé';
}

export function ClubAssignmentCorrectionPanel() {
  const { user, role } = useAuth();
  const supabase = useMemo(() => createClient(), []);
  const [requests, setRequests] = useState<ClubCorrectionRequest[]>([]);
  const [details, setDetails] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadRequests = useCallback(async (quiet = false) => {
    if (!user?.id || role !== 'club') {
      setRequests([]);
      setLoading(false);
      return;
    }
    if (!quiet) setLoading(true);
    const { data, error: requestError } = await supabase.rpc('get_my_federal_club_assignment_corrections');
    if (requestError) {
      setError('Impossible de charger vos demandes. Le correctif Supabase doit être appliqué.');
    } else {
      setError(null);
      setRequests((data || []) as ClubCorrectionRequest[]);
    }
    if (!quiet) setLoading(false);
  }, [role, supabase, user?.id]);

  useEffect(() => {
    void loadRequests();
    const interval = window.setInterval(() => void loadRequests(true), 30_000);
    return () => window.clearInterval(interval);
  }, [loadRequests]);

  const pendingRequest = requests.find((request) => request.status === 'pending');

  const submitRequest = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleaned = details.trim();
    if (cleaned.length < 10 || cleaned.length > 1000 || submitting) return;
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const { data, error: submitError } = await supabase.rpc(
        'submit_federal_club_assignment_correction',
        { p_details: cleaned },
      );
      if (submitError) throw submitError;
      const alreadyPending = Boolean((data as { already_pending?: boolean } | null)?.already_pending);
      setDetails('');
      setNotice(alreadyPending
        ? 'Une demande est déjà en cours de traitement.'
        : 'Votre signalement a été transmis à la Fédération.');
      await loadRequests(true);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Le signalement n’a pas pu être transmis.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="mb-6 rounded-2xl border border-orange-200 bg-white shadow-sm">
      <div className="flex items-start gap-3 border-b border-orange-100 bg-orange-50/70 px-5 py-4">
        <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-100 text-orange-700">
          <AlertTriangle size={17} />
        </div>
        <div>
          <h2 className="text-sm font-bold text-navy-900">Vérifier mon rattachement au club</h2>
          <p className="mt-1 text-xs leading-relaxed text-navy-600">
            Signalez à la Fédération si votre compte est rattaché au mauvais club ou s’il manque un rattachement.
            Ce signalement ne change ni votre club ni vos autorisations.
          </p>
        </div>
      </div>

      <div className="space-y-4 p-5">
        {loading ? (
          <div className="flex items-center gap-2 py-2 text-sm text-navy-500">
            <LoaderCircle size={16} className="animate-spin" /> Chargement de vos demandes…
          </div>
        ) : pendingRequest ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
            <div className="flex items-start gap-2">
              <Clock3 size={16} className="mt-0.5 shrink-0 text-amber-700" />
              <div>
                <p className="text-sm font-semibold text-amber-900">Votre demande est en cours de traitement</p>
                <p className="mt-1 text-xs text-amber-800">
                  Envoyée le {formatRequestDate(pendingRequest.created_at)}
                  {pendingRequest.reported_club_name
                    ? ` · Rattachement signalé : ${pendingRequest.reported_club_name}`
                    : ' · Aucun club n’était rattaché au moment du signalement'}
                </p>
                <p className="mt-2 whitespace-pre-wrap text-sm text-amber-950">{pendingRequest.details}</p>
              </div>
            </div>
          </div>
        ) : (
          <form onSubmit={submitRequest} className="space-y-3">
            <div>
              <label htmlFor="club-assignment-correction-details" className="mb-1.5 block text-xs font-semibold text-navy-700">
                Expliquez brièvement l’erreur
              </label>
              <textarea
                id="club-assignment-correction-details"
                value={details}
                onChange={(event) => setDetails(event.target.value)}
                minLength={10}
                maxLength={1000}
                rows={3}
                required
                placeholder="Ex. : mon compte est rattaché à un autre club depuis la dernière mise à jour."
                className="w-full resize-y rounded-xl border border-navy-200 px-3 py-2.5 text-sm text-navy-800 placeholder:text-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300"
              />
              <p className="mt-1 text-right text-[11px] text-navy-400">{details.trim().length}/1 000 caractères</p>
            </div>
            <button
              type="submit"
              disabled={submitting || details.trim().length < 10 || details.trim().length > 1000}
              className="inline-flex items-center gap-2 rounded-xl gradient-orange px-4 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? <LoaderCircle size={15} className="animate-spin" /> : <Send size={14} />}
              {submitting ? 'Envoi…' : 'Envoyer le signalement'}
            </button>
          </form>
        )}

        {notice && <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">{notice}</p>}
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

        {requests.filter((request) => request.status === 'resolved').slice(0, 3).map((request) => (
          <div key={request.id} className="rounded-xl border border-green-200 bg-green-50/70 p-4">
            <div className="flex items-start gap-2">
              <ShieldCheck size={16} className="mt-0.5 shrink-0 text-green-700" />
              <div>
                <p className="text-sm font-semibold text-green-900">{decisionLabel(request.decision)}</p>
                <p className="mt-1 text-xs text-green-800">
                  Traitée le {formatRequestDate(request.resolved_at || request.created_at)}
                </p>
                <p className="mt-2 whitespace-pre-wrap text-sm text-green-950">{request.resolution_note}</p>
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export function FederationClubAssignmentCorrectionQueue({ onResolved }: { onResolved?: () => void }) {
  const supabase = useMemo(() => createClient(), []);
  const [requests, setRequests] = useState<FederationCorrectionRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [decision, setDecision] = useState<'corrected' | 'confirmed'>('corrected');
  const [resolutionNote, setResolutionNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadRequests = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    else setRefreshing(true);
    const { data, error: requestError } = await supabase.rpc('get_federation_club_assignment_corrections');
    if (requestError) {
      setError('Impossible de charger les demandes fédérales. Vérifiez vos droits ou la migration Supabase.');
    } else {
      setError(null);
      setRequests((data || []) as FederationCorrectionRequest[]);
    }
    setLoading(false);
    setRefreshing(false);
  }, [supabase]);

  useEffect(() => {
    void loadRequests();
    const interval = window.setInterval(() => void loadRequests(true), 30_000);
    return () => window.clearInterval(interval);
  }, [loadRequests]);

  const handleResolve = async (requestId: string) => {
    const note = resolutionNote.trim();
    if (note.length < 3 || note.length > 1000 || saving) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const { error: resolveError } = await supabase.rpc(
        'resolve_federal_club_assignment_correction',
        { p_request_id: requestId, p_decision: decision, p_resolution_note: note },
      );
      if (resolveError) throw resolveError;
      setRequests((current) => current.filter((request) => request.id !== requestId));
      setSelectedId(null);
      setResolutionNote('');
      setNotice('La demande est traitée. Le compte club a reçu une notification.');
      onResolved?.();
      await loadRequests(true);
    } catch (resolveError) {
      setError(resolveError instanceof Error ? resolveError.message : 'La demande n’a pas pu être traitée.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-navy-900">Signalements de rattachement</h2>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-navy-500">
            Les signalements ne modifient pas les clubs ni les permissions. Effectuez d’abord toute correction dans l’onglet Utilisateurs,
            puis consignez la décision ici pour informer le compte.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadRequests()}
          disabled={loading || refreshing}
          className="inline-flex items-center gap-2 rounded-xl border border-navy-200 px-3 py-2 text-xs font-semibold text-navy-700 hover:bg-navy-50 disabled:opacity-50"
        >
          <RefreshCw size={13} className={loading || refreshing ? 'animate-spin' : ''} />
          Actualiser
        </button>
      </div>

      {notice && <p role="status" className="mb-4 rounded-xl bg-green-50 px-3 py-2 text-sm text-green-800">{notice}</p>}
      {error && <p role="alert" className="mb-4 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-navy-500">
          <LoaderCircle size={17} className="animate-spin" /> Chargement des demandes…
        </div>
      ) : requests.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-navy-200 bg-navy-50/40 px-4 py-14 text-center">
          <Check size={24} className="mx-auto mb-2 text-green-600" />
          <p className="text-sm font-semibold text-navy-700">Aucun signalement en attente</p>
          <p className="mt-1 text-xs text-navy-500">Les nouvelles demandes apparaîtront ici.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {requests.map((request) => {
            const isSelected = selectedId === request.id;
            return (
              <article key={request.id} className="rounded-2xl border border-navy-200 bg-white p-4 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-navy-900">{request.user_name || 'Compte club'}</h3>
                      <span className="rounded-full bg-orange-50 px-2 py-0.5 text-[11px] font-semibold text-orange-700">En attente</span>
                    </div>
                    <p className="mt-1 break-all text-xs text-navy-500">{request.user_email}</p>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-navy-500">
                      <Building2 size={12} />
                      {request.reported_club_name || 'Aucun club rattaché'}
                      <span className="text-navy-300">·</span>
                      {formatRequestDate(request.created_at)}
                    </p>
                  </div>
                  {!isSelected && (
                    <button
                      type="button"
                      onClick={() => { setSelectedId(request.id); setDecision('corrected'); setResolutionNote(''); setNotice(null); }}
                      className="shrink-0 rounded-xl gradient-orange px-3.5 py-2 text-xs font-semibold text-white hover:opacity-90"
                    >
                      Traiter la demande
                    </button>
                  )}
                </div>

                <div className="mt-3 rounded-xl bg-navy-50 px-3.5 py-3">
                  <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-navy-500">Erreur signalée</p>
                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-navy-800">{request.details}</p>
                </div>

                {isSelected && (
                  <div className="mt-4 space-y-3 border-t border-navy-100 pt-4">
                    <div className="grid gap-2 sm:grid-cols-2">
                      <button
                        type="button"
                        onClick={() => setDecision('corrected')}
                        className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                          decision === 'corrected'
                            ? 'border-green-300 bg-green-50 text-green-800'
                            : 'border-navy-200 text-navy-600 hover:bg-navy-50'
                        }`}
                      >
                        Rattachement corrigé
                      </button>
                      <button
                        type="button"
                        onClick={() => setDecision('confirmed')}
                        className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                          decision === 'confirmed'
                            ? 'border-blue-300 bg-blue-50 text-blue-800'
                            : 'border-navy-200 text-navy-600 hover:bg-navy-50'
                        }`}
                      >
                        Rattachement confirmé
                      </button>
                    </div>
                    <label htmlFor={`correction-resolution-${request.id}`} className="block text-xs font-semibold text-navy-700">
                      Réponse envoyée au compte club
                    </label>
                    <textarea
                      id={`correction-resolution-${request.id}`}
                      value={resolutionNote}
                      onChange={(event) => setResolutionNote(event.target.value)}
                      rows={3}
                      maxLength={1000}
                      minLength={3}
                      placeholder="Indiquez ce qui a été vérifié ou corrigé."
                      className="w-full resize-y rounded-xl border border-navy-200 px-3 py-2.5 text-sm text-navy-800 placeholder:text-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300"
                    />
                    <div className="flex flex-wrap justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedId(null)}
                        disabled={saving}
                        className="rounded-xl border border-navy-200 px-3.5 py-2 text-xs font-semibold text-navy-600 hover:bg-navy-50 disabled:opacity-50"
                      >
                        Annuler
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleResolve(request.id)}
                        disabled={saving || resolutionNote.trim().length < 3 || resolutionNote.trim().length > 1000}
                        className="inline-flex items-center gap-2 rounded-xl bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {saving ? <LoaderCircle size={13} className="animate-spin" /> : <Check size={13} />}
                        {saving ? 'Traitement…' : 'Notifier et clôturer'}
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
