'use client';
import React from 'react';
import { useMediaUrl } from '@/lib/mediaLibrary';

/** An <img> that accepts either an external URL or a media library reference. */
export default function MediaImage({
  value,
  alt,
  className,
  showError = true
}: {
  value: string;
  alt: string;
  className?: string;
  showError?: boolean;
}) {
  const { url, failed } = useMediaUrl(value);
  if (failed && showError) {
    return <span className="flex h-full w-full items-center justify-center bg-gray-100 p-1 text-center text-[10px] text-gray-500">Image indisponible</span>;
  }
  return url ? <img src={url} alt={alt} className={className} loading="lazy" /> : null;
}
