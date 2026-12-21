import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  ConciergeBell,
  Home,
  Menu,
  Phone,
  ShoppingBag,
  X,
} from 'lucide-react';
import { STORE_INFO } from '../data/storeData';

export type AppRoute = 'home' | 'stationery' | 'admin';

interface NavbarProps {
  currentRoute: AppRoute;
  onNavigate: (route: AppRoute, hash?: string) => void;
}

const NAV_ITEMS: Array<{
  label: string;
  route: AppRoute;
  hash?: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { label: 'Home', route: 'home', hash: 'home', icon: Home },
  { label: 'Our Services', route: 'home', hash: 'services', icon: ConciergeBell },
  { label: 'Online Orders', route: 'home', hash: 'online', icon: ShoppingBag },
  { label: 'Stationery Shop', route: 'stationery', icon: BookOpen },
  { label: 'Contact', route: 'home', hash: 'contact', icon: Phone },
];

export const Navbar: React.FC<NavbarProps> = ({ currentRoute, onNavigate }) => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [logoError, setLogoError] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 10);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen]);

  const handleLinkClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    route: AppRoute,
    hash?: string
  ) => {
    e.preventDefault();
    setMobileOpen(false);
    onNavigate(route, hash);
  };

  return (
    <header
      className={`sticky top-0 z-40 border-b bg-white/95 backdrop-blur-md transition-shadow duration-200 ${
        scrolled ? 'border-slate-200/90 shadow-sm' : 'border-slate-200/70'
      }`}
    >
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4 sm:h-[72px] sm:gap-6 sm:px-6 lg:px-8">
        {/* Brand */}
        <a
          href="/"
          onClick={(e) => handleLinkClick(e, 'home', 'home')}
          className="flex min-w-0 shrink items-center gap-2.5 text-[#082b70] transition-opacity duration-150 hover:opacity-90 active:scale-[0.99] focus-visible:rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1455b8]"
        >
          <span className="flex h-10 w-[52px] shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white p-0.5 shadow-sm ring-1 ring-slate-200/80 sm:h-12 sm:w-[60px]">
            {!logoError ? (
              <img
                src={STORE_INFO.logoUrl}
                alt="Santhoshi Matha Store Logo"
                width={60}
                height={48}
                onError={() => setLogoError(true)}
                className="h-full w-full object-contain object-center"
              />
            ) : (
              <span className="font-serif text-sm font-bold text-[#082b70] sm:text-base">SM</span>
            )}
          </span>
          <span className="truncate font-display text-[13px] font-extrabold tracking-tight text-[#082b70] min-[400px]:text-sm sm:text-base lg:text-[17px]">
            SANTHOSHI MATHA STORE
          </span>
        </a>

        {/* Desktop & Landscape Tablet Nav */}
        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-5 lg:flex xl:gap-7"
        >
          {NAV_ITEMS.map((item) => {
            const isActive =
              (item.route === 'stationery' && currentRoute === 'stationery') ||
              (item.route === 'home' && item.hash === 'home' && currentRoute === 'home');
            const href =
              item.route === 'stationery' ? '/stationery' : `/#${item.hash ?? 'home'}`;
            return (
              <a
                key={item.label}
                href={href}
                onClick={(e) => handleLinkClick(e, item.route, item.hash)}
                className={`group relative inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap py-2 text-sm font-semibold transition-colors duration-150 focus-visible:rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1455b8] ${
                  isActive
                    ? 'text-[#d9232e]'
                    : 'text-slate-700 hover:text-[#d9232e]'
                }`}
              >
                <item.icon className="h-4 w-4 shrink-0 opacity-80 transition-transform duration-150 group-hover:scale-110" aria-hidden="true" />
                <span>{item.label}</span>
                <span
                  aria-hidden="true"
                  className={`absolute inset-x-0 bottom-0.5 h-0.5 origin-left rounded-full bg-[#d9232e] transition-transform duration-200 ${
                    isActive ? 'scale-x-100' : 'scale-x-0 group-hover:scale-x-100'
                  }`}
                />
              </a>
            );
          })}
        </nav>

        {/* Mobile / Portrait Tablet menu button */}
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={mobileOpen}
          aria-controls="mobile-nav-drawer"
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[#082b70] transition-all duration-150 hover:bg-slate-100 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1455b8] lg:hidden"
        >
          {mobileOpen ? (
            <X className="h-6 w-6" aria-hidden="true" />
          ) : (
            <Menu className="h-6 w-6" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Mobile / Tablet Dropdown Navigation with backdrop tap-to-close */}
      {mobileOpen && (
        <>
          <div
            aria-hidden="true"
            onClick={() => setMobileOpen(false)}
            className="animate-backdrop-fade fixed inset-x-0 bottom-0 top-14 z-30 bg-slate-950/35 backdrop-blur-[1px] sm:top-[72px] lg:hidden"
          />
          <nav
            id="mobile-nav-drawer"
            aria-label="Mobile navigation"
            className="animate-drawer-in relative z-40 border-t border-slate-200 bg-white px-4 pb-5 pt-2 shadow-xl lg:hidden"
          >
            <div className="mx-auto flex max-w-2xl flex-col divide-y divide-slate-100">
              {NAV_ITEMS.map((item) => {
                const isActive =
                  (item.route === 'stationery' && currentRoute === 'stationery') ||
                  (item.route === 'home' && item.hash === 'home' && currentRoute === 'home');
                const href =
                  item.route === 'stationery' ? '/stationery' : `/#${item.hash ?? 'home'}`;
                return (
                  <a
                    key={item.label}
                    href={href}
                    onClick={(e) => handleLinkClick(e, item.route, item.hash)}
                    className={`flex min-h-[48px] items-center gap-3 rounded-lg px-2.5 text-[15px] font-semibold transition-colors duration-150 active:bg-slate-100 ${
                      isActive
                        ? 'text-[#d9232e]'
                        : 'text-[#082b70] hover:bg-slate-50 hover:text-[#d9232e]'
                    }`}
                  >
                    <item.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </a>
                );
              })}
            </div>
          </nav>
        </>
      )}
    </header>
  );
};
