'use client';

import React, { lazy, memo, Suspense, useMemo } from 'react';
import AppImage from './AppImage';

const AppIcon = lazy(() => import('./AppIcon'));

interface AppLogoProps {
  src?: string; // Image source (optional)
  iconName?: string; // Icon name when no image
  size?: number; // Size for icon/image
  className?: string; // Additional classes
  onClick?: () => void; // Click handler
}

const AppLogo = memo(function AppLogo({
  src = '/assets/images/tkd365-pro_logo-1787957938428.jpg',
  iconName = 'SparklesIcon',
  size = 64,
  className = '',
  onClick,
}: AppLogoProps) {
  // Memoize className calculation
  const containerClassName = useMemo(() => {
    const classes = ['flex items-center'];
    if (onClick) classes.push('cursor-pointer hover:opacity-80 transition-opacity');
    if (className) classes.push(className);
    return classes.join(' ');
  }, [onClick, className]);

  return (
    <div className={containerClassName} onClick={onClick}>
      {/* Show image if src provided, otherwise show icon */}
      {src ? (
        <AppImage
          src={src}
          alt="Logo" 
          width={size}
          height={size}
          className="flex-shrink-0"
          priority={true}
          unoptimized={src.endsWith('.svg')}
        />
      ) : (
        <Suspense
          fallback={
            <span
              aria-hidden="true"
              className="inline-flex flex-shrink-0 items-center justify-center"
              style={{ width: size, height: size }}
            />
          }
        >
          <AppIcon name={iconName} size={size} className="flex-shrink-0" />
        </Suspense>
      )}
    </div>
  );
});

export default AppLogo;
