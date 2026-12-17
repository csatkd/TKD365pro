'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Building2, ExternalLink, MapPin, Search } from 'lucide-react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { COUNTRY_PROFILE } from '@/lib/countryProfile';
import EntityVisual from '@/components/EntityVisual';

interface ClubRecord {
  id: string;
  name: string;
  code: string | null;
  city: string | null;
  ligue_name: string | null;
  logo_url?: string | null;
}

export default function ClubsDirectoryPage() {
  const [clubs, setClubs] = useState<ClubRecord[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;

    async function loadClubs() {
      const supabase = createClient();
      const resultWithLogo = await supabase
        .from('clubs')
        .select('id,name,code,city,ligue_name,logo_url')
        .eq('status', 'actif')
        .order('name');
      const missingLogoColumn = resultWithLogo.error &&
        (resultWithLogo.error.code === '42703' ||
          (resultWithLogo.error.message.includes('logo_url') && /column|schema cache|does not exist/i.test(resultWithLogo.error.message)));
      let error = resultWithLogo.error;
      let clubsData = (resultWithLogo.data ?? []) as ClubRecord[];
      if (missingLogoColumn) {
        const resultWithoutLogo = await supabase
          .from('clubs')
          .select('id,name,code,city,ligue_name')
          .eq('status', 'actif')
          .order('name');
        error = resultWithoutLogo.error;
        clubsData = (resultWithoutLogo.data ?? []) as ClubRecord[];
      }

      if (!active) return;
      if (error) {
        setFailed(true);
      } else {
        setClubs(clubsData);
      }
      setLoading(false);
    }

    void loadClubs();
    return () => {
      active = false;
    };
  }, []);

  const filteredClubs = useMemo(() => {
    const query = search.trim().toLocaleLowerCase(COUNTRY_PROFILE.locale);
    if (!query) return clubs;
    return clubs.filter((club) =>
      [club.name, club.code, club.city, club.ligue_name]
        .filter(Boolean)
        .some((value) => value!.toLocaleLowerCase(COUNTRY_PROFILE.locale).includes(query)),
    );
  }, [clubs, search]);

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <main className="mx-auto max-w-6xl px-4 py-8">
        <div className="mb-7 rounded-2xl bg-gradient-to-br from-navy-900 to-primary-800 p-6 text-white sm:p-8">
          <div className="mb-3 flex items-center gap-2 text-sm text-white/75">
            <Building2 size={17} />
            <span>{COUNTRY_PROFILE.federation.name} ({COUNTRY_PROFILE.federation.acronym})</span>
          </div>
          <h1 className="text-2xl font-bold sm:text-3xl">Annuaire des clubs affiliés</h1>
          <p className="mt-2 max-w-2xl text-sm text-white/80">
            Les clubs affichés proviennent du registre actif de la plateforme. Aucun club ni contact
            n’est ajouté sans source vérifiée.
          </p>
        </div>

        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-slate-600" aria-live="polite">
            {loading ? 'Chargement du registre…' : `${filteredClubs.length} club${filteredClubs.length === 1 ? '' : 's'}`}
          </p>
          <label className="relative block w-full sm:max-w-sm">
            <Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Rechercher un club ou une commune"
              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-3 text-sm outline-none focus:border-primary-400 focus:ring-2 focus:ring-primary-100"
              aria-label="Rechercher un club ou une commune"
            />
          </label>
        </div>

        {failed ? (
          <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
            Le registre des clubs n’est pas accessible pour le moment. La page ne remplace pas cette
            source par des exemples.
          </section>
        ) : !loading && filteredClubs.length === 0 ? (
          <section className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
            <Building2 size={28} className="mx-auto mb-3 text-slate-400" />
            <h2 className="font-semibold text-slate-800">
              {clubs.length ? 'Aucun résultat pour cette recherche' : 'Aucun club actif dans le registre'}
            </h2>
            <p className="mx-auto mt-2 max-w-xl text-sm text-slate-500">
              Consultez le site de la FITKD pour les informations publiques sur les clubs affiliés.
            </p>
            <a
              href={COUNTRY_PROFILE.federation.website}
              target="_blank"
              rel="noreferrer"
              className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-primary-700 hover:underline"
            >
              Site officiel de la FITKD <ExternalLink size={14} />
            </a>
          </section>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredClubs.map((club) => (
              <li key={club.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-center gap-3">
                  <EntityVisual kind="club" name={club.name} imageUrl={club.logo_url} className="h-12 w-12 shrink-0 border border-slate-200 bg-slate-50" />
                  <div className="min-w-0">
                    <h2 className="font-semibold text-slate-900">{club.name}</h2>
                    {club.code && <p className="mt-1 text-xs text-slate-500">Code : {club.code}</p>}
                  </div>
                </div>
                <div className="mt-4 space-y-2 text-sm text-slate-600">
                  {club.city && (
                    <p className="flex items-center gap-2"><MapPin size={15} />{club.city}</p>
                  )}
                  {club.ligue_name && <p>{club.ligue_name}</p>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
