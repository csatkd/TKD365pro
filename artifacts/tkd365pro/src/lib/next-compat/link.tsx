import React, { forwardRef } from 'react';
import { navigate } from 'wouter/use-browser-location';

type Href = string | { pathname?: string; query?: Record<string, string | number | boolean | undefined>; hash?: string };

export interface LinkProps extends Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  href: Href;
  replace?: boolean;
  scroll?: boolean;
  prefetch?: boolean | null;
  shallow?: boolean;
  passHref?: boolean;
  legacyBehavior?: boolean;
  locale?: string | false;
}

export function resolveHref(href: Href): string {
  if (typeof href === 'string') return href;
  let url = href.pathname ?? '';
  if (href.query) {
    const qs = new URLSearchParams();
    Object.entries(href.query).forEach(([k, v]) => {
      if (v !== undefined) qs.set(k, String(v));
    });
    const s = qs.toString();
    if (s) url += '?' + s;
  }
  if (href.hash) url += href.hash.startsWith('#') ? href.hash : '#' + href.hash;
  return url;
}

function isInternal(url: string) {
  return url.startsWith('/') && !url.startsWith('//');
}

/** Client-side navigation link (replacement for next/link). */
const Link = forwardRef<HTMLAnchorElement, LinkProps>(function Link(
  { href, replace, scroll = true, prefetch, shallow, passHref, legacyBehavior, locale, onClick, target, children, ...rest },
  ref,
) {
  const url = resolveHref(href);
  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (e.defaultPrevented) return;
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if ((target && target !== '_self') || !isInternal(url)) return;
    e.preventDefault();
    navigate(url, { replace: !!replace });
    if (scroll && !url.includes('#')) window.scrollTo(0, 0);
  };
  return (
    <a ref={ref} href={url} target={target} onClick={handleClick} {...rest}>
      {children}
    </a>
  );
});

export default Link;
