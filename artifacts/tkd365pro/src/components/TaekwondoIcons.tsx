import type { SVGProps } from 'react';

type TaekwondoIconProps = SVGProps<SVGSVGElement> & { size?: number };

export function TaekwondoKickIcon({ size = 24, ...props }: TaekwondoIconProps) {
  return (
    <svg
      viewBox="0 0 48 48"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      <circle cx="31" cy="7.5" r="3.5" />
      <path d="M28.5 12 23 17l-2 8 8 2" />
      <path d="m24 16-8-4-5 4" />
      <path d="m25 16 7 4 6-4" />
      <path d="m29 27 9-6 7-1 2 3-8 2-8 7" />
      <path d="m21 25-5 8-7 5-3 5" />
      <path d="m32 31-4 7 1 5" />
      <path d="m6 43 5 1" />
    </svg>
  );
}

export function TaekwondoPoomsaeIcon({ size = 24, ...props }: TaekwondoIconProps) {
  return (
    <svg
      viewBox="0 0 48 48"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      <circle cx="24" cy="7" r="3.5" />
      <path d="M24 11v13" />
      <path d="m22 14-8 4 3 6 7-4 7 4 3-6-8-4" />
      <path d="m24 24-8 6-6 1" />
      <path d="m24 24 8 6 7 1" />
      <path d="m10 31-3 5m32-5 3 5" />
      <path d="M19 21h10" />
    </svg>
  );
}

export function TaekwondoBoardBreakIcon({ size = 24, ...props }: TaekwondoIconProps) {
  return (
    <svg
      viewBox="0 0 48 48"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      <path d="M5 31h15m8 0h15" />
      <path d="m20 27 4 4-4 4m8-8-4 4 4 4" />
      <path d="m10 23 7-6 7 2 4 4" />
      <path d="m22 19 6-6 5 1 4 4" />
      <path d="m28 14 5-4 6 2" />
      <path d="m16 24-3 8-5 6" />
      <path d="m8 38-4 2" />
      <path d="m38 23 3-3 3 2" />
    </svg>
  );
}

export function TaekwondoBeltIcon({ size = 24, ...props }: TaekwondoIconProps) {
  return (
    <svg
      viewBox="0 0 48 48"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      <path d="M5 17h38v9H5z" />
      <path d="m21 17 3 5-4 7-5-5 3-7" />
      <path d="m27 17-3 5 4 7 5-5-3-7" />
      <path d="M24 22v5" />
    </svg>
  );
}
