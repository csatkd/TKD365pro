'use client';

import { useEffect } from 'react';
import { useRouter } from '@/lib/next-compat/navigation';

export default function MessagingRedirect() {
  const router = useRouter();
  useEffect(() => {
    router?.replace('/messagerie');
  }, [router]);
  return null;
}
