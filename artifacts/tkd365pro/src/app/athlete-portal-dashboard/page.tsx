'use client';
import { useEffect } from 'react';
import { useRouter } from '@/lib/next-compat/navigation';

export default function AthletePortalDashboardRedirect() {
  const router = useRouter();
  useEffect(() => {
    router?.replace('/athlete-dashboard');
  }, [router]);
  return null;
}
