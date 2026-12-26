import { useEffect, useId, useState } from 'react';

const BELT_STEPS = [
  { color: '#f8fafc', edge: '#64748b', knot: '#e2e8f0' },
  { color: '#facc15', edge: '#a16207', knot: '#eab308' },
  { color: '#22c55e', edge: '#166534', knot: '#16a34a' },
  { color: '#3b82f6', edge: '#1e40af', knot: '#2563eb' },
  { color: '#ef4444', edge: '#991b1b', knot: '#dc2626' },
  { color: '#171717', edge: '#020617', knot: '#262626' },
] as const;

interface BeltLoaderProps {
  label?: string;
  size?: number;
  className?: string;
}

export default function BeltLoader({
  label = 'Chargement…',
  size = 112,
  className = '',
}: BeltLoaderProps) {
  const [colorIndex, setColorIndex] = useState(0);
  const belt = BELT_STEPS[colorIndex];
  const shadowId = `belt-shadow-${useId().replaceAll(':', '')}`;

  useEffect(() => {
    const timer = window.setInterval(() => {
      setColorIndex((current) => (current + 1) % BELT_STEPS.length);
    }, 500);

    return () => window.clearInterval(timer);
  }, []);

  return (
    <div
      className={`inline-flex flex-col items-center justify-center gap-2 ${className}`}
      role="status"
      aria-label={label}
      data-testid="belt-loader"
    >
      <svg
        aria-hidden="true"
        width={size}
        height={size * 0.62}
        viewBox="0 0 160 100"
        fill="none"
        className="belt-loader-motion overflow-visible"
      >
        <defs>
          <filter id={shadowId} x="-20%" y="-30%" width="140%" height="170%">
            <feDropShadow dx="0" dy="3" stdDeviation="3" floodColor="#0f172a" floodOpacity=".18" />
          </filter>
        </defs>
        <g filter={`url(#${shadowId})`} stroke={belt.edge} strokeWidth="2.5" strokeLinejoin="round">
          <path
            d="M17 32c18-12 36-12 55 2 19-14 37-14 55-2v18c-18-12-36-12-55 2-19-14-37-14-55-2V32Z"
            fill={belt.color}
            style={{ transition: 'fill 180ms ease, stroke 180ms ease' }}
          />
          <path
            d="m62 46-13 32 12 4 17-29-1-13-15 6Z"
            fill={belt.color}
            style={{ transition: 'fill 180ms ease, stroke 180ms ease' }}
          />
          <path
            d="m81 46 17 32-12 4-17-29 1-13 11 6Z"
            fill={belt.color}
            style={{ transition: 'fill 180ms ease, stroke 180ms ease' }}
          />
          <path
            d="m64 32 17 1 12 11-10 13-18-2-9-12 8-11Z"
            fill={belt.knot}
            style={{ transition: 'fill 180ms ease' }}
          />
          <path d="m64 33 9 11-8 11M81 33l-8 11 10 13" stroke={belt.edge} strokeWidth="2" />
        </g>
      </svg>
      <span className="text-xs font-semibold text-slate-500">{label}</span>
    </div>
  );
}
