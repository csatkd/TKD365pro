'use client';
import dynamic from '@/lib/next-compat/dynamic';

const TopBar = dynamic(() => import('@/components/TopBar'), { ssr: false });

export default TopBar;
