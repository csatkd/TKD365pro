import React from 'react';
import { Database, ExternalLink } from 'lucide-react';
import TopBar from '@/components/TopBar';
import { COUNTRY_PROFILE } from '@/lib/countryProfile';

export default function OfficialDataPending({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <main className="mx-auto max-w-4xl px-4 py-8">
        <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
        <section className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-6 sm:p-8">
          <div className="flex items-start gap-3">
            <Database size={20} className="mt-0.5 shrink-0 text-amber-800" />
            <div>
              <h2 className="font-semibold text-amber-950">Données officielles non raccordées</h2>
              <p className="mt-2 text-sm leading-6 text-amber-900">{description}</p>
              <p className="mt-2 text-sm leading-6 text-amber-900">
                Les exemples historiques ne sont pas présentés comme des dossiers de la
                {` ${COUNTRY_PROFILE.federation.acronym}`}. Cette vue s’activera lorsque les données vérifiées
                seront disponibles.
              </p>
              <a
                href={COUNTRY_PROFILE.federation.website}
                target="_blank"
                rel="noreferrer"
                className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-amber-950 underline underline-offset-2"
              >
                Consulter le site officiel de la FITKD <ExternalLink size={14} />
              </a>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
