'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ExternalLink, FilePlus2, Loader2, RefreshCw, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';
import {
  WT_RULE_PROFILE_SEEDS,
  type CompetitionRuleDiscipline,
  type RuleProfileRecord,
} from '@/lib/competitionRuleProfiles';

const inputClass = 'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-300';

function isDueForReview(lastCheckedAt: string | null) {
  if (!lastCheckedAt) return true;
  return Date.now() - new Date(lastCheckedAt).getTime() > 90 * 24 * 60 * 60 * 1000;
}

export default function CompetitionRuleProfilesPanel() {
  const supabase = createClient();
  const { user, role, isSuperAdmin } = useAuth();
  const canManage = role === 'federation' || isSuperAdmin;
  const [profiles, setProfiles] = useState<RuleProfileRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showDraftForm, setShowDraftForm] = useState(false);
  const [draftDiscipline, setDraftDiscipline] = useState<CompetitionRuleDiscipline>('Kyorugi');
  const [draftVersion, setDraftVersion] = useState('');
  const [draftEffectiveOn, setDraftEffectiveOn] = useState('');
  const [draftSourceUrl, setDraftSourceUrl] = useState('');
  const [draftAmendmentUrl, setDraftAmendmentUrl] = useState('');
  const [draftRules, setDraftRules] = useState('');

  const loadProfiles = useCallback(async () => {
    setLoading(true);
    setError('');
    const { data, error: queryError } = await supabase
      .from('competition_rule_profiles')
      .select('id, discipline, version, effective_on, source_url, amendment_url, rules, status, last_checked_at')
      .order('effective_on', { ascending: false });

    if (queryError) {
      setProfiles([]);
      setError(`Impossible de charger le référentiel WT : ${queryError.message}. Vérifiez que la migration des profils de règles a été appliquée.`);
    } else {
      setProfiles((data || []) as RuleProfileRecord[]);
    }
    setLoading(false);
  }, [supabase]);

  useEffect(() => { void loadProfiles(); }, [loadProfiles]);

  const seedRules = useMemo(
    () => WT_RULE_PROFILE_SEEDS.find(profile => profile.discipline === draftDiscipline)?.rules,
    [draftDiscipline],
  );

  useEffect(() => {
    if (seedRules) setDraftRules(JSON.stringify(seedRules, null, 2));
  }, [seedRules]);

  const markChecked = async (profile: RuleProfileRecord) => {
    setBusyId(profile.id);
    setError('');
    setNotice('');
    const { error: rpcError } = await supabase.rpc('mark_competition_rule_profile_checked', {
      p_profile_id: profile.id,
    });
    setBusyId('');
    if (rpcError) {
      setError(`La vérification n’a pas été enregistrée : ${rpcError.message}`);
      return;
    }
    setNotice(`Source vérifiée pour « ${profile.version} ».`);
    await loadProfiles();
  };

  const activateProfile = async (profile: RuleProfileRecord) => {
    setBusyId(profile.id);
    setError('');
    setNotice('');
    const { error: rpcError } = await supabase.rpc('activate_competition_rule_profile', {
      p_profile_id: profile.id,
    });
    setBusyId('');
    if (rpcError) {
      setError(`Le profil n’a pas été activé : ${rpcError.message}`);
      return;
    }
    setNotice(`Le profil « ${profile.version} » est actif pour ${profile.discipline}.`);
    await loadProfiles();
  };

  const createDraft = async () => {
    setError('');
    setNotice('');
    if (!draftVersion.trim() || !draftEffectiveOn || !draftSourceUrl.startsWith('https://') || !draftAmendmentUrl.startsWith('https://')) {
      setError('Indiquez la version, la date d’effet et les deux liens officiels HTTPS.');
      return;
    }

    let rules: unknown;
    try {
      rules = JSON.parse(draftRules);
    } catch {
      setError('Le détail des règles doit être un JSON valide.');
      return;
    }
    if (!rules || typeof rules !== 'object' || Array.isArray(rules)) {
      setError('Le détail des règles doit être un objet JSON.');
      return;
    }

    setBusyId('new');
    const { error: insertError } = await supabase
      .from('competition_rule_profiles')
      .insert({
        discipline: draftDiscipline,
        version: draftVersion.trim(),
        effective_on: draftEffectiveOn,
        source_url: draftSourceUrl.trim(),
        amendment_url: draftAmendmentUrl.trim(),
        rules,
        status: 'draft',
        last_checked_at: null,
        checked_by: null,
        created_by: user?.id ?? null,
      });
    setBusyId('');
    if (insertError) {
      setError(`Le nouveau profil n’a pas été enregistré : ${insertError.message}`);
      return;
    }
    setNotice('Version enregistrée en brouillon. Vérifiez les sources officielles avant de l’activer.');
    setShowDraftForm(false);
    setDraftVersion('');
    setDraftEffectiveOn('');
    setDraftSourceUrl('');
    setDraftAmendmentUrl('');
    await loadProfiles();
  };

  const checkedLabel = (date: string | null) => date
    ? new Date(date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })
    : 'Jamais vérifié';

  return (
    <section className="space-y-5" aria-labelledby="wt-rule-profiles-title" data-testid="section-wt-rule-profiles">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="wt-rule-profiles-title" className="text-lg font-bold text-slate-900">Versions officielles World Taekwondo</h2>
          <p className="mt-1 max-w-3xl text-sm text-slate-600">
            Chaque version reste liée aux compétitions qui l’ont choisie. Une nouvelle publication doit être lue et vérifiée par la Fédération avant activation.
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => void loadProfiles()} disabled={loading}
            data-testid="button-refresh-wt-rule-profiles"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Actualiser
          </button>
          {canManage && (
            <button type="button" onClick={() => setShowDraftForm(value => !value)}
              data-testid="button-add-wt-rule-version"
              className="inline-flex items-center gap-2 rounded-lg bg-[#1e3a5f] px-3 py-2 text-sm font-semibold text-white hover:bg-[#162d4a]">
              <FilePlus2 size={14} /> Nouvelle version
            </button>
          )}
        </div>
      </div>

      <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950" role="note" data-testid="notice-wt-rule-review-policy">
        <AlertTriangle size={17} className="mt-0.5 shrink-0 text-amber-700" />
        <p>
          Cette page n’interprète pas automatiquement les fichiers PDF. Après vérification du texte et de sa date d’effet, la Fédération crée un brouillon, confirme la source, puis active la version.
        </p>
      </div>

      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" data-testid="status-wt-rule-error">{error}</p>}
      {notice && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800" data-testid="status-wt-rule-success">{notice}</p>}

      {showDraftForm && canManage && (
        <div className="space-y-3 rounded-xl border border-blue-200 bg-blue-50/50 p-4" data-testid="form-wt-rule-version">
          <h3 className="font-semibold text-slate-800">Ajouter une version à examiner</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-semibold text-slate-600">
              Discipline
              <select value={draftDiscipline} onChange={event => setDraftDiscipline(event.target.value as CompetitionRuleDiscipline)} className={`${inputClass} mt-1`} data-testid="select-wt-rule-discipline">
                <option value="Kyorugi">Kyorugi</option>
                <option value="Poomsae">Poomsae</option>
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-600">
              Version officielle
              <input value={draftVersion} onChange={event => setDraftVersion(event.target.value)} className={`${inputClass} mt-1`} placeholder="Ex. WT Kyorugi — 1 juillet 2027" data-testid="input-wt-rule-version" />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              Date d’effet
              <input type="date" value={draftEffectiveOn} onChange={event => setDraftEffectiveOn(event.target.value)} className={`${inputClass} mt-1`} data-testid="input-wt-rule-effective-date" />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              Lien officiel du règlement
              <input type="url" value={draftSourceUrl} onChange={event => setDraftSourceUrl(event.target.value)} className={`${inputClass} mt-1`} placeholder="https://..." data-testid="input-wt-rule-source-url" />
            </label>
            <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
              Lien officiel des amendements
              <input type="url" value={draftAmendmentUrl} onChange={event => setDraftAmendmentUrl(event.target.value)} className={`${inputClass} mt-1`} placeholder="https://..." data-testid="input-wt-rule-amendment-url" />
            </label>
          </div>
          <label className="block text-xs font-semibold text-slate-600">
            Paramètres examinés (JSON)
            <textarea value={draftRules} onChange={event => setDraftRules(event.target.value)} rows={12}
              className={`${inputClass} mt-1 font-mono text-xs`} data-testid="input-wt-rule-json" />
          </label>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => setShowDraftForm(false)} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700" data-testid="button-cancel-wt-rule-version">
              Annuler
            </button>
            <button type="button" onClick={() => void createDraft()} disabled={busyId === 'new'}
              className="rounded-lg bg-[#1e3a5f] px-3 py-2 text-sm font-semibold text-white disabled:opacity-50" data-testid="button-save-wt-rule-draft">
              {busyId === 'new' ? <Loader2 size={14} className="inline animate-spin" /> : <FilePlus2 size={14} className="inline" />} Enregistrer en brouillon
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="flex items-center gap-2 py-8 text-sm text-slate-500" role="status" data-testid="status-wt-rule-loading">
          <Loader2 size={17} className="animate-spin" /> Chargement des versions…
        </div>
      ) : profiles.length === 0 && !error ? (
        <div className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600" data-testid="empty-wt-rule-profiles">
          Aucun profil WT n’est encore enregistré.
        </div>
      ) : (
        <div className="space-y-3">
          {profiles.map(profile => {
            const needsReview = isDueForReview(profile.last_checked_at);
            const active = profile.status === 'active';
            return (
              <article key={profile.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm" data-testid={`card-wt-rule-profile-${profile.id}`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700">{profile.discipline}</span>
                      <h3 className="font-semibold text-slate-900">{profile.version}</h3>
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${active ? 'bg-emerald-100 text-emerald-800' : profile.status === 'draft' ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600'}`}
                        data-testid={`status-wt-rule-profile-${profile.id}`}>
                        {active ? 'Actif pour les nouvelles compétitions' : profile.status === 'draft' ? 'À examiner' : 'Remplacé'}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      En vigueur depuis le {new Date(`${profile.effective_on}T00:00:00`).toLocaleDateString('fr-FR')} · Source vérifiée : {checkedLabel(profile.last_checked_at)}
                    </p>
                    {needsReview && profile.status !== 'superseded' && (
                      <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-amber-800" data-testid={`warning-wt-rule-review-${profile.id}`}>
                        <AlertTriangle size={13} /> Vérification officielle à renouveler
                      </p>
                    )}
                  </div>
                  {canManage && profile.status !== 'superseded' && (
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => void markChecked(profile)} disabled={busyId === profile.id}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-100 disabled:opacity-50"
                        data-testid={`button-check-wt-source-${profile.id}`}>
                        {busyId === profile.id ? <Loader2 size={13} className="animate-spin" /> : <ShieldCheck size={13} />}
                        Marquer vérifié
                      </button>
                      {!active && profile.status === 'draft' && (
                        <button type="button" onClick={() => void activateProfile(profile)} disabled={busyId === profile.id || needsReview}
                          title={needsReview ? 'Vérifiez les sources officielles avant activation' : undefined}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                          data-testid={`button-activate-wt-profile-${profile.id}`}>
                          {busyId === profile.id ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}
                          Activer
                        </button>
                      )}
                    </div>
                  )}
                </div>
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs">
                  <a href={profile.source_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline" data-testid={`link-wt-rule-source-${profile.id}`}>
                    Règlement officiel <ExternalLink size={12} />
                  </a>
                  <a href={profile.amendment_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline" data-testid={`link-wt-rule-amendments-${profile.id}`}>
                    Amendements officiels <ExternalLink size={12} />
                  </a>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
