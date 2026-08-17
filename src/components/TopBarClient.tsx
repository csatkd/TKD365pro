'use client';
import dynamic from 'next/dynamic';

const TopBar = dynamic(() => import('@/components/TopBar'), { ssr: false });

export default TopBar;
