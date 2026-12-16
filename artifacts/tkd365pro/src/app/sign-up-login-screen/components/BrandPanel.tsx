import React, { useEffect, useState } from 'react';
import AppLogo from '@/components/ui/AppLogo';
import { Trophy, Award, BookOpen, Users } from 'lucide-react';
import { getLoginBackgroundUrl } from '@/lib/loginBackground';


const features = [
{ id: 'feat-comp', icon: Trophy, label: 'Compétitions Kyorugi, Poomsae, Casse et Classement National' },
{ id: 'feat-grade', icon: Award, label: 'Passages de grades certifiés (Keup, Poom, Dan)' },
{ id: 'feat-form', icon: BookOpen, label: 'Formations coachs, arbitres, instructeurs & maîtres de salles' },
{ id: 'feat-clubs', icon: Users, label: 'Clubs, Ligues, Pôles, Centres de haute performance & Fédérations' }];


const capabilities = [
{ id: 'cap-comp', label: 'Compétitions & résultats' },
{ id: 'cap-grade', label: 'Passages de grades' },
{ id: 'cap-inscriptions', label: 'Inscriptions & licences' },
{ id: 'cap-reporting', label: 'Suivi fédéral & rapports' }];


export default function BrandPanel() {
  const [loginBackground, setLoginBackground] = useState<string | null>(null);
  const season = new Date().getFullYear();

  useEffect(() => {
    let active = true;
    getLoginBackgroundUrl()
      .then(url => { if (active) setLoginBackground(url); })
      .catch(() => { if (active) setLoginBackground(null); });
    return () => { active = false; };
  }, []);

  return (
    <>
      {/* Mobile / Tablet top banner */}
      <div className="lg:hidden relative overflow-hidden gradient-navy py-7 px-6 sm:px-10">
        <div className="absolute inset-0" aria-hidden="true">
          {loginBackground && (
            <div
              className="absolute inset-0 opacity-20"
              style={{ backgroundImage: `url("${loginBackground}")`, backgroundPosition: 'center', backgroundSize: 'cover' }}
            />
          )}
          {loginBackground && <div className="absolute inset-0 bg-navy-950/45" />}
          <div className="absolute top-0 left-0 w-64 h-64 bg-primary-500/20 rounded-full blur-3xl -translate-x-1/2 -translate-y-1/2" />
          <div className="absolute bottom-0 right-0 w-48 h-48 bg-secondary-600/15 rounded-full blur-3xl translate-x-1/4 translate-y-1/4" />
        </div>
        <div className="relative z-10">
          {/* Logo row */}
          <div className="flex items-center gap-3 mb-5">
            <AppLogo src="/assets/images/tkd365-pro_logo-1787957938428.jpg" size={40} />
            <div>
              <span className="font-800 text-xl text-white tracking-tight font-bold">TKD365 pro</span>
              <p className="text-xs text-navy-200 mt-0.5">Précision & Contrôle</p>
            </div>
          </div>

          <h1 className="text-2xl sm:text-3xl font-800 leading-tight mb-2 text-white font-semibold">
            Le Taekwondo ivoirien,
            <span className="block text-orange-300">organisé avec précision.</span>
          </h1>
          <p className="text-navy-200 text-sm leading-relaxed mb-5 max-w-md">La plateforme officielle de la FITKD pour piloter compétitions, grades et inscriptions.</p>

          <ul className="grid grid-cols-2 gap-x-4 gap-y-2.5 p-3 rounded-xl bg-white/8 border border-white/10 backdrop-blur-sm" aria-label="Fonctionnalités de la plateforme">
            {capabilities.map((item) =>
            <li key={item.id} className="flex items-center gap-2 text-xs sm:text-sm text-navy-100">
                <span className="w-1.5 h-1.5 rounded-full bg-primary-400 shrink-0" aria-hidden="true" />
                {item.label}
              </li>
            )}
          </ul>
        </div>
      </div>
      {/* Desktop side panel */}
      <div className="hidden lg:flex lg:w-[52%] xl:w-[55%] flex-col justify-between relative overflow-hidden">
        {/* Background gradient */}
        <div className="absolute inset-0 gradient-navy" aria-hidden="true" />
        <div className="absolute inset-0" aria-hidden="true">
          {loginBackground && (
            <div
              className="absolute inset-0 opacity-20"
              style={{ backgroundImage: `url("${loginBackground}")`, backgroundPosition: 'center', backgroundSize: 'cover' }}
            />
          )}
          {loginBackground && <div className="absolute inset-0 bg-navy-950/45" />}
          <div className="absolute top-0 left-0 w-[500px] h-[500px] bg-primary-500/20 rounded-full blur-3xl -translate-x-1/3 -translate-y-1/3" />
          <div className="absolute bottom-0 right-0 w-[400px] h-[400px] bg-secondary-600/15 rounded-full blur-3xl translate-x-1/4 translate-y-1/4" />
          <div className="absolute top-1/2 left-1/2 w-72 h-72 bg-primary-400/10 rounded-full blur-2xl -translate-x-1/2 -translate-y-1/2" />
        </div>
        {/* Decorative TKD pattern */}
        <div className="absolute inset-0 opacity-5" aria-hidden="true">
          {[0, 1, 2, 3, 4, 5]?.map((i) =>
          <div
            key={`deco-${i}`}
            className="absolute border border-white rounded-full"
            style={{
              width: `${(i + 1) * 120}px`,
              height: `${(i + 1) * 120}px`,
              top: '50%',
              left: '50%',
              transform: 'translate(-50%, -50%)'
            }} />
          )}
        </div>
        <div className="relative z-10 p-10 xl:p-14">
          {/* Logo */}
          <div className="flex items-center gap-3 mb-12">
            <AppLogo src="/assets/images/tkd365-pro_logo-1787957938428.jpg" size={44} />
            <div>
              <span className="font-800 text-xl text-white tracking-tight font-bold">TKD365 pro</span>
              <p className="text-xs text-navy-200 mt-0.5">Taekwondo & Technologie</p>
            </div>
          </div>

          {/* Hero text */}
          <div className="mb-10 max-w-2xl">
            <p className="text-xs font-700 uppercase tracking-[0.22em] text-orange-300 mb-4">Fédération Ivoirienne de Taekwondo</p>
            <h1 className="text-4xl xl:text-5xl font-800 text-white leading-[1.08] mb-5">
              Le Taekwondo ivoirien,
              <span className="block text-orange-300">organisé avec précision.</span>
            </h1>
            <p className="text-navy-200 text-base leading-relaxed max-w-lg">Une plateforme officielle et fiable pour coordonner compétitions, passages de grades, inscriptions et suivi fédéral.</p>
          </div>


          {/* Feature list */}
          <ul className="space-y-3 mb-10" aria-label="Fonctionnalités principales">
            {features?.map((f) => {const FeatureIcon = f?.icon;
              return (
                <li key={f?.id} className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-white/10 border border-white/10" aria-hidden="true">
                    <FeatureIcon size={16} className="text-primary-400" />
                  </div>
                  <span className="text-sm text-navy-100 font-500">{f?.label}</span>
                </li>);

            })}
          </ul>
        </div>
        {/* Stats bar */}
        <div className="relative z-10 mx-8 xl:mx-12 mb-10 p-5 rounded-xl bg-white/8 border border-white/10 backdrop-blur-sm">
          <p className="text-xs text-navy-200 font-500 uppercase tracking-wider mb-4">Saison {season}</p>
          <ul className="grid grid-cols-2 gap-x-6 gap-y-3" aria-label="Fonctionnalités de la plateforme">
            {capabilities.map((item) =>
            <li key={item.id} className="flex items-center gap-2.5 text-sm text-white">
                <span className="w-1.5 h-1.5 rounded-full bg-primary-400 shrink-0" aria-hidden="true" />
                {item.label}
              </li>
            )}
          </ul>
        </div>
      </div>
    </>);


}