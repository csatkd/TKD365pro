import React, { useEffect, useState } from "react";
import AppLogo from "@/components/ui/AppLogo";
import { Users } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { formatNumberCI } from "@/lib/countryProfile";
import {
  TaekwondoBeltIcon,
  TaekwondoKickIcon,
  TaekwondoPoomsaeIcon,
} from "@/components/TaekwondoIcons";
import { getLoginBackgroundUrl } from "@/lib/loginBackground";

const features = [
  {
    id: "feat-comp",
    icon: TaekwondoKickIcon,
    label: "Compétitions Kyorugi, Poomsae, etc et Classement National",
  },
  {
    id: "feat-grade",
    icon: TaekwondoBeltIcon,
    label: "Passages de grades certifiés (Keup, Poom, Dan)",
  },
  {
    id: "feat-form",
    icon: TaekwondoPoomsaeIcon,
    label: "Formations coachs, arbitres, instructeurs & maîtres de salles",
  },
  {
    id: "feat-clubs",
    icon: Users,
    label: "Fédérations, Ligues, Centres et Clubs",
  },
];

const stats = [
  { id: "bstat-ath", key: "athletes", label: "Athlètes" },
  { id: "bstat-clubs", key: "clubs", label: "Clubs" },
  { id: "bstat-comp", key: "competitions", label: "Compétitions" },
  { id: "bstat-events", key: "events", label: "Événements" },
];

type PlatformStats = Record<(typeof stats)[number]["key"], number | null>;

const EMPTY_PLATFORM_STATS: PlatformStats = {
  athletes: null,
  clubs: null,
  competitions: null,
  events: null,
};

function exactCount(result: { count: number | null; error: unknown }): number | null {
  return result.error || typeof result.count !== "number" ? null : result.count;
}

export default function BrandPanel() {
  const [loginBackground, setLoginBackground] = useState<string | null>(null);
  const [platformStats, setPlatformStats] = useState<PlatformStats>(EMPTY_PLATFORM_STATS);

  useEffect(() => {
    let active = true;
    getLoginBackgroundUrl()
      .then((url) => {
        if (active) setLoginBackground(url);
      })
      .catch(() => {
        if (active) setLoginBackground(null);
      });

    const fetchPlatformStats = async () => {
      try {
        const supabase = createClient();
        const [athletesResult, clubsResult, competitionsResult, eventsResult] = await Promise.all([
          supabase.from("athletes").select("id", { count: "exact", head: true }),
          supabase.from("clubs").select("id", { count: "exact", head: true }),
          supabase.from("competitions").select("id", { count: "exact", head: true }),
          supabase.from("tkd_events").select("id", { count: "exact", head: true }),
        ]);

        if (!active) return;
        setPlatformStats({
          athletes: exactCount(athletesResult),
          clubs: exactCount(clubsResult),
          competitions: exactCount(competitionsResult),
          events: exactCount(eventsResult),
        });
      } catch {
        if (active) setPlatformStats(EMPTY_PLATFORM_STATS);
      }
    };

    void fetchPlatformStats();
    return () => {
      active = false;
    };
  }, []);

  return (
    <>
      {/* Mobile / Tablet top banner */}
      <div className="lg:hidden relative overflow-hidden gradient-navy py-8 px-4 sm:px-10">
        <div className="absolute inset-0" aria-hidden="true">
          <img
            src="/assets/images/taekwondo-team-watermark.webp"
            alt=""
            className="absolute inset-x-0 bottom-0 w-full h-full object-contain object-bottom opacity-[0.13] pointer-events-none"
          />
          {loginBackground && (
            <div
              className="absolute inset-0 opacity-20"
              style={{
                backgroundImage: `url("${loginBackground}")`,
                backgroundPosition: "center",
                backgroundSize: "cover",
              }}
            />
          )}
          {loginBackground && (
            <div className="absolute inset-0 bg-navy-950/45" />
          )}
          <div className="absolute top-0 left-0 w-64 h-64 bg-primary-500/20 rounded-full blur-3xl -translate-x-1/2 -translate-y-1/2" />
          <div className="absolute bottom-0 right-0 w-48 h-48 bg-secondary-600/15 rounded-full blur-3xl translate-x-1/4 translate-y-1/4" />
        </div>
        <div className="relative z-10">
          {/* Logo row */}
          <div className="flex items-center gap-3 mb-5">
            <AppLogo
              src="/assets/images/tkd365-pro_logo-1787957938428.jpg"
              size={40}
            />
            <div>
              <span className="font-800 text-xl text-white tracking-tight font-bold">
                TKD365 pro
              </span>
              <p className="text-xs text-navy-200 mt-0.5">
                Précision & Contrôle
              </p>
            </div>
          </div>

          {/* Hero text */}
          <h1 className="text-2xl sm:text-3xl font-800 leading-tight mb-2 text-white font-semibold text-center">
            Gérez sans stress votre{" "}
            <span className="block text-gradient-orange">
              fédération, ligue, club, centre, évènement sportif
              <br />
              &nbsp;et autres activités de
            </span>{" "}
            Taekwondo avec professionnalisme
          </h1>
          <p className="text-navy-200 text-sm leading-relaxed mb-5 mx-auto w-full max-w-full text-center">
            [ Le tout sur une seule plateforme fiable et évolutive ]
          </p>

          {/* Stats row */}
          <dl
            className="grid grid-cols-4 gap-2 p-3 rounded-xl bg-white/8 border border-white/10 backdrop-blur-sm"
            aria-label="Statistiques de la plateforme"
          >
            {stats.map((s) => (
              <div key={s.id} className="text-center">
                <dt className="text-[10px] sm:text-xs text-navy-200 mt-0.5 order-2">
                  {s.label}
                </dt>
                <dd className="text-base sm:text-lg font-800 text-white font-tabular order-1">
                  {platformStats[s.key] === null ? "—" : formatNumberCI(platformStats[s.key]!)}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
      {/* Desktop side panel */}
      <div className="hidden lg:flex lg:w-[52%] xl:w-[55%] flex-col justify-start gap-6 relative overflow-hidden">
        {/* Background gradient */}
        <div className="absolute inset-0 gradient-navy" aria-hidden="true" />
        <div className="absolute inset-0" aria-hidden="true">
          <img
            src="/assets/images/taekwondo-team-watermark.webp"
            alt=""
            className="absolute inset-x-0 bottom-0 w-full h-full object-contain object-bottom opacity-[0.13] pointer-events-none"
          />
          {loginBackground && (
            <div
              className="absolute inset-0 opacity-20"
              style={{
                backgroundImage: `url("${loginBackground}")`,
                backgroundPosition: "center",
                backgroundSize: "cover",
              }}
            />
          )}
          {loginBackground && (
            <div className="absolute inset-0 bg-navy-950/45" />
          )}
          <div className="absolute top-0 left-0 w-[500px] h-[500px] bg-primary-500/20 rounded-full blur-3xl -translate-x-1/3 -translate-y-1/3" />
          <div className="absolute bottom-0 right-0 w-[400px] h-[400px] bg-secondary-600/15 rounded-full blur-3xl translate-x-1/4 translate-y-1/4" />
          <div className="absolute top-1/2 left-1/2 w-72 h-72 bg-primary-400/10 rounded-full blur-2xl -translate-x-1/2 -translate-y-1/2" />
        </div>
        {/* Decorative TKD pattern */}
        <div className="absolute inset-0 opacity-5" aria-hidden="true">
          {[0, 1, 2, 3, 4, 5]?.map((i) => (
            <div
              key={`deco-${i}`}
              className="absolute border border-white rounded-full"
              style={{
                width: `${(i + 1) * 120}px`,
                height: `${(i + 1) * 120}px`,
                top: "50%",
                left: "50%",
                transform: "translate(-50%, -50%)",
              }}
            />
          ))}
        </div>
        <div className="relative z-10 pt-10 px-10 xl:pt-14 xl:px-14">
          {/* Logo */}
          <div className="flex items-center gap-3 mb-12">
            <AppLogo
              src="/assets/images/tkd365-pro_logo-1787957938428.jpg"
              size={44}
            />
            <div>
              <span className="font-800 text-xl text-white tracking-tight font-bold">
                TKD365 pro
              </span>
              <p className="text-xs text-navy-200 mt-0.5">
                Taekwondo & Technologie
              </p>
            </div>
          </div>

          {/* Hero text */}
          <div className="mb-10">
            <h1 className="text-4xl xl:text-5xl font-800 text-white leading-tight mb-4 text-center">
              Gérez sans stress votre
              <span className="block text-gradient-orange">
                fédération, ligue, club, centre, évènement sportif et autres
                activités de
              </span>
              Taekwondo avec professionnalisme
            </h1>
            <p className="text-navy-200 text-base leading-relaxed mx-auto w-full max-w-2xl text-center">
              [ Le tout sur une seule plateforme fiable et évolutive ]
            </p>
          </div>

          {/* Feature list */}
          <ul
            className="space-y-3"
            aria-label="Fonctionnalités principales"
          >
            {features?.map((f) => {
              const FeatureIcon = f?.icon;
              return (
                <li key={f?.id} className="flex items-center gap-3">
                  <div
                    className="p-2 rounded-lg bg-white/10 border border-white/10"
                    aria-hidden="true"
                  >
                    <FeatureIcon size={16} className="text-primary-400" />
                  </div>
                  <span className="text-sm text-navy-100 font-500">
                    {f?.label}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
        {/* Stats bar */}
        <div className="relative z-10 mx-8 xl:mx-12 mb-10 p-5 rounded-xl bg-white/8 border border-white/10 backdrop-blur-sm">
          <p className="text-xs text-navy-200 font-500 uppercase tracking-wider mb-4">
            Données de la plateforme
          </p>
          <dl
            className="grid grid-cols-4 gap-4"
            aria-label="Statistiques de la plateforme"
          >
            {stats.map((s) => (
              <div key={s.id} className="text-center">
                <dt className="text-xs text-navy-200 mt-0.5">{s.label}</dt>
                <dd className="text-xl font-800 text-white font-tabular">
                  {platformStats[s.key] === null ? "—" : formatNumberCI(platformStats[s.key]!)}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </>
  );
}
