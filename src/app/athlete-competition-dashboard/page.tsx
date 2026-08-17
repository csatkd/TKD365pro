'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function AthleteCompetitionDashboardRedirect() {
  const router = useRouter();
  useEffect(() => {
    router?.replace('/athlete-dashboard');
  }, [router]);
  return null;
}
