import type { Metadata } from 'next';

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'),
  title: 'TKD365 — Plateforme de Gestion du Taekwondo | Kyorugi, Poomsae, Compétitions',
  description: 'TKD365 est la plateforme tout-en-un pour la gestion des compétitions de taekwondo : inscriptions, brackets, scoring live PSS Daedo & KPNP, pesée, arbitrage, classements et résultats en temps réel.',
  keywords: ['taekwondo', 'kyorugi', 'poomsae', 'compétition', 'gestion', 'fédération', 'brackets', 'scoring', 'PSS Daedo', 'KPNP', 'passage de grade', 'formation'],
  openGraph: {
    title: 'TKD365 — Plateforme de Gestion du Taekwondo',
    description: 'Gérez vos compétitions Kyorugi, Poomsae, Casse et Démonstration avec TKD365 : inscriptions, brackets automatiques, scoring live et classements en temps réel.',
    url: '/tkd365-landing',
    type: 'website',
    locale: 'fr_FR',
    images: [
      {
        url: '/assets/images/app_logo.png',
        width: 1200,
        height: 630,
        alt: 'TKD365 — Plateforme de gestion du taekwondo',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'TKD365 — Plateforme de Gestion du Taekwondo',
    description: 'La plateforme tout-en-un pour la gestion des compétitions de taekwondo.',
    images: ['/assets/images/app_logo.png'],
  },
  alternates: {
    canonical: '/tkd365-landing',
  },
};

export default function TKD365LandingLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
