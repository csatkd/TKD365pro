import React, { lazy, Suspense, type ComponentType } from 'react';

type Loader<P> = () => Promise<{ default: ComponentType<P> } | ComponentType<P>>;

/** Replacement for next/dynamic built on React.lazy. */
export default function dynamic<P = Record<string, unknown>>(
  loader: Loader<P>,
  opts?: { ssr?: boolean; loading?: () => React.ReactNode },
): ComponentType<P> {
  const Lazy = lazy(async () => {
    const mod: any = await loader();
    return { default: mod.default ?? mod };
  });
  const Fallback = opts?.loading;
  return function DynamicComponent(props: P) {
    return (
      <Suspense fallback={Fallback ? <Fallback /> : null}>
        <Lazy {...(props as any)} />
      </Suspense>
    );
  };
}
