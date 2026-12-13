'use client';
import React, { useState, useEffect } from 'react';
import Link from '@/lib/next-compat/link';
import TopBar from '@/components/TopBar';
import { useAuth } from '@/contexts/AuthContext';
import { Bell, Play, Target, Trophy, RotateCcw, CheckCircle2, ChevronRight, Info } from 'lucide-react';
import {
  AlertKind,
  AlertPreferences,
  DEFAULT_ALERT_PREFERENCES,
  loadAlertPreferences,
  saveAlertPreferences } from
'@/lib/alertPreferences';
import Icon from '@/components/ui/AppIcon';


interface AlertOption {
  key: AlertKind;
  label: string;
  desc: string;
  icon: React.ElementType;
  iconWrap: string;
}

const OPTIONS: AlertOption[] = [
{
  key: 'starting',
  label: 'Début de match',
  desc: 'Être prévenu quand un combat de vos athlètes va commencer ou démarre.',
  icon: Play,
  iconWrap: 'bg-orange-50 border-orange-200 text-orange-600'
},
{
  key: 'score',
  label: 'Score enregistré',
  desc: 'Être prévenu à chaque fois qu\u2019un score est saisi pendant un combat.',
  icon: Target,
  iconWrap: 'bg-blue-50 border-blue-200 text-blue-600'
},
{
  key: 'final',
  label: 'Résultat final',
  desc: 'Être prévenu dès qu\u2019un résultat est confirmé et le combat terminé.',
  icon: Trophy,
  iconWrap: 'bg-emerald-50 border-emerald-200 text-emerald-600'
}];


export default function AlertPreferencesPage() {
  const { profile } = useAuth();
  const userId = profile?.id ?? null;
  const [prefs, setPrefs] = useState<AlertPreferences>(DEFAULT_ALERT_PREFERENCES);
  const [loaded, setLoaded] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);

  useEffect(() => {
    setPrefs(loadAlertPreferences(userId));
    setLoaded(true);
  }, [userId]);

  useEffect(() => {
    if (!savedFlash) return;
    const t = setTimeout(() => setSavedFlash(false), 1800);
    return () => clearTimeout(t);
  }, [savedFlash]);

  const update = (next: AlertPreferences) => {
    setPrefs(next);
    saveAlertPreferences(userId, next);
    setSavedFlash(true);
  };

  const toggle = (key: AlertKind) => update({ ...prefs, [key]: !prefs[key] });
  const setAll = (value: boolean) => update({ starting: value, score: value, final: value });
  const activeCount = Object.values(prefs).filter(Boolean).length;

  return (
    <div className="min-h-screen bg-navy-50 font-dm-sans">
      <TopBar />
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-primary-50 border border-primary-200 flex items-center justify-center">
              <Bell size={20} className="text-primary-600" />
            </div>
            <div>
              <h1 className="text-xl font-700 text-navy-800">Préférences d&apos;alertes</h1>
              <p className="text-sm text-navy-500">Choisissez les alertes de combat affichées dans l&apos;application.</p>
            </div>
          </div>
          <div
            className={`flex items-center gap-1.5 text-xs font-600 px-3 py-1.5 rounded-full transition-opacity ${savedFlash ? 'bg-emerald-50 text-emerald-700 opacity-100' : 'opacity-0'}`}
            role="status"
            aria-live="polite">
            <CheckCircle2 size={13} /> Préférences enregistrées
          </div>
        </div>

        <section className="bg-white rounded-2xl border border-navy-100 card-shadow overflow-hidden" aria-label="Alertes dans l'application">
          <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-navy-100">
            <div>
              <h2 className="text-sm font-700 text-navy-800">Alertes dans l&apos;application</h2>
              <p className="text-[11px] text-navy-500">
                {activeCount} sur {OPTIONS.length} activée{activeCount > 1 ? 's' : ''}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setAll(true)}
                className="px-3 py-1.5 rounded-lg text-xs font-600 text-primary-700 bg-primary-50 hover:bg-primary-100 transition-colors min-h-[32px]">
                Tout activer
              </button>
              <button
                type="button"
                onClick={() => setAll(false)}
                className="px-3 py-1.5 rounded-lg text-xs font-600 text-navy-600 bg-navy-50 hover:bg-navy-100 transition-colors min-h-[32px]">
                Tout désactiver
              </button>
            </div>
          </div>

          {!loaded ?
          <div className="p-4 space-y-2 animate-pulse">
              <div className="h-16 bg-navy-50 rounded-xl" />
              <div className="h-16 bg-navy-50 rounded-xl" />
              <div className="h-16 bg-navy-50 rounded-xl" />
            </div> :

          <ul className="divide-y divide-navy-50">
              {OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const on = prefs[opt.key];
              return (
                <li key={opt.key} className="flex items-center gap-3 px-4 py-4">
                    <div className={`shrink-0 w-10 h-10 rounded-lg border flex items-center justify-center ${opt.iconWrap}`}>
                      <Icon size={17} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-700 text-navy-800">{opt.label}</p>
                      <p className="text-xs text-navy-500 mt-0.5 leading-relaxed">{opt.desc}</p>
                    </div>
                    <button
                    type="button"
                    role="switch"
                    aria-checked={on}
                    aria-label={opt.label}
                    onClick={() => toggle(opt.key)}
                    className={`relative shrink-0 w-12 h-7 rounded-full transition-colors ${on ? 'bg-primary-600' : 'bg-navy-200'}`}>
                      <span
                      className={`absolute top-0.5 left-0.5 w-6 h-6 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-5' : 'translate-x-0'}`} />
                    </button>
                  </li>);

            })}
            </ul>
          }
        </section>

        <div className="flex items-start gap-2 text-xs text-navy-500 bg-white rounded-xl border border-navy-100 px-4 py-3">
          <Info size={14} className="shrink-0 mt-0.5 text-navy-400" />
          <p className="leading-relaxed">
            Ces préférences concernent uniquement les alertes affichées dans l&apos;application et sont enregistrées sur cet appareil.
            Les envois par email et SMS ne sont pas inclus.
          </p>
        </div>

        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => update({ ...DEFAULT_ALERT_PREFERENCES })}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-600 text-navy-600 hover:bg-navy-100 transition-colors min-h-[36px]">
            <RotateCcw size={13} /> Rétablir les valeurs par défaut
          </button>
          <Link
            href="/home-dashboard"
            className="inline-flex items-center gap-1 px-4 py-2 rounded-lg bg-primary-600 text-white text-xs font-700 hover:bg-primary-700 transition-colors min-h-[36px]">
            Voir mes alertes <ChevronRight size={13} />
          </Link>
        </div>
      </div>
    </div>);

}
