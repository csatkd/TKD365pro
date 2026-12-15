'use client';

import React from 'react';
import { ArrowRight, BarChart3, Database, ExternalLink } from 'lucide-react';
import Link from '@/lib/next-compat/link';
import TopBar from '@/components/TopBar';
import { COUNTRY_PROFILE } from '@/lib/countryProfile';

export default function AiPerformanceDashboardPage() {
  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <main className="mx-auto max-w-5xl px-4 py-8">
        <header className="rounded-2xl bg-gradient-to-br from-navy-950 to-primary-800 p-6 text-white sm:p-8">
          <div className="mb-3 flex items-center gap-2 text-sm text-white/75">
            <BarChart3 size={17} />
            <span>{COUNTRY_PROFILE.federation.acronym}</span>
          </div>
          <h1 className="text-2xl font-bold sm:text-3xl">Analyse des performances</h1>
          <p className="mt-2 max-w-2xl text-sm text-white/80">
            Les indicateurs et prévisions seront calculés à partir des résultats homologués de la
            plateforme, et non de données de démonstration.
          </p>
        </header>

        <section className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-6 sm:p-8">
          <div className="flex items-start gap-3">
            <Database className="mt-0.5 shrink-0 text-amber-800" size={20} />
            <div>
              <h2 className="font-semibold text-amber-950">Aucune source de résultats n’est raccordée ici</h2>
              <p className="mt-2 text-sm leading-6 text-amber-900">
                Les anciens exemples de clubs, d’athlètes et de statistiques ne sont pas présentés
                comme des données de la FITKD. Ouvrez les résultats réels ou le calendrier publié
                pour consulter les données disponibles.
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                <Link href="/results-rankings" className="inline-flex items-center gap-2 rounded-lg bg-amber-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-amber-950">
                  Résultats et classements <ArrowRight size={15} />
                </Link>
                <a href={COUNTRY_PROFILE.federation.website} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-lg border border-amber-300 bg-white px-4 py-2.5 text-sm font-semibold text-amber-950 hover:bg-amber-100">
                  Site officiel <ExternalLink size={14} />
                </a>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
