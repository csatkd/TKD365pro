'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CalendarDays, Clock, Loader2, MapPin, Users, X, Send, UserRound, UserPlus, CheckCircle2 } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';

interface PublicClubActivity {
  id: string;
  title: string;
  description: string | null;
  event_type: string;
  club_name: string;
  start_datetime: string;
  end_datetime: string;
  location: string | null;
  max_participants: number;
  registered_count: number;
  registration_deadline: string | null;
  registration_instructions: string | null;
  registration_open: boolean;
}

interface ActivityRegistration {
  event_id: string;
  status: 'inscrit' | 'liste_attente' | 'annule';
}

const TOKEN_STORAGE_PREFIX = 'tkd365-public-club-activity-cancel:';
const EVENT_TYPE_LABELS: Record<string, string> = {
  entrainement: 'Entraînement',
  reunion: 'Réunion',
  stage: 'Stage',
  autre: 'Autre activité',
  sortie_educative: 'Sortie éducative',
  benevolat: 'Bénévolat',
  demonstration: 'Démonstration',
  activite_communautaire: 'Activité communautaire',
  culturelle: 'Activité culturelle',
};

function formatDate(value: string) {
  return new Date(value).toLocaleDateString('fr-FR', {
    day: '2-digit', month: 'long', year: 'numeric',
  });
}

function formatTime(value: string) {
  return new Date(value).toLocaleTimeString('fr-FR', {
    hour: '2-digit', minute: '2-digit',
  });
}

export default function PublicClubActivities() {
  const { user, profile } = useAuth();
  const supabase = createClient();
  const [activities, setActivities] = useState<PublicClubActivity[]>([]);
  const [memberRegistrations, setMemberRegistrations] = useState<Record<string, ActivityRegistration>>({});
  const [guestTokens, setGuestTokens] = useState<Record<string, string[]>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<PublicClubActivity | null>(null);
  const [mode, setMode] = useState<'member' | 'guest'>('guest');
  const [fullName, setFullName] = useState(profile?.fullName || '');
  const [email, setEmail] = useState(user?.email || '');
  const [phone, setPhone] = useState('');
  const [clubName, setClubName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [busyActivityId, setBusyActivityId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const fetchActivities = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    const { data, error: requestError } = await supabase.rpc('get_public_club_activities');
    if (requestError) {
      setError('Impossible de charger les activités publiques. Le correctif Supabase doit être appliqué.');
      setActivities([]);
      setMemberRegistrations({});
      if (!quiet) setLoading(false);
      return;
    }

    const nextActivities = (data || []) as PublicClubActivity[];
    setError(null);
    const nextTokens: Record<string, string[]> = {};
    const recoveredActivities: PublicClubActivity[] = [];
    if (typeof window !== 'undefined') {
      const tokenKeys = Object.keys(window.localStorage).filter((key) => key.startsWith(TOKEN_STORAGE_PREFIX));
      tokenKeys.forEach((key) => {
        const eventId = key.slice(TOKEN_STORAGE_PREFIX.length);
        const stored = window.localStorage.getItem(key);
        if (!stored) return;
        try {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed)) nextTokens[eventId] = parsed.filter((value): value is string => typeof value === 'string');
          else nextTokens[eventId] = [stored];
        } catch {
          nextTokens[eventId] = [stored];
        }
      });

      const visibleIds = new Set(nextActivities.map((activity) => activity.id));
      const hiddenTokenEntries = Object.entries(nextTokens).filter(([eventId]) => !visibleIds.has(eventId));
      const recovered = await Promise.all(hiddenTokenEntries.map(async ([eventId, tokens]) => {
        let lookupFailed = false;
        for (const token of tokens) {
          const { data: cancellationActivity, error: cancellationError } = await supabase.rpc('get_public_club_activity_guest_cancellation', {
            p_event_id: eventId,
            p_cancel_token: token,
          });
          if (cancellationError) {
            lookupFailed = true;
            continue;
          }
          const activity = (cancellationActivity || [])[0] as PublicClubActivity | undefined;
          if (activity) return { ...activity, registration_open: false };
        }
        if (lookupFailed) {
          setError('Impossible de restaurer une annulation invitée. Réessayez dans quelques instants.');
          return null;
        }
        window.localStorage.removeItem(`${TOKEN_STORAGE_PREFIX}${eventId}`);
        delete nextTokens[eventId];
        return null;
      }));
      recoveredActivities.push(...recovered.filter((activity): activity is PublicClubActivity => !!activity));
    }
    setGuestTokens(nextTokens);
    setActivities([...nextActivities, ...recoveredActivities]);

    if (user?.id && nextActivities.length > 0) {
      const { data: registrations, error: registrationsError } = await supabase.rpc(
        'get_my_public_club_activity_registrations',
        { p_event_ids: nextActivities.map((activity) => activity.id) },
      );
      if (registrationsError) setError('Impossible de vérifier vos inscriptions de membre.');
      const byEvent: Record<string, ActivityRegistration> = {};
      ((registrations || []) as ActivityRegistration[]).forEach((registration) => {
        byEvent[registration.event_id] = {
          event_id: registration.event_id,
          status: registration.status,
        };
      });
      setMemberRegistrations(byEvent);
    } else {
      setMemberRegistrations({});
    }
    if (!quiet) setLoading(false);
  }, [supabase, user?.id]);

  useEffect(() => {
    setFullName(profile?.fullName || '');
    setEmail(user?.email || '');
    void fetchActivities();
  }, [fetchActivities, profile?.fullName, user?.email]);

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') void fetchActivities(true);
    };
    const timer = window.setInterval(refresh, 30_000);
    return () => window.clearInterval(timer);
  }, [fetchActivities]);

  const openRegistration = (activity: PublicClubActivity) => {
    setSelected(activity);
    setMode(user ? 'member' : 'guest');
    setFullName(profile?.fullName || '');
    setEmail(user?.email || '');
    setPhone('');
    setClubName('');
    setMessage(null);
    setFormError(null);
  };

  const closeModal = () => {
    if (submitting) return;
    setSelected(null);
    setMessage(null);
    setFormError(null);
  };

  const submitRegistration = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selected || submitting) return;
    setSubmitting(true);
    setFormError(null);
    try {
      if (mode === 'member') {
        if (!user?.id) throw new Error('Connectez-vous pour utiliser votre compte membre.');
        const { data, error: rpcError } = await supabase.rpc('register_club_event_participant', {
          p_event_id: selected.id,
        });
        if (rpcError) throw rpcError;
        const status = data?.status as ActivityRegistration['status'] | undefined;
        if (!status) throw new Error('Le serveur n’a pas confirmé votre inscription.');
        if (data?.already_registered) {
          setMessage(status === 'liste_attente' ? 'Votre compte est déjà sur la liste d’attente.' : 'Votre compte est déjà inscrit.');
        } else {
          setMessage(status === 'liste_attente'
            ? 'Votre compte est inscrit sur la liste d’attente.'
            : 'Votre place est confirmée.');
        }
      } else {
        if (!fullName.trim() || !email.trim()) throw new Error('Le nom complet et l’adresse e-mail sont obligatoires.');
        const { data, error: rpcError } = await supabase.rpc('register_public_club_event_guest', {
          p_event_id: selected.id,
          p_full_name: fullName.trim(),
          p_email: email.trim(),
          p_phone: phone.trim() || null,
          p_club_name: clubName.trim() || null,
        });
        if (rpcError) throw rpcError;
        if (data?.already_registered) {
          setMessage('Une demande avec cette adresse e-mail existe déjà pour cette activité. Contactez le club si vous devez la modifier.');
        } else {
          const token = data?.cancel_token as string | undefined;
          if (!token) throw new Error('Le serveur n’a pas confirmé le code privé d’annulation.');
          const tokenKey = `${TOKEN_STORAGE_PREFIX}${selected.id}`;
          const tokens = [...(guestTokens[selected.id] || []), token];
          window.localStorage.setItem(tokenKey, JSON.stringify(tokens));
          setGuestTokens((current) => ({ ...current, [selected.id]: tokens }));
          setMessage(data.status === 'liste_attente'
            ? 'Vous êtes sur la liste d’attente. Ce navigateur conserve le code nécessaire pour annuler.'
            : 'Votre inscription est confirmée. Ce navigateur conserve le code nécessaire pour annuler.');
        }
      }
      await fetchActivities(true);
    } catch (submitError) {
      setFormError(submitError instanceof Error ? submitError.message : 'Impossible de traiter cette inscription.');
    } finally {
      setSubmitting(false);
    }
  };

  const cancelMemberRegistration = async (activity: PublicClubActivity) => {
    setBusyActivityId(activity.id);
    const { error: rpcError } = await supabase.rpc('cancel_club_event_registration', { p_event_id: activity.id });
    if (rpcError) setError(rpcError.message || 'Impossible d’annuler votre inscription.');
    else {
      setError(null);
      setMessage('Votre inscription a été annulée.');
      await fetchActivities(true);
    }
    setBusyActivityId(null);
  };

  const cancelGuestRegistration = async (activity: PublicClubActivity, token: string) => {
    if (!token) return;
    setBusyActivityId(activity.id);
    const { data, error: rpcError } = await supabase.rpc('cancel_public_club_event_guest', {
      p_event_id: activity.id,
      p_cancel_token: token,
    });
    if (rpcError) {
      setError(rpcError.message || 'Impossible d’annuler cette inscription.');
    } else {
      const remaining = (guestTokens[activity.id] || []).filter((savedToken) => savedToken !== token);
      if (remaining.length) window.localStorage.setItem(`${TOKEN_STORAGE_PREFIX}${activity.id}`, JSON.stringify(remaining));
      else window.localStorage.removeItem(`${TOKEN_STORAGE_PREFIX}${activity.id}`);
      setGuestTokens((current) => {
        const next = { ...current };
        if (remaining.length) next[activity.id] = remaining;
        else delete next[activity.id];
        return next;
      });
      setMessage(data?.promoted_from_waitlist
        ? 'Inscription annulée. La première personne sur la liste d’attente a été promue.'
        : 'Votre inscription a été annulée.');
      setError(null);
      await fetchActivities(true);
    }
    setBusyActivityId(null);
  };

  const isRegistrationAvailable = (activity: PublicClubActivity) =>
    activity.registration_open
    && new Date(activity.start_datetime).getTime() > Date.now()
    && (!activity.registration_deadline || new Date(activity.registration_deadline).getTime() >= Date.now());

  if (loading) {
    return (
      <section className="mb-10 rounded-2xl border border-navy-100 bg-white p-8 text-center" aria-label="Activités publiques">
        <Loader2 className="mx-auto h-6 w-6 animate-spin text-primary-500" />
        <p className="mt-2 text-sm text-navy-500">Chargement des activités ouvertes au public…</p>
      </section>
    );
  }

  return (
    <section className="mb-10" aria-labelledby="public-club-activities-heading" data-testid="public-club-activities">
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-700 uppercase tracking-wide text-secondary-700">Clubs ouverts à tous</p>
          <h2 id="public-club-activities-heading" className="mt-1 text-xl font-800 text-navy-900">Activités publiques des clubs</h2>
          <p className="mt-1 text-sm text-navy-500">Inscrivez-vous avec votre compte membre ou comme invité, sans créer de compte.</p>
        </div>
        <span className="w-fit rounded-full bg-secondary-50 px-3 py-1 text-xs font-700 text-secondary-700">
          {error ? 'Indisponible' : `${activities.length} activité(s)`}
        </span>
      </div>

      {!selected && message && (
        <div role="status" className="mb-4 flex items-start gap-2 rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{message}</span>
          <button type="button" aria-label="Fermer le message" onClick={() => setMessage(null)} className="ml-auto"><X className="h-4 w-4" /></button>
        </div>
      )}
      {error && (
        <div role="alert" className="mb-4 flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 sm:flex-row sm:items-center sm:justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => void fetchActivities()} className="w-fit rounded-lg border border-amber-300 px-3 py-1.5 font-700 hover:bg-amber-100">Réessayer</button>
        </div>
      )}

      {activities.length === 0 && !error ? (
        <div className="rounded-2xl border border-dashed border-navy-200 bg-white p-8 text-center">
          <CalendarDays className="mx-auto h-8 w-8 text-navy-300" />
          <p className="mt-2 font-700 text-navy-700">Aucune activité publique à venir</p>
          <p className="mt-1 text-sm text-navy-500">Les clubs publieront ici leurs activités ouvertes à tous.</p>
        </div>
      ) : activities.length > 0 ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {activities.map((activity) => {
            const memberRegistration = memberRegistrations[activity.id];
            const activityGuestTokens = guestTokens[activity.id] || [];
            const places = activity.max_participants > 0
              ? Math.max(0, activity.max_participants - activity.registered_count)
              : null;
            const available = isRegistrationAvailable(activity);
            const cancellationAvailable = new Date(activity.start_datetime).getTime() > Date.now();
            return (
              <article key={activity.id} className="rounded-2xl border border-navy-100 bg-white p-5 shadow-sm" data-testid={`public-activity-${activity.id}`}>
                <div className="flex items-start justify-between gap-3">
                  <span className="rounded-full bg-secondary-50 px-2.5 py-1 text-xs font-700 text-secondary-700">{EVENT_TYPE_LABELS[activity.event_type] || 'Activité'}</span>
                  {places !== null && (
                    <span className={`rounded-full px-2.5 py-1 text-xs font-700 ${places === 0 ? 'bg-amber-50 text-amber-800' : 'bg-navy-50 text-navy-600'}`}>
                      {places === 0 ? 'Complet · liste d’attente' : `${places} place(s)`}
                    </span>
                  )}
                </div>
                <h3 className="mt-3 text-lg font-800 text-navy-900">{activity.title}</h3>
                <p className="mt-1 text-sm font-600 text-navy-600">{activity.club_name}</p>
                {activity.description && <p className="mt-2 line-clamp-3 text-sm text-navy-600">{activity.description}</p>}
                <div className="mt-4 space-y-2 text-sm text-navy-600">
                  <p className="flex items-center gap-2"><CalendarDays className="h-4 w-4 shrink-0 text-primary-500" />{formatDate(activity.start_datetime)}</p>
                  <p className="flex items-center gap-2"><Clock className="h-4 w-4 shrink-0 text-primary-500" />{formatTime(activity.start_datetime)} – {formatTime(activity.end_datetime)}</p>
                  {activity.location && <p className="flex items-center gap-2"><MapPin className="h-4 w-4 shrink-0 text-primary-500" />{activity.location}</p>}
                  <p className="flex items-center gap-2"><Users className="h-4 w-4 shrink-0 text-primary-500" />{activity.registered_count} inscrit(s){activity.max_participants === 0 ? ' · capacité illimitée' : ` / ${activity.max_participants}`}</p>
                  {activity.registration_deadline && <p className="text-xs text-navy-500">Clôture : {formatDate(activity.registration_deadline)}</p>}
                  {activity.registration_instructions && <p className="rounded-lg bg-navy-50 p-2 text-xs">{activity.registration_instructions}</p>}
                </div>
                <div className="mt-4 flex gap-2">
                  {memberRegistration || activityGuestTokens.length ? (
                    <div className="flex flex-1 flex-col gap-2">
                      {memberRegistration && (
                        <button type="button" disabled={busyActivityId === activity.id || !cancellationAvailable} onClick={() => void cancelMemberRegistration(activity)}
                          className="w-full rounded-xl border border-rose-200 px-3 py-2.5 text-sm font-700 text-rose-700 hover:bg-rose-50 disabled:opacity-50">
                          {busyActivityId === activity.id ? 'Traitement…' : cancellationAvailable ? `Annuler mon inscription${memberRegistration.status === 'liste_attente' ? ' (attente)' : ''}` : 'Annulation clôturée'}
                        </button>
                      )}
                      {activityGuestTokens.map((token, index) => (
                        <button key={token} type="button" disabled={busyActivityId === activity.id || !cancellationAvailable} onClick={() => void cancelGuestRegistration(activity, token)}
                          className="w-full rounded-xl border border-rose-200 px-3 py-2.5 text-sm font-700 text-rose-700 hover:bg-rose-50 disabled:opacity-50">
                          {busyActivityId === activity.id ? 'Traitement…' : !cancellationAvailable ? 'Annulation clôturée' : `Annuler l’inscription invitée ${activityGuestTokens.length > 1 ? index + 1 : ''}`}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <button type="button" disabled={!available} onClick={() => openRegistration(activity)}
                      className="flex-1 rounded-xl gradient-orange px-3 py-2.5 text-sm font-700 text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50">
                      {available ? <><Send className="mr-1 inline h-4 w-4" />S’inscrire</> : 'Inscriptions fermées'}
                    </button>
                  )}
                </div>
                {activityGuestTokens.length > 0 && <p className="mt-2 text-xs text-navy-500">{activityGuestTokens.length} code(s) d’annulation conservé(s) dans ce navigateur.</p>}
              </article>
            );
          })}
        </div>
      ) : null}

      {selected && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-navy-900/60 p-4" onClick={closeModal}>
          <div role="dialog" aria-modal="true" aria-labelledby="public-activity-registration-title" className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white shadow-2xl" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-start justify-between border-b border-navy-100 p-5">
              <div>
                <p className="text-xs font-700 uppercase tracking-wide text-secondary-700">{selected.club_name}</p>
                <h2 id="public-activity-registration-title" className="mt-1 text-lg font-800 text-navy-900">{selected.title}</h2>
              </div>
              <button type="button" aria-label="Fermer" onClick={closeModal} className="rounded-lg p-2 text-navy-500 hover:bg-navy-50"><X className="h-5 w-5" /></button>
            </div>
            {message ? (
              <div className="p-5">
                <div role="status" className="rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-800">{message}</div>
                <button type="button" onClick={closeModal} className="mt-4 w-full rounded-xl bg-navy-900 px-4 py-2.5 text-sm font-700 text-white">Terminer</button>
              </div>
            ) : (
              <form onSubmit={submitRegistration} className="space-y-4 p-5">
                {user && (
                  <fieldset>
                    <legend className="mb-2 text-sm font-700 text-navy-800">Comment souhaitez-vous participer ?</legend>
                    <div className="grid grid-cols-2 gap-2">
                      <button type="button" onClick={() => setMode('member')} className={`rounded-xl border px-3 py-2.5 text-sm font-700 ${mode === 'member' ? 'border-primary-500 bg-primary-50 text-primary-700' : 'border-navy-200 text-navy-600'}`}>
                        <UserRound className="mr-1 inline h-4 w-4" />Compte membre
                      </button>
                      <button type="button" onClick={() => setMode('guest')} className={`rounded-xl border px-3 py-2.5 text-sm font-700 ${mode === 'guest' ? 'border-primary-500 bg-primary-50 text-primary-700' : 'border-navy-200 text-navy-600'}`}>
                        <UserPlus className="mr-1 inline h-4 w-4" />Comme invité
                      </button>
                    </div>
                  </fieldset>
                )}
                {mode === 'member' ? (
                  <div className="rounded-xl bg-navy-50 p-4 text-sm text-navy-700">
                    Votre compte doit être rattaché à un membre actif de {selected.club_name}. Les listes et coordonnées restent privées pour les responsables du club.
                  </div>
                ) : (
                  <>
                    <div>
                      <label htmlFor="public-activity-full-name" className="mb-1 block text-sm font-600 text-navy-700">Nom complet *</label>
                      <input id="public-activity-full-name" required minLength={2} maxLength={160} autoComplete="name" value={fullName} onChange={(event) => setFullName(event.target.value)} className="w-full rounded-xl border border-navy-200 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" />
                    </div>
                    <div>
                      <label htmlFor="public-activity-email" className="mb-1 block text-sm font-600 text-navy-700">Adresse e-mail *</label>
                      <input id="public-activity-email" required type="email" maxLength={254} autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} className="w-full rounded-xl border border-navy-200 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" />
                    </div>
                    <div>
                      <label htmlFor="public-activity-phone" className="mb-1 block text-sm font-600 text-navy-700">Téléphone (facultatif)</label>
                      <input id="public-activity-phone" type="tel" maxLength={40} autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} className="w-full rounded-xl border border-navy-200 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" />
                    </div>
                    <div>
                      <label htmlFor="public-activity-club" className="mb-1 block text-sm font-600 text-navy-700">Club d’appartenance (facultatif)</label>
                      <input id="public-activity-club" maxLength={160} autoComplete="organization" value={clubName} onChange={(event) => setClubName(event.target.value)} className="w-full rounded-xl border border-navy-200 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" />
                      <p className="mt-1 text-xs text-navy-500">Cette indication ne rattache pas votre profil à un club.</p>
                    </div>
                    <p className="rounded-lg bg-navy-50 p-3 text-xs text-navy-600">Vos coordonnées ne sont visibles que par les responsables du club pour gérer cette activité.</p>
                  </>
                )}
                {formError && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{formError}</p>}
                <div className="flex gap-2 pt-1">
                  <button type="button" onClick={closeModal} className="flex-1 rounded-xl border border-navy-200 px-4 py-2.5 text-sm font-700 text-navy-600 hover:bg-navy-50">Fermer</button>
                  <button type="submit" disabled={submitting} className="flex-1 rounded-xl gradient-orange px-4 py-2.5 text-sm font-700 text-white disabled:opacity-50">
                    {submitting ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : mode === 'member' ? 'Confirmer mon inscription' : 'Envoyer mon inscription'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
