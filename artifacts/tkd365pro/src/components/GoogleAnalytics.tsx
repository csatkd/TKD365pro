'use client';
import { useEffect, Suspense } from 'react';
import { usePathname, useSearchParams } from '@/lib/next-compat/navigation';
import Script from '@/lib/next-compat/script';

const GA_MEASUREMENT_ID = import.meta.env.VITE_GA_MEASUREMENT_ID;
const publicVerifier = (path: string) => /(?:^|\/)(verify-documents|verify-license|verify-institutional)\/?$/.test(path);
const hasGA = GA_MEASUREMENT_ID && GA_MEASUREMENT_ID !== 'your-google-analytics-id-here';

function GoogleAnalyticsInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  useEffect(() => {
    if (!hasGA || publicVerifier(pathname)) return;
    const url = pathname + (searchParams?.toString() ? `?${searchParams.toString()}` : '');
    if (typeof window !== 'undefined' && window.gtag) {
      window.gtag('config', GA_MEASUREMENT_ID as string, { page_path: url });
    }
  }, [pathname, searchParams]);

  return null;
}

export default function GoogleAnalyticsTracker() {
  const pathname=usePathname();
  const privateProofPage=publicVerifier(pathname);
  useEffect(()=>{
    if(hasGA&&typeof window!=='undefined') (window as unknown as Record<string,unknown>)['ga-disable-'+GA_MEASUREMENT_ID]=privateProofPage;
  },[privateProofPage]);
  if (!hasGA || privateProofPage) return null;

  return (
    <>
      <Script
        strategy="afterInteractive"
        src={`https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`}
      />
      <Script
        id="google-analytics-init"
        strategy="afterInteractive"
        dangerouslySetInnerHTML={{
          __html: `
            window.dataLayer = window.dataLayer || [];
            function gtag(){dataLayer.push(arguments);}
            gtag('js', new Date());
            gtag('config', '${GA_MEASUREMENT_ID}', {
              page_path: window.location.pathname,
              page_location: window.location.origin + window.location.pathname,
              send_page_view: true
            });
          `,
        }}
      />
      <Suspense fallback={null}>
        <GoogleAnalyticsInner />
      </Suspense>
    </>
  );
}
