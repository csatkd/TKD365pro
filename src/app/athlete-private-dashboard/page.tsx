'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function AthletePrivateDashboardRedirect() {
  const router = useRouter();
  useEffect(() => {
    router?.replace('/athlete-dashboard');
  }, [router]);
  return null;
}
