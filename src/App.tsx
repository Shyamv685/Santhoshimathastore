import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { FloatingActions } from './components/FloatingActions';
import { Footer } from './components/Footer';
import { HomePage } from './components/HomePage';
import { Navbar, type AppRoute } from './components/Navbar';
import {
  checkCloudflareBackend,
  fetchPublicProducts,
  type BackendStatus,
} from './utils/cloudflareApi';
import {
  HOME_SEO,
  applySeoMeta,
  buildBreadcrumbJsonLd,
} from './utils/seo';
import {
  STORAGE_KEY,
  loadStoreState,
  saveStoreState,
  type StationeryStoreState,
} from './utils/stationeryStore';

const StationeryPage = lazy(() =>
  import('./components/StationeryPage').then((m) => ({ default: m.StationeryPage }))
);
const AdminPage = lazy(() =>
  import('./components/AdminPage').then((m) => ({ default: m.AdminPage }))
);

const FOCUS_REFETCH_COOLDOWN_MS = 60 * 1000;

type ViewRoute = AppRoute | 'notfound';

function resolveRouteFromLocation(): ViewRoute {
  if (typeof window === 'undefined') return 'home';
  const path = window.location.pathname.toLowerCase().replace(/\/+$/, '') || '/';
  if (
    path === '/stationery' ||
    path.startsWith('/stationery/category/') ||
    path.startsWith('/stationery/product/')
  ) {
    return 'stationery';
  }
  if (path === '/smstoreadmin') return 'admin';
  if (path === '/admin' || path.startsWith('/admin/')) return 'notfound';
  if (path === '/' || path === '/index.html') return 'home';
  return 'notfound';
}

function RouteFallback() {
  return (
    <div className="grid min-h-[50vh] place-items-center bg-white px-4 py-16">
      <div className="flex flex-col items-center gap-3 text-slate-600">
        <div
          className="h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-[#082b70]"
          aria-hidden="true"
        />
        <p className="text-xs font-semibold tracking-wide">Loading…</p>
      </div>
    </div>
  );
}

export function App() {
  const [route, setRoute] = useState<ViewRoute>(() => resolveRouteFromLocation());
  const [backend, setBackend] = useState<BackendStatus>({
    mode: 'local',
    imagesEnabled: true,
  });
  const [storeState, setStoreState] = useState<StationeryStoreState>(() =>
    loadStoreState()
  );
  const backendCheckedRef = useRef(false);
  const lastProductsFetchRef = useRef(0);

  const refreshCloudflareProducts = useCallback(async (force = false) => {
    const now = Date.now();
    if (!force && now - lastProductsFetchRef.current < FOCUS_REFETCH_COOLDOWN_MS) {
      return;
    }
    lastProductsFetchRef.current = now;
    try {
      const products = await fetchPublicProducts();
      setStoreState((prev) => ({ ...prev, products }));
    } catch {
      // Keep last known products on transient network hiccup
    }
  }, []);

  const ensureBackendDetected = useCallback(async () => {
    if (backendCheckedRef.current) return backend;
    backendCheckedRef.current = true;
    const status = await checkCloudflareBackend();
    setBackend(status);
    if (status.mode === 'cloudflare') {
      lastProductsFetchRef.current = Date.now();
      try {
        const products = await fetchPublicProducts();
        setStoreState({ products, drafts: [], history: [] });
      } catch {
        setStoreState({ products: [], drafts: [], history: [] });
      }
    }
    return status;
  }, [backend]);

  // Only probe the backend / fetch catalog when visiting /stationery or /smstoreadmin
  useEffect(() => {
    if (route === 'stationery' || route === 'admin') {
      void ensureBackendDetected();
    }
  }, [route, ensureBackendDetected]);

  const handleUpdateStore = useCallback(
    (next: StationeryStoreState) => {
      setStoreState(next);
      if (backend.mode === 'local') {
        saveStoreState(next);
      }
    },
    [backend.mode]
  );

  const handleNavigate = useCallback(
    (nextRoute: AppRoute, hash?: string) => {
      setRoute(nextRoute);
      if (nextRoute === 'stationery' || nextRoute === 'admin') {
        if (!backendCheckedRef.current) {
          void ensureBackendDetected();
        } else if (backend.mode === 'cloudflare' && nextRoute === 'stationery') {
          void refreshCloudflareProducts(false);
        } else if (backend.mode === 'local') {
          setStoreState(loadStoreState());
        }
      }

      const targetUrl =
        nextRoute === 'stationery'
          ? '/stationery'
          : nextRoute === 'admin'
            ? '/smstoreadmin'
            : hash
              ? `/#${hash}`
              : '/';

      if (typeof window !== 'undefined') {
        window.history.pushState({}, '', targetUrl);
        if (nextRoute === 'home' && hash) {
          window.setTimeout(() => {
            const el = document.getElementById(hash);
            if (el) {
              el.scrollIntoView({ behavior: 'smooth' });
            } else {
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }
          }, 40);
        } else {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }
    },
    [backend.mode, ensureBackendDetected, refreshCloudflareProducts]
  );

  useEffect(() => {
    const onPopState = () => {
      const next = resolveRouteFromLocation();
      setRoute(next);
      if (next === 'stationery' || next === 'admin') {
        if (!backendCheckedRef.current) {
          void ensureBackendDetected();
        } else if (backend.mode === 'cloudflare' && next === 'stationery') {
          void refreshCloudflareProducts(false);
        } else if (backend.mode === 'local') {
          setStoreState(loadStoreState());
        }
      }
    };
    const onStorage = (event: StorageEvent) => {
      if (backend.mode === 'local' && (event.key === STORAGE_KEY || event.key === null)) {
        setStoreState(loadStoreState());
      }
    };
    const onFocus = () => {
      if (backend.mode === 'cloudflare' && route === 'stationery') {
        void refreshCloudflareProducts(false);
      }
    };

    window.addEventListener('popstate', onPopState);
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', onFocus);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', onFocus);
    };
  }, [backend.mode, route, ensureBackendDetected, refreshCloudflareProducts]);

  useEffect(() => {
    // StationeryPage manages dynamic metadata & JSON-LD for /stationery, category, and product URLs
    if (route === 'admin') {
      applySeoMeta({
        title: 'Stationery Admin | Santhoshi Matha Store',
        description: 'Private admin console for Santhoshi Matha Store.',
        canonicalPath: '/smstoreadmin',
        robots: 'noindex, nofollow, noarchive, nosnippet',
      });
    } else if (route === 'notfound') {
      applySeoMeta({
        title: 'Page Not Found | Santhoshi Matha Store',
        description: 'The requested page could not be found on Santhoshi Matha Store.',
        canonicalPath: typeof window !== 'undefined' ? window.location.pathname : '/404',
        robots: 'noindex, nofollow, noarchive, nosnippet',
      });
    } else if (route === 'home') {
      applySeoMeta({
        ...HOME_SEO,
        robots: 'index, follow, max-image-preview:large',
        jsonLdGraph: [buildBreadcrumbJsonLd([{ name: 'Home', path: '/' }])],
      });
    }

    const ensureIconLink = (
      selector: string,
      rel: string,
      href: string,
      type?: string,
      sizes?: string
    ) => {
      let link = document.querySelector<HTMLLinkElement>(selector);
      if (!link) {
        link = document.createElement('link');
        link.rel = rel;
        document.head.appendChild(link);
      }
      link.href = href;
      if (type) link.type = type;
      if (sizes) link.setAttribute('sizes', sizes);
    };

    ensureIconLink('link[rel="icon"][sizes="32x32"]', 'icon', '/favicon-32x32.png?v=3', 'image/png', '32x32');
    ensureIconLink('link[rel="icon"][sizes="192x192"]', 'icon', '/favicon-192x192.png?v=3', 'image/png', '192x192');
    ensureIconLink('link[rel="shortcut icon"]', 'shortcut icon', '/favicon.ico?v=3', 'image/x-icon');
    ensureIconLink('link[rel="apple-touch-icon"]', 'apple-touch-icon', '/apple-touch-icon.png?v=3', 'image/png', '180x180');
  }, [route]);

  return (
    <div className="flex min-h-screen flex-col bg-white text-slate-900">
      {route !== 'admin' && (
        <Navbar
          currentRoute={route === 'notfound' ? 'home' : route}
          onNavigate={handleNavigate}
        />
      )}

      <div className="flex-1">
        {route === 'home' && <HomePage />}
        {(route === 'stationery' || route === 'admin') && (
          <Suspense fallback={<RouteFallback />}>
            {route === 'stationery' && <StationeryPage products={storeState.products} />}
            {route === 'admin' && (
              <AdminPage
                storeState={storeState}
                backendMode={backend.mode}
                imagesEnabled={backend.imagesEnabled}
                onUpdateStore={handleUpdateStore}
                onNavigate={handleNavigate}
              />
            )}
          </Suspense>
        )}
        {route === 'notfound' && (
          <main className="grid min-h-[60vh] place-items-center bg-[#f5f7fb] px-4 py-16">
            <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
              <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-[#d9232e]">
                Error 404
              </p>
              <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-[#082b70]">
                Page not found
              </h1>
              <p className="mt-2 text-sm text-slate-600">
                The page you requested does not exist or has been removed.
              </p>
              <button
                type="button"
                onClick={() => handleNavigate('home', 'home')}
                className="mt-6 inline-flex min-h-[44px] items-center justify-center rounded-lg bg-[#082b70] px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#1455b8]"
              >
                Go to Home
              </button>
            </div>
          </main>
        )}
      </div>

      <Footer />
      {route !== 'admin' && route !== 'notfound' && <FloatingActions />}
    </div>
  );
}

export default App;
