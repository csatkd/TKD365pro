'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function CoachDedicatedPortalRedirect() {
  const router = useRouter();
  useEffect(() => { router?.replace('/coach-dashboard'); }, [router]);
  return null;
}
