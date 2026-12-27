'use client';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from '@/lib/next-compat/link';
import { AlertTriangle, CheckCircle2, RefreshCw, X } from 'lucide-react';

type Status = 'ready' | 'no_active_manager' | 'unknown' | 'homonym';

interface PreviewAthlete {
  resultId: string;
  athleteName: string;
  categoryName: string;
  linkedByProfile: boolean;
  candidates?: Array<{ profileId: string; clubLabel: string }>;
}

interface Preview {
  editable: boolean;
  clubs: Array<{
    key: string;
    clubName: string;
    status: Status;
    medals: { gold: number; silver: number; bronze: number };
    athletes: PreviewAthlete[];
  }>;
  directory: Array<{ id: string; name: string }>;
}

const STATUS: Record<Status, { label: string; help: string }> = {
  ready: { label: 'Prêt', help: 'Un responsable actif recevra le bilan.' },
  no_active_manager: { label: 'Sans responsable actif', help: 'Faites activer le compte responsable de ce club, ou corrigez le rattachement.' },
  unknown: { label: 'Club inconnu', help: 'Choisissez le club officiel pour chaque médaillé.' },
  homonym: { label: 'Homonyme', help: 'Plusieurs clubs portent ce nom. Choisissez le bon compte athlète, ou faites distinguer les noms des clubs.' },
};

export default function ClubRecipientPreview({ competitionId, onClose, onChanged }: {
  competitionId: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const requestId = useRef(0);

  const load = useCallback(async (relink?: { result_id: string; club_id?: string; athlete_profile_id?: string }) => {
    const current = ++requestId.current;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/competition/auto-publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ competition_id: competitionId, preview: true, relink }),
      });
      const data = await response.json();
      if (current !== requestId.current) return;
      if (!response.ok || !data.success) throw new Error(data.error || 'Aperçu indisponible');
      setPreview(data);
      if (relink) onChanged();
    } catch (cause) {
      if (current === requestId.current) setError(cause instanceof Error ? cause.message : 'Aperçu indisponible');
    } finally {
      if (current === requestId.current) setBusy(false);
    }
  }, [competitionId, onChanged]);

  useEffect(() => {
    setPreview(null);
    void load();
  }, [competitionId]);

  const problems = preview?.clubs.filter((club) => club.status !== 'ready').length ?? 0;

  return (
    <section className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3" aria-label="Aperçu des destinataires des clubs">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold text-slate-900">Destinataires des clubs médaillés</h2>
          <p className="text-xs text-slate-500">Aperçu seulement : aucun message n’est envoyé.</p>
        </div>
        <div className="flex gap-1">
          <button type="button" onClick={() => void load()} disabled={busy} aria-label="Actualiser l’aperçu" className="p-2 rounded-lg hover:bg-slate-100 disabled:opacity-50">
            <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />
          </button>
          <button type="button" onClick={onClose} aria-label="Fermer l’aperçu" className="p-2 rounded-lg hover:bg-slate-100">
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {error && <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">{error}</p>}
      {busy && !preview && <p className="text-sm text-slate-500">Vérification…</p>}

      {preview && (
        <>
          {!preview.editable && <p className="text-sm text-slate-600">Les résultats sont publiés : les rattachements sont en lecture seule.</p>}
          <p role="status" className="text-sm font-medium text-slate-700">
            {preview.clubs.length === 0 ? 'Aucune médaille enregistrée.'
              : problems === 0 ? 'Tous les clubs médaillés ont un destinataire.'
              : `${problems} club(s) à vérifier.`}
          </p>
          <ul className="space-y-2">
            {preview.clubs.map((club) => (
              <li key={club.key} className={`rounded-xl border p-3 ${club.status === 'ready' ? 'border-slate-200' : 'border-amber-300 bg-amber-50'}`}>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    {club.status === 'ready' ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <AlertTriangle className="w-4 h-4 text-amber-600" />}
                    {club.clubName || 'Club non renseigné'}
                  </span>
                  <span className="text-xs text-slate-600">
                    {STATUS[club.status].label} · 🥇 {club.medals.gold} 🥈 {club.medals.silver} 🥉 {club.medals.bronze}
                  </span>
                </div>
                {club.status !== 'ready' && (
                  <>
                    <p className="text-xs text-slate-600 mt-1">{STATUS[club.status].help}</p>
                    <ul className="mt-2 space-y-2">
                      {club.athletes.map((athlete) => (
                        <li key={athlete.resultId} className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-sm">
                          <span>{athlete.athleteName} <span className="text-slate-500">— {athlete.categoryName}</span></span>
                          {!preview.editable ? null : athlete.linkedByProfile ? (
                            <Link href="/federation-record-linking" className="text-xs text-blue-700 underline">
                              Corriger le rattachement officiel du profil
                            </Link>
                          ) : (
                            <span className="flex flex-col gap-1">
                              {athlete.candidates && athlete.candidates.length > 0 && (
                                <select
                                  aria-label={`Compte athlète de ${athlete.athleteName}`}
                                  disabled={busy}
                                  value=""
                                  onChange={(event) => event.target.value && void load({ result_id: athlete.resultId, athlete_profile_id: event.target.value })}
                                  className="border border-slate-200 rounded-lg px-2 py-1 text-sm bg-white"
                                >
                                  <option value="">Choisir le compte athlète…</option>
                                  {athlete.candidates.map((candidate) => (
                                    <option key={candidate.profileId} value={candidate.profileId}>{candidate.clubLabel}</option>
                                  ))}
                                </select>
                              )}
                              <select
                                aria-label={`Club officiel de ${athlete.athleteName}`}
                                disabled={busy}
                                value=""
                                onChange={(event) => event.target.value && void load({ result_id: athlete.resultId, club_id: event.target.value })}
                                className="border border-slate-200 rounded-lg px-2 py-1 text-sm bg-white"
                              >
                                <option value="">Rattacher à un autre club…</option>
                                {preview.directory.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                              </select>
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </li>
            ))}
          </ul>
          {problems > 0 && (
            <p className="text-xs text-slate-500">
              Activation des comptes et noms des clubs : réservés au super administrateur
              {' '}(<Link href="/super-admin-users" className="underline">utilisateurs</Link>,
              {' '}<Link href="/super-admin-clubs" className="underline">clubs</Link>).
            </p>
          )}
        </>
      )}
    </section>
  );
}
