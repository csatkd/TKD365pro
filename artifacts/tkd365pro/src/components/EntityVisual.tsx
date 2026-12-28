import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { resolveRegistrationDocument } from '@/lib/registrationDocuments';
import { Award, Building2, GraduationCap, Shield, ShieldCheck, UserRound } from 'lucide-react';

export type EntityVisualKind = 'federation' | 'league' | 'club' | 'athlete' | 'referee' | 'official' | 'coach' | 'member';

export function getEntityVisualKind(role?: string | null): EntityVisualKind {
  const normalized = role?.trim().toLocaleLowerCase() ?? '';
  if (normalized === 'federation' || normalized === 'fédération') return 'federation';
  if (normalized === 'ligue' || normalized === 'league') return 'league';
  if (normalized === 'club') return 'club';
  if (normalized === 'arbitre' || normalized === 'referee') return 'referee';
  if (normalized === 'coach' || normalized === 'entraîneur' || normalized === 'entraineur') return 'coach';
  if (normalized === 'officiel' || normalized === 'official' || normalized === 'maitre' || normalized === 'maître') return 'official';
  if (normalized === 'athlete' || normalized === 'athlète') return 'athlete';
  return 'member';
}

interface EntityVisualProps {
  kind: EntityVisualKind;
  name: string;
  imageUrl?: string | null;
  className?: string;
  shape?: 'circle' | 'square';
  fit?: 'cover' | 'contain';
}

const VISUALS: Record<EntityVisualKind, { label: string; colors: string; icon: typeof UserRound }> = {
  federation: { label: 'fédération', colors: 'from-blue-700 to-indigo-800', icon: ShieldCheck },
  league: { label: 'ligue', colors: 'from-emerald-600 to-teal-700', icon: Shield },
  club: { label: 'club', colors: 'from-orange-500 to-red-600', icon: Building2 },
  athlete: { label: 'athlète', colors: 'from-orange-500 to-amber-600', icon: UserRound },
  referee: { label: 'arbitre', colors: 'from-blue-700 to-sky-700', icon: ShieldCheck },
  official: { label: 'officiel', colors: 'from-indigo-600 to-violet-700', icon: Shield },
  coach: { label: 'coach', colors: 'from-teal-600 to-cyan-700', icon: GraduationCap },
  member: { label: 'membre', colors: 'from-slate-600 to-slate-800', icon: Award },
};

function initialsFromName(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length > 1) return `${words[0][0]}${words[words.length - 1][0]}`.toLocaleUpperCase();
  return words[0]?.slice(0, 2).toLocaleUpperCase() || '';
}

export default function EntityVisual({
  kind,
  name,
  imageUrl,
  className = 'h-10 w-10',
  shape = kind === 'club' || kind === 'league' || kind === 'federation' ? 'square' : 'circle',
  fit = kind === 'club' || kind === 'league' || kind === 'federation' ? 'contain' : 'cover',
}: EntityVisualProps) {
  const [imageFailed, setImageFailed] = useState(false);
  const visual = VISUALS[kind];
  const initials = initialsFromName(name);

  const privateImage = !!imageUrl && (imageUrl.startsWith('tkd-doc:') || /\/storage\/v1\/object\/(?:public|sign|authenticated)\/(?:athlete-files|athlete-certificates|athlete-documents)\//.test(imageUrl));
  const [resolved, setResolved] = useState<{ref: string; signed: string} | null>(null);
  const shownImage = privateImage ? (resolved?.ref === imageUrl ? resolved.signed : null) : imageUrl;
  useEffect(() => {
    let live = true;
    let localUrl: string | null = null;
    setImageFailed(false);
    setResolved(null);
    if (privateImage && imageUrl) resolveRegistrationDocument(createClient(), imageUrl)
      .then(signed => { if (live) { localUrl=signed; setResolved({ref: imageUrl, signed}); } else URL.revokeObjectURL(signed); })
      .catch(() => { if (live) setImageFailed(true); });
    return () => { live = false; if(localUrl) URL.revokeObjectURL(localUrl); };
  }, [imageUrl, privateImage]);

  return (
    <div
      role="img"
      aria-label={shownImage && !imageFailed ? `Image de ${visual.label} : ${name}` : `Visuel automatique de ${visual.label}${name ? ` : ${name}` : ''}`}
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden bg-gradient-to-br ${visual.colors} text-white ${shape === 'circle' ? 'rounded-full' : 'rounded-xl'} ${className}`}
    >
      {shownImage && !imageFailed ? (
        <img
          src={shownImage}
          alt=""
          aria-hidden="true"
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setImageFailed(true)}
          className={`absolute inset-0 h-full w-full bg-white ${fit === 'contain' ? 'object-contain' : 'object-cover'} ${shape === 'circle' ? 'rounded-full' : 'rounded-xl'}`}
        />
      ) : initials ? (
        <>
          <visual.icon aria-hidden="true" className="absolute right-0.5 top-0.5 h-1/2 w-1/2 opacity-20" />
          <span aria-hidden="true" className="relative text-xs font-extrabold tracking-wide">{initials}</span>
        </>
      ) : (
        <visual.icon aria-hidden="true" className="h-1/2 w-1/2 opacity-90" />
      )}
    </div>
  );
}
