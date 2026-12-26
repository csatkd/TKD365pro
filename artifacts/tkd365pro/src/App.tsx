import React, { lazy, Suspense, useMemo, type ComponentType, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Route, Switch, Redirect, useLocation, Router as WouterRouter } from 'wouter';
import { ErrorBoundary } from '@/components/error-boundary';
import ClientProviders from '@/components/ClientProviders';
import GoogleAnalyticsTracker from '@/components/GoogleAnalytics';
import ServiceWorkerRegistration from '@/components/ServiceWorkerRegistration';
import PWAInstallPrompt from '@/components/PWAInstallPrompt';
import CountryLocalityDatalist from '@/components/CountryLocalityDatalist';
import RouteGuard from '@/components/RouteGuard';
import BeltLoader from '@/components/BeltLoader';
import NotFound from '@/app/not-found';
import { ToastAnnouncer } from '@/components/ui/Toast';

const queryClient = new QueryClient();

// File-based routing: every src/app/**/page.tsx becomes a route, like the original Next.js app router.
const pageModules = import.meta.glob<{ default: ComponentType<any> }>('./app/**/page.tsx');

const routes = Object.entries(pageModules)
  .map(([file, loader]) => {
    const path = file.replace(/^\.\/app/, '').replace(/\/page\.tsx$/, '') || '/';
    return { path, Component: lazy(loader) };
  })
  .sort((a, b) => b.path.length - a.path.length);

function PageFallback() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <BeltLoader label="Chargement de la page…" size={144} />
    </div>
  );
}

function RoutedErrorBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}>{children}</ErrorBoundary>;
}

function AppRoutes() {
  const knownRoutes = useMemo(() => new Set(routes.map(({ path }) => path)), []);
  const routeElements = useMemo(
    () =>
      routes.map(({ path, Component }) => (
        <Route key={path} path={path}>
          {path === '/sign-up-login-screen' ? (
            <div className="page-readable-root">
              <Component />
            </div>
          ) : (
            <div className="page-density-root page-readable-root">
              <Component />
            </div>
          )}
        </Route>
      )),
    [],
  );

  return (
    <RoutedErrorBoundary>
      <RouteGuard knownRoutes={knownRoutes}>
        <Suspense fallback={<PageFallback />}>
          <Switch>
            <Route path="/">
              <Redirect to="/home-dashboard" replace />
            </Route>
            {routeElements}
            <Route>
              <div className="page-density-root page-readable-root">
                <NotFound />
              </div>
            </Route>
          </Switch>
        </Suspense>
      </RouteGuard>
    </RoutedErrorBoundary>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}>
        <GoogleAnalyticsTracker />
        <CountryLocalityDatalist />
        <ClientProviders>
          <AppRoutes />
        </ClientProviders>
        <PWAInstallPrompt />
        <ServiceWorkerRegistration />
        <ToastAnnouncer />
      </WouterRouter>
    </QueryClientProvider>
  );
}

export default App;
