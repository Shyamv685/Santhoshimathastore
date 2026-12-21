import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Briefcase,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Gift,
  GraduationCap,
  Images,
  Package,
  Palette,
  PenTool,
  Search,
  Sparkles,
  Tag,
} from 'lucide-react';
import {
  AVAILABILITY_OPTIONS,
  STORE_INFO,
  type StationeryProduct,
} from '../data/storeData';
import {
  STATIONERY_SEO,
  applySeoMeta,
  buildBreadcrumbJsonLd,
  buildProductJsonLd,
  findCategoryBySeoSlug,
  findProductBySeoSlug,
  getCategorySeoPath,
  getProductSeoPath,
  parseStationeryLocation,
  toAbsoluteImageUrl,
} from '../utils/seo';
import {
  filterProducts,
  getUniqueCategories,
  groupProductsByCategory,
  isOfferLive,
  normalizeProductImages,
} from '../utils/stationeryStore';
import { OfferPriceDisplay, useLiveNow } from './OfferPriceDisplay';
import { ProductPreviewModal } from './ProductPreviewModal';

interface StationeryPageProps {
  products: StationeryProduct[];
}

function getCategoryVisual(category: string): {
  Icon: React.ComponentType<{ className?: string }>;
  bgClass: string;
  iconClass: string;
} {
  const key = category.toLowerCase();
  if (key.includes('gift') || key.includes('hamper') || key.includes('festival')) {
    return { Icon: Gift, bgClass: 'bg-[#fff2f4]', iconClass: 'text-[#cc0c39]' };
  }
  if (key.includes('toy') || key.includes('game') || key.includes('combo')) {
    return { Icon: Package, bgClass: 'bg-[#eef4ff]', iconClass: 'text-[#082b70]' };
  }
  if (key.includes('writing') || key.includes('pen')) {
    return { Icon: PenTool, bgClass: 'bg-[#eef4ff]', iconClass: 'text-[#1455b8]' };
  }
  if (key.includes('art') || key.includes('craft')) {
    return { Icon: Palette, bgClass: 'bg-[#fff4f2]', iconClass: 'text-[#d9232e]' };
  }
  if (key.includes('office')) {
    return { Icon: Briefcase, bgClass: 'bg-[#f1f5f9]', iconClass: 'text-[#082b70]' };
  }
  if (key.includes('school')) {
    return { Icon: GraduationCap, bgClass: 'bg-[#eefaf3]', iconClass: 'text-[#168b50]' };
  }
  if (key.includes('notebook') || key.includes('book')) {
    return { Icon: BookOpen, bgClass: 'bg-[#fdf8eb]', iconClass: 'text-[#a87813]' };
  }
  return { Icon: Tag, bgClass: 'bg-[#f4f6fa]', iconClass: 'text-[#082b70]' };
}

export const StationeryPage: React.FC<StationeryPageProps> = ({ products }) => {
  const [query, setQuery] = useState(() =>
    typeof window !== 'undefined'
      ? parseStationeryLocation(window.location.pathname, window.location.search).query
      : ''
  );
  const [category, setCategory] = useState('');
  const [availability, setAvailability] = useState('');
  const [offersOnly, setOffersOnly] = useState(false);
  const [cardImageIndex, setCardImageIndex] = useState<Record<string, number>>({});
  const [previewState, setPreviewState] = useState<{
    product: StationeryProduct;
    index: number;
  } | null>(null);
  const touchStartXRef = React.useRef<Record<string, number>>({});
  const lastAppliedPathRef = React.useRef<string>('');
  const returnPathRef = React.useRef<string>('/stationery');

  const hasAnyTimedOffer = useMemo(
    () => products.some((p) => Boolean(p.offer_active && p.offer_ends_at)),
    [products]
  );
  const nowMs = useLiveNow(hasAnyTimedOffer);

  const liveOfferProducts = useMemo(
    () =>
      products
        .filter((p) => isOfferLive(p, nowMs))
        .sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' })),
    [products, nowMs]
  );
  const liveOfferCount = liveOfferProducts.length;

  const categories = useMemo(() => getUniqueCategories(products), [products]);

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of products) {
      const key = p.category.trim().toLowerCase();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  }, [products]);

  const filteredProducts = useMemo(() => {
    const base = filterProducts(products, { query, category, availability });
    const list =
      offersOnly && liveOfferCount > 0
        ? base.filter((p) => isOfferLive(p, nowMs))
        : base;
    return [...list].sort((a, b) => {
      const aOffer = isOfferLive(a, nowMs) ? 1 : 0;
      const bOffer = isOfferLive(b, nowMs) ? 1 : 0;
      if (aOffer !== bOffer) return bOffer - aOffer;
      return a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
    });
  }, [products, query, category, availability, offersOnly, liveOfferCount, nowMs]);

  const groupedSections = useMemo(
    () => groupProductsByCategory(filteredProducts, nowMs),
    [filteredProducts, nowMs]
  );

  const hasActiveFilters = Boolean(
    query.trim() || category || availability || (offersOnly && liveOfferCount > 0)
  );

  const showTopOffersHighlight =
    liveOfferCount > 0 && !query.trim() && !category && !availability && !offersOnly;

  const showGroupedSections =
    !query.trim() && !category && !offersOnly && groupedSections.length > 1;

  const syncStateFromUrl = useCallback(() => {
    if (typeof window === 'undefined') return;
    const currentKey = `${window.location.pathname}${window.location.search}`;
    const parsed = parseStationeryLocation(window.location.pathname, window.location.search);
    setQuery(parsed.query);

    if (parsed.categorySlug) {
      const matchedCat = findCategoryBySeoSlug(categories, parsed.categorySlug);
      if (matchedCat) {
        setCategory(matchedCat);
        setOffersOnly(false);
        setPreviewState(null);
        lastAppliedPathRef.current = currentKey;
      }
    } else if (parsed.productSlug) {
      const matchedProd = findProductBySeoSlug(products, parsed.productSlug);
      if (matchedProd) {
        setPreviewState({ product: matchedProd, index: 0 });
        returnPathRef.current = category ? getCategorySeoPath(category) : '/stationery';
        lastAppliedPathRef.current = currentKey;
      }
    } else {
      setCategory('');
      setPreviewState(null);
      lastAppliedPathRef.current = currentKey;
    }
  }, [categories, products, category]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const currentKey = `${window.location.pathname}${window.location.search}`;
    if (lastAppliedPathRef.current === currentKey) return;
    const parsed = parseStationeryLocation(window.location.pathname, window.location.search);
    if ((parsed.categorySlug || parsed.productSlug) && products.length === 0) return;
    syncStateFromUrl();
  }, [products, syncStateFromUrl]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPopState = () => syncStateFromUrl();
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [syncStateFromUrl]);

  const updateCategoryUrl = useCallback((nextCategory: string) => {
    if (typeof window === 'undefined') return;
    const base = nextCategory ? getCategorySeoPath(nextCategory) : '/stationery';
    const nextUrl = query.trim() ? `${base}?q=${encodeURIComponent(query.trim())}` : base;
    lastAppliedPathRef.current = nextUrl;
    if (`${window.location.pathname}${window.location.search}` !== nextUrl) {
      window.history.replaceState({}, '', nextUrl);
    }
  }, [query]);

  const openProductPreview = useCallback(
    (product: StationeryProduct, index: number) => {
      if (typeof window !== 'undefined') {
        const current = `${window.location.pathname}${window.location.search}`;
        if (!/^\/stationery\/product\//i.test(window.location.pathname)) {
          returnPathRef.current = current || '/stationery';
        }
        const nextUrl = getProductSeoPath(product);
        lastAppliedPathRef.current = nextUrl;
        if (window.location.pathname !== nextUrl) {
          window.history.pushState({}, '', nextUrl);
        }
      }
      setPreviewState({ product, index });
    },
    []
  );

  const closeProductPreview = useCallback(() => {
    setPreviewState(null);
    if (typeof window !== 'undefined' && /^\/stationery\/product\//i.test(window.location.pathname)) {
      const target = returnPathRef.current || (category ? getCategorySeoPath(category) : '/stationery');
      lastAppliedPathRef.current = target;
      window.history.replaceState({}, '', target);
    }
  }, [category]);

  useEffect(() => {
    if (previewState) {
      const product = previewState.product;
      const images = normalizeProductImages(product);
      const description = (
        product.description?.trim() ||
        `Buy ${product.name} (${product.category}) at Santhoshi Matha Store in Lalakamagam, Odisha.`
      ).slice(0, 158);
      applySeoMeta({
        title: `${product.name} | Santhoshi Matha Store`,
        description,
        canonicalPath: getProductSeoPath(product),
        robots: 'index, follow, max-image-preview:large',
        ogType: 'product',
        ogImage: toAbsoluteImageUrl(images[0]),
        ogImageAlt: product.name,
        jsonLdGraph: [
          buildBreadcrumbJsonLd([
            { name: 'Home', path: '/' },
            { name: 'Stationery Shop', path: '/stationery' },
            { name: product.category, path: getCategorySeoPath(product.category) },
            { name: product.name, path: getProductSeoPath(product) },
          ]),
          buildProductJsonLd(product, nowMs),
        ],
      });
      return;
    }

    if (category) {
      applySeoMeta({
        title: `${category} – Stationery | Santhoshi Matha Store`,
        description: `Explore ${category} items available at Santhoshi Matha Store in Lalakamagam, Odisha. View current prices, live offers, and stock availability.`,
        canonicalPath: getCategorySeoPath(category),
        robots: query.trim() ? 'noindex, follow' : 'index, follow, max-image-preview:large',
        jsonLdGraph: [
          buildBreadcrumbJsonLd([
            { name: 'Home', path: '/' },
            { name: 'Stationery Shop', path: '/stationery' },
            { name: category, path: getCategorySeoPath(category) },
          ]),
        ],
      });
      return;
    }

    applySeoMeta({
      ...STATIONERY_SEO,
      robots: query.trim() ? 'noindex, follow' : 'index, follow, max-image-preview:large',
      jsonLdGraph: [
        buildBreadcrumbJsonLd([
          { name: 'Home', path: '/' },
          { name: 'Stationery Shop', path: '/stationery' },
        ]),
      ],
    });
  }, [previewState, category, query, nowMs]);

  const clearFilters = () => {
    setQuery('');
    setCategory('');
    setAvailability('');
    setOffersOnly(false);
    if (typeof window !== 'undefined') {
      lastAppliedPathRef.current = '/stationery';
      if (`${window.location.pathname}${window.location.search}` !== '/stationery') {
        window.history.replaceState({}, '', '/stationery');
      }
    }
  };

  const stepCardImage = (
    e: React.MouseEvent,
    productId: string,
    total: number,
    delta: number
  ) => {
    e.stopPropagation();
    setCardImageIndex((prev) => {
      const current = prev[productId] ?? 0;
      const next = (current + delta + total) % total;
      return { ...prev, [productId]: next };
    });
  };

  const selectCardImage = (e: React.MouseEvent, productId: string, index: number) => {
    e.stopPropagation();
    setCardImageIndex((prev) => ({ ...prev, [productId]: index }));
  };

  const renderProductCard = (product: StationeryProduct, highlighted = false) => {
    const images = normalizeProductImages(product);
    const activeIdx = Math.min(
      cardImageIndex[product.id] ?? 0,
      Math.max(0, images.length - 1)
    );
    const currentImage = images[activeIdx] ?? null;

    const statusTone =
      product.availability === 'Available'
        ? 'text-[#148357]'
        : product.availability === 'Out of Stock'
          ? 'text-[#d64a43]'
          : 'text-[#a87813]';

    const { Icon: CategoryIcon, bgClass, iconClass } = getCategoryVisual(
      product.category
    );

    const hasLiveDeal = isOfferLive(product, nowMs);

    return (
      <article
        key={`${highlighted ? 'deal-' : ''}${product.id}`}
        onClick={() => openProductPreview(product, activeIdx)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            openProductPreview(product, activeIdx);
          }
        }}
        role="button"
        tabIndex={0}
        aria-label={`Preview ${product.name}`}
        className={`group flex cursor-pointer flex-col overflow-hidden rounded-2xl border bg-white transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1455b8] ${
          hasLiveDeal ? 'border-[#cc0c39]/35 shadow-xs' : 'border-slate-200/90'
        }`}
      >
        <div
          onTouchStart={(e) => {
            if (images.length <= 1) return;
            touchStartXRef.current[product.id] = e.touches[0].clientX;
          }}
          onTouchEnd={(e) => {
            if (images.length <= 1) return;
            const startX = touchStartXRef.current[product.id];
            delete touchStartXRef.current[product.id];
            if (startX === undefined) return;
            const deltaX = e.changedTouches[0].clientX - startX;
            if (Math.abs(deltaX) > 40) {
              e.stopPropagation();
              setCardImageIndex((prev) => {
                const current = prev[product.id] ?? 0;
                const step = deltaX < 0 ? 1 : -1;
                return { ...prev, [product.id]: (current + step + images.length) % images.length };
              });
            }
          }}
          className={`relative flex aspect-[4/3] items-center justify-center overflow-hidden ${
            currentImage ? 'bg-slate-50' : bgClass
          }`}
        >
          {currentImage ? (
            <img
              src={currentImage}
              alt={
                images.length > 1
                  ? `${product.name} photo ${activeIdx + 1}`
                  : product.name
              }
              loading="lazy"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
            />
          ) : (
            <div className="flex flex-col items-center justify-center gap-2">
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/90 shadow-xs">
                <CategoryIcon
                  className={`h-7 w-7 stroke-[1.75] ${iconClass}`}
                  aria-hidden="true"
                />
              </span>
              <span className="text-[11px] font-semibold text-slate-600">
                {product.category}
              </span>
            </div>
          )}

          {/* Multi-image controls (only shown when item has 2+ photos) */}
          {images.length > 1 && (
            <>
              <button
                type="button"
                onClick={(e) => stepCardImage(e, product.id, images.length, -1)}
                aria-label={`Previous image for ${product.name}`}
                className="absolute left-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[#082b70] shadow-sm transition-all hover:bg-white active:scale-95 sm:h-8 sm:w-8 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={(e) => stepCardImage(e, product.id, images.length, 1)}
                aria-label={`Next image for ${product.name}`}
                className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[#082b70] shadow-sm transition-all hover:bg-white active:scale-95 sm:h-8 sm:w-8 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>

              <div
                className="absolute bottom-2 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full bg-slate-950/55 px-2 py-1"
                aria-hidden="true"
              >
                {images.map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => selectCardImage(e, product.id, idx)}
                    className={`h-1.5 rounded-full transition-all ${
                      idx === activeIdx
                        ? 'w-3.5 bg-white'
                        : 'w-1.5 bg-white/55 hover:bg-white/80'
                    }`}
                  />
                ))}
              </div>
            </>
          )}
        </div>

        <div className="flex flex-1 flex-col p-4">
          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
            <span className="truncate font-bold uppercase tracking-wider">
              {product.category}
            </span>
            {images.length > 1 && (
              <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-slate-500 tabular-nums">
                <Images className="h-3 w-3" aria-hidden="true" />
                {images.length}
              </span>
            )}
          </div>
          <h3 className="mt-1.5 font-display text-[15px] font-bold leading-snug text-[#082b70] group-hover:text-[#1455b8]">
            {product.name}
          </h3>
          <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-600">
            {product.description || 'Quality product available at Santhoshi Matha Store.'}
          </p>

          <div className="mt-auto pt-4">
            <div className="border-t border-slate-100 pt-3">
              <OfferPriceDisplay
                mrp={product.price}
                unit={product.unit}
                offerActive={product.offer_active}
                offerPrice={product.offer_price}
                offerLabel={product.offer_label}
                offerEndsAt={product.offer_ends_at}
                nowMs={nowMs}
                size="card"
              />
            </div>

            <div className="mt-2.5 flex items-center justify-between gap-2 text-xs">
              <span className="text-slate-500 tabular-nums">
                {product.stock_quantity} in stock
              </span>
              <span className={`font-bold ${statusTone}`}>
                {product.availability}
              </span>
            </div>
          </div>
        </div>
      </article>
    );
  };

  return (
    <main className="bg-white">
      {/* Shop Hero */}
      <section className="overflow-hidden bg-gradient-to-br from-[#f3f6fc] via-[#f6f7fb] to-[#f9f6ef] py-12 sm:py-16 lg:py-20">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-10 px-4 sm:px-6 lg:px-8">
          <div className="max-w-xl">
            <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#d9232e]">
              Your local store collection
            </p>
            <h1 className="mt-3 text-balance font-display text-[clamp(2.1rem,5.2vw,3.5rem)] font-extrabold leading-[1.06] tracking-tight text-[#082b70]">
              Everything you need.
              <br />
              <em className="font-serif font-semibold italic text-[#d9232e]">
                All in one place.
              </em>
            </h1>
            <p className="mt-4 max-w-md text-sm leading-relaxed text-slate-600 sm:text-base">
              Browse stationery, gifts, and store essentials with multiple product photos,
              live offers, and store-confirmed availability.
            </p>
            <a
              href="#catalogue"
              className="mt-6 inline-flex min-h-[46px] items-center gap-3 rounded-xl bg-[#082b70] px-5 py-3 text-sm font-bold text-white transition-all duration-150 hover:-translate-y-0.5 hover:bg-[#1455b8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1455b8] whitespace-nowrap"
            >
              <span>Explore products</span>
              <ArrowDown className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>

          {/* Stationery Visual Composition */}
          <div
            aria-hidden="true"
            className="relative hidden h-56 w-72 shrink-0 -rotate-3 select-none lg:block"
          >
            <div className="absolute left-8 top-2 grid h-44 w-36 -rotate-6 place-items-center rounded-xl bg-white text-6xl font-extrabold text-[#ed6a5e] shadow-lg shadow-slate-900/10">
              ✎
            </div>
            <div className="absolute right-2 top-8 grid h-44 w-36 rotate-12 place-items-center rounded-xl bg-[#f8d96a] font-display text-3xl font-extrabold text-[#22447b] shadow-lg shadow-slate-900/10">
              ABC
            </div>
            <div className="absolute left-28 top-24 rotate-[34deg] text-5xl drop-shadow">
              ✏️
            </div>
            <div className="absolute -bottom-1 -right-2 h-20 w-24 rotate-6 overflow-hidden rounded-2xl border-2 border-white bg-white p-1 shadow-md ring-1 ring-slate-200/70">
              <img
                src={STORE_INFO.logoUrl}
                alt="Santhoshi Matha Store"
                width={96}
                height={76}
                className="h-full w-full object-contain object-center"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Catalogue Section */}
      <section id="catalogue" className="mx-auto max-w-7xl px-3 py-6 sm:px-6 sm:py-10 lg:px-8">
        <div className="flex flex-col items-start justify-between gap-1.5 sm:flex-row sm:items-end sm:gap-4">
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#d9232e] sm:text-xs">
              The collection
            </p>
            <h2 className="mt-0.5 font-display text-xl font-extrabold tracking-tight text-[#082b70] sm:text-2xl lg:text-3xl">
              Shop stationery &amp; more
            </h2>
          </div>
          <p className="text-[11px] font-medium text-slate-500 sm:text-xs">
            Tap any item to view details &amp; photos
          </p>
        </div>

        {/* Flipkart-style Compact Search, Filters & Category Strip (ABOVE Top Offers) */}
        <div className="mt-4 space-y-2.5 sm:mt-5 sm:space-y-3">
          {/* Search + Dropdowns row */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-12 sm:gap-2.5">
            <label className="relative col-span-2 flex items-center sm:col-span-6">
              <span className="sr-only">Search products</span>
              <Search
                className="pointer-events-none absolute left-3 h-4 w-4 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search pens, notebooks, gifts…"
                aria-label="Search products"
                className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50/70 pl-9 pr-3 text-[13px] text-slate-900 placeholder:text-slate-400 transition-colors focus:border-[#1455b8] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1455b8]/15 sm:h-10 sm:text-sm"
              />
            </label>

            <div className="relative col-span-1 sm:col-span-3">
              <select
                value={category}
                onChange={(e) => {
                  const nextCat = e.target.value;
                  setCategory(nextCat);
                  if (nextCat) setOffersOnly(false);
                  updateCategoryUrl(nextCat);
                }}
                aria-label="Filter by category"
                className="h-9 w-full appearance-none rounded-lg border border-slate-200 bg-white pl-2.5 pr-8 text-xs font-medium text-slate-700 focus:border-[#1455b8] focus:outline-none focus:ring-2 focus:ring-[#1455b8]/15 sm:h-10 sm:pl-3 sm:text-[13px]"
              >
                <option value="">All sections</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 sm:h-4 sm:w-4"
                aria-hidden="true"
              />
            </div>

            <div className="relative col-span-1 sm:col-span-3">
              <select
                value={availability}
                onChange={(e) => setAvailability(e.target.value)}
                aria-label="Filter by availability"
                className="h-9 w-full appearance-none rounded-lg border border-slate-200 bg-white pl-2.5 pr-8 text-xs font-medium text-slate-700 focus:border-[#1455b8] focus:outline-none focus:ring-2 focus:ring-[#1455b8]/15 sm:h-10 sm:pl-3 sm:text-[13px]"
              >
                <option value="">All availability</option>
                {AVAILABILITY_OPTIONS.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 sm:h-4 sm:w-4"
                aria-hidden="true"
              />
            </div>
          </div>

          {/* Unified Flipkart-style Icon Category Strip (All Devices) */}
          <div className="no-scrollbar -mx-3 flex flex-nowrap items-start gap-2.5 overflow-x-auto border-y border-slate-100 bg-white px-3 py-3 snap-x sm:mx-0 sm:gap-3.5 sm:rounded-2xl sm:border sm:border-slate-200/80 sm:px-5 sm:py-3.5 lg:gap-5 lg:px-6">
            <button
              type="button"
              onClick={() => {
                setCategory('');
                setOffersOnly(false);
                updateCategoryUrl('');
              }}
              className="group flex w-[72px] shrink-0 snap-start flex-col items-center gap-1.5 text-center transition-transform active:scale-95 focus-visible:rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1455b8] sm:w-[88px] lg:w-[98px]"
            >
              <span
                className={`grid h-11 w-11 place-items-center rounded-2xl transition-all duration-150 group-hover:-translate-y-0.5 sm:h-12 sm:w-12 ${
                  !category && !offersOnly
                    ? 'bg-[#082b70] text-white shadow-sm'
                    : 'bg-slate-100 text-[#082b70] group-hover:bg-slate-200/80'
                }`}
              >
                <Package className="h-5 w-5" aria-hidden="true" />
              </span>
              <span
                className={`text-[11px] leading-tight sm:text-xs ${
                  !category && !offersOnly
                    ? 'font-bold text-[#082b70]'
                    : 'font-semibold text-slate-700 group-hover:text-[#082b70]'
                }`}
              >
                All
              </span>
              <span className="text-[10px] leading-none text-slate-400 tabular-nums sm:text-[11px]">
                ({products.length})
              </span>
            </button>

            {liveOfferCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  setCategory('');
                  setOffersOnly((prev) => !prev);
                  updateCategoryUrl('');
                }}
                className="group flex w-[72px] shrink-0 snap-start flex-col items-center gap-1.5 text-center transition-transform active:scale-95 focus-visible:rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#cc0c39] sm:w-[88px] lg:w-[98px]"
              >
                <span
                  className={`grid h-11 w-11 place-items-center rounded-2xl transition-all duration-150 group-hover:-translate-y-0.5 sm:h-12 sm:w-12 ${
                    offersOnly
                      ? 'bg-[#cc0c39] text-white shadow-sm'
                      : 'bg-red-50 text-[#cc0c39] group-hover:bg-red-100'
                  }`}
                >
                  <Sparkles className="h-5 w-5" aria-hidden="true" />
                </span>
                <span
                  className={`text-[11px] leading-tight sm:text-xs ${
                    offersOnly
                      ? 'font-bold text-[#cc0c39]'
                      : 'font-semibold text-[#cc0c39]'
                  }`}
                >
                  Offers
                </span>
                <span className="text-[10px] leading-none text-slate-400 tabular-nums sm:text-[11px]">
                  ({liveOfferCount})
                </span>
              </button>
            )}

            {categories.map((cat) => {
              const count = categoryCounts.get(cat.toLowerCase()) ?? 0;
              const isActive = category === cat && !offersOnly;
              const { Icon: CatIcon, bgClass, iconClass } = getCategoryVisual(cat);
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    const nextCat = isActive ? '' : cat;
                    setOffersOnly(false);
                    setCategory(nextCat);
                    updateCategoryUrl(nextCat);
                  }}
                  className="group flex min-w-[78px] max-w-[96px] shrink-0 snap-start flex-col items-center gap-1.5 text-center transition-transform active:scale-95 focus-visible:rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1455b8] sm:min-w-[92px] sm:max-w-[116px] lg:min-w-[104px] lg:max-w-[128px]"
                >
                  <span
                    className={`grid h-11 w-11 place-items-center rounded-2xl transition-all duration-150 group-hover:-translate-y-0.5 sm:h-12 sm:w-12 ${
                      isActive
                        ? 'bg-[#082b70] text-white shadow-sm'
                        : `${bgClass} ${iconClass} group-hover:shadow-xs`
                    }`}
                  >
                    <CatIcon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span
                    className={`text-[11px] leading-tight sm:text-xs ${
                      isActive
                        ? 'font-bold text-[#082b70]'
                        : 'font-semibold text-slate-700 group-hover:text-[#082b70]'
                    }`}
                  >
                    {cat}
                  </span>
                  <span className="text-[10px] leading-none text-slate-400 tabular-nums sm:text-[11px]">
                    ({count})
                  </span>
                </button>
              );
            })}
          </div>

          {/* Result count & Clear filters bar */}
          <div className="flex items-center justify-between gap-3 px-0.5 text-[11px] text-slate-500 sm:text-xs">
            <span className="tabular-nums whitespace-nowrap" aria-live="polite">
              {filteredProducts.length} product{filteredProducts.length === 1 ? '' : 's'} shown
            </span>
            <button
              type="button"
              onClick={clearFilters}
              disabled={!hasActiveFilters}
              className="font-semibold text-[#1455b8] transition-opacity hover:underline disabled:cursor-default disabled:opacity-40 whitespace-nowrap focus-visible:rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1455b8]"
            >
              Clear filters
            </button>
          </div>
        </div>

        {/* Top Offers Highlights (auto-shown whenever live offers exist) */}
        {showTopOffersHighlight && (
          <div
            data-testid="top-offers-highlight"
            className="mt-5 rounded-2xl border border-[#cc0c39]/25 bg-[#fff8f8] p-4 sm:mt-6 sm:p-6"
          >
            <div className="flex flex-col items-start justify-between gap-1.5 sm:flex-row sm:items-center sm:gap-2">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#cc0c39] sm:text-xs">
                  Featured deals
                </p>
                <h3 className="mt-0.5 font-display text-lg font-extrabold tracking-tight text-[#082b70] sm:text-2xl">
                  Top offers
                  <span className="ml-2 text-xs font-semibold text-slate-500 tabular-nums sm:text-sm">
                    · {liveOfferCount} live deal{liveOfferCount === 1 ? '' : 's'}
                  </span>
                </h3>
              </div>

              <button
                type="button"
                onClick={() => setOffersOnly(true)}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#cc0c39] transition-colors hover:text-[#99092b] whitespace-nowrap"
              >
                <span>View all offers</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3.5 min-[480px]:grid-cols-2 sm:mt-5 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4">
              {liveOfferProducts.map((product) => renderProductCard(product, true))}
            </div>
          </div>
        )}

        {/* Product Grid (Grouped by Section when browsing All, or Flat Grid when filtered) */}
        {filteredProducts.length > 0 ? (
          showGroupedSections ? (
            <div data-testid="product-grid" className="mt-8 space-y-10">
              {groupedSections.map((group) => (
                <section key={group.category} aria-label={group.category}>
                  <div className="mb-4 flex items-end justify-between gap-3 border-b border-slate-200 pb-2.5">
                    <div>
                      <h3 className="font-display text-xl font-extrabold tracking-tight text-[#082b70]">
                        {group.category}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                        {group.products.length} item{group.products.length === 1 ? '' : 's'}
                        {group.liveOfferCount > 0
                          ? ` · ${group.liveOfferCount} on offer`
                          : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setCategory(group.category);
                        setOffersOnly(false);
                        updateCategoryUrl(group.category);
                      }}
                      className="text-xs font-semibold text-[#1455b8] hover:underline whitespace-nowrap"
                    >
                      View only
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-3.5 min-[480px]:grid-cols-2 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4">
                    {group.products.map((product) => renderProductCard(product))}
                  </div>
                </section>
              ))}
            </div>
          ) : (
            <div
              data-testid="product-grid"
              className="mt-6 grid grid-cols-1 gap-3.5 min-[480px]:grid-cols-2 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4"
            >
              {filteredProducts.map((product) => renderProductCard(product))}
            </div>
          )
        ) : (
          <div className="mt-8 rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 px-6 py-12 text-center">
            <BookOpen
              className="mx-auto h-10 w-10 text-slate-400"
              aria-hidden="true"
            />
            <h3 className="mt-3 font-display text-lg font-bold text-[#082b70]">
              No products found
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              Try another search term, section, or availability filter.
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="mt-4 inline-flex min-h-[40px] items-center justify-center rounded-lg bg-[#082b70] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#1455b8]"
              >
                Clear filters
              </button>
            )}
          </div>
        )}
      </section>

      {/* Store Help Callout */}
      <section className="mx-auto max-w-7xl px-4 pb-14 sm:px-6 sm:pb-16 lg:px-8">
        <div className="flex flex-col items-start justify-between gap-4 rounded-2xl bg-[#f5f7fb] p-6 sm:flex-row sm:items-center">
          <div className="flex items-start gap-4 sm:items-center">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-[#d9232e] shadow-xs">
              <Sparkles className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-[#082b70]">
                Need help finding something?
              </h3>
              <p className="mt-0.5 text-sm text-slate-600">
                Contact Santhoshi Matha Store and we&apos;ll be happy to help with product
                availability.
              </p>
            </div>
          </div>

          <a
            href={`${STORE_INFO.whatsappBaseUrl}?text=${encodeURIComponent(
              'Hello, I would like to enquire about store products.'
            )}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-xl bg-white px-4 py-2.5 text-xs font-extrabold text-[#1455b8] shadow-xs ring-1 ring-slate-200 transition-colors hover:bg-[#082b70] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1455b8] whitespace-nowrap"
          >
            <span>Chat on WhatsApp</span>
            <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
          </a>
        </div>
      </section>

      {previewState && (
        <ProductPreviewModal
          product={previewState.product}
          initialIndex={previewState.index}
          onClose={closeProductPreview}
        />
      )}
    </main>
  );
};
