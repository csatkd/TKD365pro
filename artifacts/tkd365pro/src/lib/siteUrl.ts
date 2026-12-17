const PUBLISHED_SITE_URL = 'https://tkd-365-pro.replit.app';

export function getSiteBaseUrl(): string {
  const configuredUrl = import.meta.env.VITE_SITE_URL?.trim();
  if (configuredUrl) {
    const parsedUrl = new URL(configuredUrl);
    if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
      throw new Error('VITE_SITE_URL must use HTTP or HTTPS.');
    }
    return parsedUrl.origin;
  }

  if (typeof window !== 'undefined') return window.location.origin;
  return PUBLISHED_SITE_URL;
}

export function getSiteUrl(pathname = '/'): string {
  const path = pathname.startsWith('/') ? pathname : `/${pathname}`;
  return new URL(path, `${getSiteBaseUrl()}/`).toString();
}
