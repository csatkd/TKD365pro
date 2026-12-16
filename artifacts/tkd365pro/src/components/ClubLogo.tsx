import React, { useState } from 'react';
import { Building2 } from 'lucide-react';

export function getClubLogoSrc(logoPath: string | null | undefined): string | null {
  if (!logoPath?.startsWith('/objects/uploads/')) return null;
  const objectPath = logoPath
    .slice('/objects/'.length)
    .split('/')
    .map(encodeURIComponent)
    .join('/');
  return `/api/storage/objects/${objectPath}`;
}

export default function ClubLogo({
  logoUrl,
  clubName,
  className = 'h-10 w-10',
}: {
  logoUrl?: string | null;
  clubName: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const src = getClubLogoSrc(logoUrl);

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-current/10 bg-white/10 ${className}`}
      role="img"
      aria-label={`Logo de ${clubName}`}
    >
      {src && !failed ? (
        <img
          src={src}
          alt=""
          className="h-full w-full object-contain"
          loading="lazy"
          onError={() => setFailed(true)}
        />
      ) : (
        <Building2 className="h-1/2 w-1/2 opacity-50" aria-hidden="true" />
      )}
    </span>
  );
}
