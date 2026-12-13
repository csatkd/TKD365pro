import { useMemo } from 'react';
import { useLocation, useSearch } from 'wouter';
import { navigate } from 'wouter/use-browser-location';

/** Replacement for next/navigation's useRouter, backed by wouter. */
export function useRouter() {
  return useMemo(
    () => ({
      push: (href: string, _opts?: { scroll?: boolean }) => {
        navigate(href);
        if (_opts?.scroll !== false && !href.includes('#')) window.scrollTo(0, 0);
      },
      replace: (href: string, _opts?: { scroll?: boolean }) => navigate(href, { replace: true }),
      back: () => window.history.back(),
      forward: () => window.history.forward(),
      refresh: () => {
        // Re-render the current route by re-navigating to the same URL.
        const { pathname, search, hash } = window.location;
        navigate(pathname + search + hash, { replace: true });
        window.dispatchEvent(new Event('app:refresh'));
      },
      prefetch: (_href: string) => {},
    }),
    [],
  );
}

export function usePathname(): string {
  const [location] = useLocation();
  return location;
}

export function useSearchParams(): URLSearchParams {
  const search = useSearch();
  return useMemo(() => new URLSearchParams(search), [search]);
}

export function useParams<T extends Record<string, string> = Record<string, string>>(): T {
  return {} as T;
}

const pending = new Promise<never>(() => {});

/**
 * Replacement for next/navigation's redirect(). Navigates (replacing history)
 * and suspends the calling component so nothing below it renders.
 */
export function redirect(href: string): never {
  setTimeout(() => navigate(href, { replace: true }), 0);
  throw pending;
}

export const permanentRedirect = redirect;

export function notFound(): never {
  throw new Error('NEXT_NOT_FOUND');
}
