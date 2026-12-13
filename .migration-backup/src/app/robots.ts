import { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';

  return {
    rules: [
      {
        userAgent: '*',
        allow: [
          '/',
          '/tkd365-landing',
          '/federation-landing',
          '/competitions',
          '/rankings-leaderboards',
          '/athlete-profile',
          '/events',
          '/athletes',
          '/clubs',
          '/live-leaderboard',
          '/results-rankings',
          '/event-checkout',
          '/kyorugi',
          '/poomsae',
          '/public-registration',
          '/kyorugi-bracket-public',
          '/poomsae-bracket-public',
          '/event-showcase',
          '/athlete-profiles-publiques',
          '/competitions-publiques',
          '/events-publics',
        ],
        disallow: [
          '/api/',
          '/admin/',
          '/staff-admin',
          '/super-admin-',
          '/_next/',
          '/auth/',
          '/account-management',
          '/settings',
          '/staff-audit-changes',
          '/home-dashboard',
          '/analytics-dashboard',
          '/federation-analytics',
          '/coach-dashboard',
          '/athlete-dashboard',
          '/club-dashboard',
          '/referee-dashboard',
          '/operations-dashboard',
          '/oversight-dashboard',
        ],
        crawlDelay: 0.5,
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
