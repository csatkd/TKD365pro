'use client';

import React from 'react';
import { ExternalLink, Globe, Mail, MapPin, Phone, Shield } from 'lucide-react';
import TopBar from '@/components/TopBar';
import { COUNTRY_PROFILE } from '@/lib/countryProfile';

export default function FederationProfilePage() {
  const federation = COUNTRY_PROFILE.federation;
  const contacts = [
    { label: 'Site officiel', value: federation.website, icon: Globe, href: federation.website },
    { label: 'Adresse e-mail', value: federation.email, icon: Mail, href: `mailto:${federation.email}` },
    { label: 'Téléphone', value: federation.phone, icon: Phone, href: `tel:${federation.phone.replace(/[^\d+]/g, '')}` },
    { label: 'Adresse publiée', value: federation.address, icon: MapPin },
  ];

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <main className="mx-auto max-w-4xl px-4 py-8">
        <section className="rounded-3xl bg-gradient-to-br from-navy-950 to-primary-800 p-7 text-white sm:p-10">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-sm text-white/85">
            <Shield size={15} /> Profil institutionnel
          </div>
          <h1 className="text-3xl font-bold sm:text-4xl">{federation.name}</h1>
          <p className="mt-2 text-lg text-white/80">{federation.acronym} · {COUNTRY_PROFILE.name}</p>
          <p className="mt-5 max-w-2xl text-sm leading-6 text-white/80">
            Cette fiche reprend uniquement l’identité et les coordonnées publiées sur le site officiel.
            Les effectifs, clubs, résultats, dirigeants, tarifs et règles de grades ne sont pas affichés
            ici sans source vérifiée.
          </p>
        </section>

        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 sm:p-7">
          <h2 className="text-lg font-semibold text-slate-900">Coordonnées publiques</h2>
          <dl className="mt-4 divide-y divide-slate-100">
            {contacts.map(({ label, value, icon: Icon, href }) => (
              <div key={label} className="flex gap-3 py-4 first:pt-0 last:pb-0">
                <Icon size={18} className="mt-0.5 shrink-0 text-primary-700" />
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</dt>
                  <dd className="mt-1 text-sm text-slate-800">
                    {href ? (
                      <a href={href} target={href.startsWith('http') ? '_blank' : undefined} rel={href.startsWith('http') ? 'noreferrer' : undefined} className="inline-flex items-center gap-1.5 font-medium text-primary-700 hover:underline">
                        {value}
                        {href.startsWith('http') && <ExternalLink size={13} />}
                      </a>
                    ) : value}
                  </dd>
                </div>
              </div>
            ))}
          </dl>
          <p className="mt-6 text-xs text-slate-500">
            Source : <a href={COUNTRY_PROFILE.sources.federation} target="_blank" rel="noreferrer" className="font-medium text-primary-700 hover:underline">{COUNTRY_PROFILE.sources.federation}</a>
            {' '}· vérifiée le {COUNTRY_PROFILE.sources.localitiesVerifiedAt}
          </p>
        </section>
      </main>
    </div>
  );
}
