import type { StationeryProduct } from '../data/storeData';
import { isOfferLive, normalizeProductImages } from './stationeryStore';

export const SITE_ORIGIN = 'https://santhoshimathastore.smstore.workers.dev';
export const DEFAULT_OG_IMAGE = `${SITE_ORIGIN}/assets/og-image.jpg?v=3`;

export const HOME_SEO = {
  title: 'Santhoshi Matha Store – Digital, Printing & Stationery',
  description:
    'Visit Santhoshi Matha Store in Lalakamagam, Odisha for Aadhaar, PAN & voter help, Xerox, printing, bill payments, travel tickets, and stationery.',
  canonicalPath: '/',
};

export const STATIONERY_SEO = {
  title: 'Stationery & Gift Shop | Santhoshi Matha Store',
  description:
    'Browse pens, notebooks, school supplies, art materials, office essentials, and gifts at Santhoshi Matha Store in Lalakamagam, Odisha.',
  canonicalPath: '/stationery',
};

export function slugifySeo(value: string): string {
  const clean = String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);
  return clean || 'item';
}

export function getCategorySeoSlug(category: string): string {
  return slugifySeo(category);
}

export function getCategorySeoPath(category: string): string {
  return `/stationery/category/${getCategorySeoSlug(category)}`;
}

export function getProductShortId(productId: string): string {
  const stripped = String(productId || '')
    .replace(/^prod-/i, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toLowerCase();
  return stripped.slice(0, 8);
}

export function getProductSeoSlug(product: Pick<StationeryProduct, 'id' | 'name'>): string {
  const nameSlug = slugifySeo(product.name);
  const shortId = getProductShortId(product.id);
  return shortId ? `${nameSlug}-${shortId}` : nameSlug;
}

export function getProductSeoPath(product: Pick<StationeryProduct, 'id' | 'name'>): string {
  return `/stationery/product/${getProductSeoSlug(product)}`;
}

export function findCategoryBySeoSlug(categories: string[], slug: string): string | null {
  const target = slugifySeo(decodeURIComponent(slug || ''));
  if (!target) return null;
  return categories.find((cat) => getCategorySeoSlug(cat) === target) ?? null;
}

export function findProductBySeoSlug(
  products: StationeryProduct[],
  slug: string
): StationeryProduct | null {
  const raw = decodeURIComponent(slug || '').trim().toLowerCase();
  if (!raw) return null;
  const exact = products.find((p) => getProductSeoSlug(p) === raw);
  if (exact) return exact;
  const byId = products.find((p) => p.id.toLowerCase() === raw);
  if (byId) return byId;
  const normalized = slugifySeo(raw);
  return products.find((p) => slugifySeo(p.name) === normalized) ?? null;
}

export interface ParsedStationeryRoute {
  categorySlug: string | null;
  productSlug: string | null;
  query: string;
}

export function parseStationeryLocation(pathname: string, search = ''): ParsedStationeryRoute {
  const cleanPath = String(pathname || '').replace(/\/+$/, '');
  const params = new URLSearchParams(search || '');
  const query = (params.get('q') || '').trim();

  const catMatch = cleanPath.match(/^\/stationery\/category\/([^/]+)$/i);
  if (catMatch) {
    return { categorySlug: catMatch[1], productSlug: null, query };
  }

  const prodMatch = cleanPath.match(/^\/stationery\/product\/([^/]+)$/i);
  if (prodMatch) {
    return { categorySlug: null, productSlug: prodMatch[1], query };
  }

  return { categorySlug: null, productSlug: null, query };
}

export function buildBreadcrumbJsonLd(
  items: Array<{ name: string; path: string }>
): Record<string, unknown> {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: item.path.startsWith('http') ? item.path : `${SITE_ORIGIN}${item.path}`,
    })),
  };
}

export function toAbsoluteImageUrl(src: string | null | undefined): string {
  if (!src) return DEFAULT_OG_IMAGE;
  if (/^https?:\/\//i.test(src)) return src;
  return `${SITE_ORIGIN}${src.startsWith('/') ? '' : '/'}${src}`;
}

export function buildProductJsonLd(
  product: StationeryProduct,
  nowMs: number = Date.now()
): Record<string, unknown> {
  const url = `${SITE_ORIGIN}${getProductSeoPath(product)}`;
  const images = normalizeProductImages(product).map(toAbsoluteImageUrl);
  const liveOffer = isOfferLive(product, nowMs);
  const effectivePrice = liveOffer && product.offer_price != null ? product.offer_price : product.price;
  const inStock = product.availability === 'Available' && product.stock_quantity > 0;

  const offer: Record<string, unknown> = {
    '@type': 'Offer',
    url,
    priceCurrency: 'INR',
    price: Number(effectivePrice.toFixed(2)),
    availability: inStock
      ? 'https://schema.org/InStock'
      : 'https://schema.org/OutOfStock',
    seller: {
      '@type': 'LocalBusiness',
      name: 'Santhoshi Matha Store',
      url: `${SITE_ORIGIN}/`,
    },
  };

  if (liveOffer && product.offer_ends_at) {
    const endMs = Date.parse(product.offer_ends_at);
    if (Number.isFinite(endMs) && endMs > nowMs) {
      offer.priceValidUntil = new Date(endMs).toISOString().slice(0, 10);
    }
  }

  return {
    '@type': 'Product',
    name: product.name,
    description:
      product.description?.trim() ||
      `${product.name} available in the ${product.category} section at Santhoshi Matha Store, Lalakamagam.`,
    category: product.category,
    sku: product.id,
    url,
    image: images.length > 0 ? images : [DEFAULT_OG_IMAGE],
    offers: offer,
  };
}

export interface SeoMetaOptions {
  title: string;
  description: string;
  canonicalPath: string;
  robots?: string;
  ogType?: 'website' | 'product';
  ogImage?: string;
  ogImageAlt?: string;
  jsonLdGraph?: Array<Record<string, unknown>>;
}

function setMeta(attr: 'name' | 'property', key: string, content: string): void {
  if (typeof document === 'undefined') return;
  let el = document.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function setCanonical(href: string): void {
  if (typeof document === 'undefined') return;
  let el = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!el) {
    el = document.createElement('link');
    el.rel = 'canonical';
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

const DYNAMIC_JSONLD_ID = 'sm-dynamic-jsonld';

export function applySeoMeta({
  title,
  description,
  canonicalPath,
  robots = 'index, follow, max-image-preview:large',
  ogType = 'website',
  ogImage = DEFAULT_OG_IMAGE,
  ogImageAlt = 'Santhoshi Matha Store in Lalakamagam, Odisha',
  jsonLdGraph,
}: SeoMetaOptions): void {
  if (typeof document === 'undefined') return;
  const canonicalUrl = canonicalPath.startsWith('http')
    ? canonicalPath
    : `${SITE_ORIGIN}${canonicalPath.startsWith('/') ? '' : '/'}${canonicalPath}`;

  document.title = title;
  setMeta('name', 'description', description);
  setMeta('name', 'robots', robots);
  setCanonical(canonicalUrl);

  setMeta('property', 'og:type', ogType);
  setMeta('property', 'og:title', title);
  setMeta('property', 'og:description', description);
  setMeta('property', 'og:url', canonicalUrl);
  setMeta('property', 'og:image', ogImage);
  setMeta('property', 'og:image:alt', ogImageAlt);

  setMeta('name', 'twitter:title', title);
  setMeta('name', 'twitter:description', description);
  setMeta('name', 'twitter:image', ogImage);

  const existing = document.getElementById(DYNAMIC_JSONLD_ID);
  if (jsonLdGraph && jsonLdGraph.length > 0) {
    const script = existing ?? document.createElement('script');
    script.id = DYNAMIC_JSONLD_ID;
    script.setAttribute('type', 'application/ld+json');
    script.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@graph': jsonLdGraph,
    });
    if (!existing) document.head.appendChild(script);
  } else if (existing) {
    existing.remove();
  }
}
