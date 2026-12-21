/**
 * Santhoshi Matha Store - Cloudflare Worker Backend
 * Serves built static assets from ./dist and provides /api/* endpoints backed by D1 (and optional R2 for images).
 *
 * Single admin account policy:
 *   Only ONE admin account is permitted and its username is strictly locked to "Smstoreadmin".
 *
 * Bindings & Secrets:
 *   env.ASSETS         - Static assets binding (./dist)
 *   env.DB             - Cloudflare D1 database binding
 *   env.IMAGES         - (Optional) Cloudflare R2 bucket for uploaded product images
 *   env.ADMIN_PASSWORD - (Optional secret) Initial password for Smstoreadmin before any OTP password change
 *   env.ADMIN_EMAIL    - (Optional secret) Recovery email for OTP delivery (defaults to store email)
 *   env.SEND_OTP_EMAIL - (Optional binding/hook) Email sender for Workers runtime (Node.js server uses Gmail SMTP via Nodemailer)
 */

const FIXED_ADMIN_USERNAME = 'Smstoreadmin';
const DEFAULT_ADMIN_EMAIL = 'santhoshimathastore@gmail.com';
const SESSION_COOKIE_NAME = 'sm_admin_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours
const LOGIN_MAX_ATTEMPTS = 5;
const LOGIN_LOCKOUT_MS = 1000 * 60; // 60 seconds
const OTP_TTL_MS = 1000 * 60 * 10; // 10 minutes
const OTP_RESEND_COOLDOWN_MS = 1000 * 60; // 60 seconds
const OTP_MAX_ATTEMPTS = 5;
const PBKDF2_ITERATIONS = 100000;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_D1_IMAGE_BYTES = 1200 * 1024; // Keeps base64 safely under D1's 2 MB value limit
const MAX_PRODUCT_IMAGES = 8;
const ALLOWED_AVAILABILITY = new Set([
  'Available',
  'Out of Stock',
  'Temporarily Unavailable',
]);
const ALLOWED_IMAGE_TYPES = new Map([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
]);

const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
};

const SECURE_ADMIN_PAGE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
  'Pragma': 'no-cache',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow, noarchive, nosnippet',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

const PUBLIC_SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: https: blob:; frame-src https://www.google.com https://maps.google.com; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
};

const SITE_ORIGIN = 'https://santhoshimathastore.smstore.workers.dev';
const DEFAULT_OG_IMAGE = `${SITE_ORIGIN}/assets/og-image.jpg?v=2`;
const PUBLIC_PRODUCTS_CACHE_CONTROL = 'public, max-age=30, s-maxage=120, stale-while-revalidate=600';
const SITEMAP_CACHE_CONTROL = 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400';

function getEdgeCache() {
  return typeof caches !== 'undefined' && caches?.default ? caches.default : null;
}

async function purgeProductsCache(origin) {
  const cache = getEdgeCache();
  if (!cache) return;
  try {
    await Promise.all([
      cache.delete(new Request(`${origin}/api/products`, { method: 'GET' })),
      cache.delete(new Request(`${origin}/sitemap.xml`, { method: 'GET' })),
    ]);
  } catch {
    // Cache purge failure is non-fatal; TTL expires automatically
  }
}

function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeHtmlAttr(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJsonForScript(obj) {
  return JSON.stringify(obj).replace(/<\//g, '<\\/');
}

function slugifySeo(value) {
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

function getCategorySeoSlug(category) {
  return slugifySeo(category);
}

function getProductShortId(productId) {
  return String(productId || '')
    .replace(/^prod-/i, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toLowerCase()
    .slice(0, 8);
}

function getProductSeoSlug(product) {
  const nameSlug = slugifySeo(product.name);
  const shortId = getProductShortId(product.id);
  return shortId ? `${nameSlug}-${shortId}` : nameSlug;
}

function findCategoryBySeoSlug(categories, slug) {
  let decoded = '';
  try {
    decoded = decodeURIComponent(slug || '');
  } catch {
    decoded = String(slug || '');
  }
  const target = slugifySeo(decoded);
  if (!target) return null;
  return categories.find((cat) => getCategorySeoSlug(cat) === target) ?? null;
}

function findProductBySeoSlug(products, slug) {
  let decoded = '';
  try {
    decoded = decodeURIComponent(slug || '');
  } catch {
    decoded = String(slug || '');
  }
  const raw = decoded.trim().toLowerCase();
  if (!raw) return null;
  const exact = products.find((p) => getProductSeoSlug(p) === raw);
  if (exact) return exact;
  const byId = products.find((p) => String(p.id || '').toLowerCase() === raw);
  if (byId) return byId;
  const normalized = slugifySeo(raw);
  return products.find((p) => slugifySeo(p.name) === normalized) ?? null;
}

function isWorkerOfferLive(product, nowMs) {
  if (!product?.offer_active) return false;
  if (typeof product.offer_price !== 'number' || !Number.isFinite(product.offer_price)) return false;
  if (product.offer_price <= 0 || product.offer_price >= product.price) return false;
  if (product.offer_ends_at) {
    const endMs = Date.parse(product.offer_ends_at);
    if (!Number.isFinite(endMs) || endMs <= nowMs) return false;
  }
  return true;
}

function toAbsoluteImageUrl(src) {
  if (!src) return DEFAULT_OG_IMAGE;
  if (/^https?:\/\//i.test(src)) return src;
  return `${SITE_ORIGIN}${src.startsWith('/') ? '' : '/'}${src}`;
}

function buildBreadcrumbJsonLd(items) {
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

function buildProductJsonLd(product, nowMs) {
  const url = `${SITE_ORIGIN}/stationery/product/${getProductSeoSlug(product)}`;
  const rawImgs = Array.isArray(product.image_urls) && product.image_urls.length > 0
    ? product.image_urls
    : product.image_url
      ? [product.image_url]
      : [];
  const images = rawImgs.map(toAbsoluteImageUrl);
  const liveOffer = isWorkerOfferLive(product, nowMs);
  const effectivePrice = liveOffer ? product.offer_price : product.price;
  const inStock = product.availability === 'Available' && product.stock_quantity > 0;
  const offer = {
    '@type': 'Offer',
    url,
    priceCurrency: 'INR',
    price: Number(Number(effectivePrice).toFixed(2)),
    availability: inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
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
      String(product.description || '').trim() ||
      `${product.name} available in the ${product.category} section at Santhoshi Matha Store, Lalakamagam.`,
    category: product.category,
    sku: product.id,
    url,
    image: images.length > 0 ? images : [DEFAULT_OG_IMAGE],
    offers: offer,
  };
}

function buildSitemapXml(products) {
  const today = new Date().toISOString().slice(0, 10);
  const entries = [
    { loc: `${SITE_ORIGIN}/`, lastmod: today, changefreq: 'weekly', priority: '1.0' },
    { loc: `${SITE_ORIGIN}/stationery`, lastmod: today, changefreq: 'daily', priority: '0.9' },
  ];

  const categoryLastmod = new Map();
  for (const product of products) {
    const cat = String(product.category || '').trim();
    if (!cat) continue;
    const modDate = String(product.updated_at || product.published_at || today).slice(0, 10);
    const prev = categoryLastmod.get(cat);
    if (!prev || modDate > prev) categoryLastmod.set(cat, modDate);
  }

  for (const [cat, lastmod] of [...categoryLastmod.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    entries.push({
      loc: `${SITE_ORIGIN}/stationery/category/${getCategorySeoSlug(cat)}`,
      lastmod,
      changefreq: 'daily',
      priority: '0.8',
    });
  }

  for (const product of products) {
    const modDate = String(product.updated_at || product.published_at || today).slice(0, 10);
    entries.push({
      loc: `${SITE_ORIGIN}/stationery/product/${getProductSeoSlug(product)}`,
      lastmod: modDate,
      changefreq: 'weekly',
      priority: '0.7',
    });
  }

  const urlsXml = entries
    .map(
      (entry) =>
        `  <url>\n    <loc>${escapeXml(entry.loc)}</loc>\n    <lastmod>${escapeXml(entry.lastmod)}</lastmod>\n    <changefreq>${entry.changefreq}</changefreq>\n    <priority>${entry.priority}</priority>\n  </url>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlsXml}\n</urlset>\n`;
}

function replaceOrInsertHeadTag(html, regex, tag) {
  if (regex.test(html)) {
    return html.replace(regex, tag);
  }
  if (/<\/head>/i.test(html)) {
    return html.replace(/<\/head>/i, `    ${tag}\n  </head>`);
  }
  return `${tag}\n${html}`;
}

function injectHeadMeta(html, meta) {
  let out = String(html || '');
  const escapedTitle = escapeHtmlAttr(meta.title);
  const escapedDesc = escapeHtmlAttr(meta.description);
  const escapedCanonical = escapeHtmlAttr(meta.canonical);
  const escapedRobots = escapeHtmlAttr(meta.robots || 'index, follow, max-image-preview:large');
  const escapedOgType = escapeHtmlAttr(meta.ogType || 'website');
  const escapedOgImage = escapeHtmlAttr(meta.ogImage || DEFAULT_OG_IMAGE);
  const escapedOgImageAlt = escapeHtmlAttr(meta.ogImageAlt || 'Santhoshi Matha Store in Lalakamagam, Odisha');

  out = replaceOrInsertHeadTag(out, /<title>[\s\S]*?<\/title>/i, `<title>${escapedTitle}</title>`);
  out = replaceOrInsertHeadTag(
    out,
    /<meta\s+name=["']description["'][^>]*>/i,
    `<meta name="description" content="${escapedDesc}" />`
  );
  out = replaceOrInsertHeadTag(
    out,
    /<meta\s+name=["']robots["'][^>]*>/i,
    `<meta name="robots" content="${escapedRobots}" />`
  );
  out = replaceOrInsertHeadTag(
    out,
    /<link\s+rel=["']canonical["'][^>]*>/i,
    `<link rel="canonical" href="${escapedCanonical}" />`
  );
  out = replaceOrInsertHeadTag(
    out,
    /<meta\s+property=["']og:type["'][^>]*>/i,
    `<meta property="og:type" content="${escapedOgType}" />`
  );
  out = replaceOrInsertHeadTag(
    out,
    /<meta\s+property=["']og:url["'][^>]*>/i,
    `<meta property="og:url" content="${escapedCanonical}" />`
  );
  out = replaceOrInsertHeadTag(
    out,
    /<meta\s+property=["']og:title["'][^>]*>/i,
    `<meta property="og:title" content="${escapedTitle}" />`
  );
  out = replaceOrInsertHeadTag(
    out,
    /<meta\s+property=["']og:description["'][^>]*>/i,
    `<meta property="og:description" content="${escapedDesc}" />`
  );
  out = replaceOrInsertHeadTag(
    out,
    /<meta\s+property=["']og:image["'][^>]*>/i,
    `<meta property="og:image" content="${escapedOgImage}" />`
  );
  out = replaceOrInsertHeadTag(
    out,
    /<meta\s+property=["']og:image:alt["'][^>]*>/i,
    `<meta property="og:image:alt" content="${escapedOgImageAlt}" />`
  );
  out = replaceOrInsertHeadTag(
    out,
    /<meta\s+name=["']twitter:title["'][^>]*>/i,
    `<meta name="twitter:title" content="${escapedTitle}" />`
  );
  out = replaceOrInsertHeadTag(
    out,
    /<meta\s+name=["']twitter:description["'][^>]*>/i,
    `<meta name="twitter:description" content="${escapedDesc}" />`
  );
  out = replaceOrInsertHeadTag(
    out,
    /<meta\s+name=["']twitter:image["'][^>]*>/i,
    `<meta name="twitter:image" content="${escapedOgImage}" />`
  );

  if (Array.isArray(meta.jsonLdGraph) && meta.jsonLdGraph.length > 0) {
    const ldTag = `<script id="sm-dynamic-jsonld" type="application/ld+json">${safeJsonForScript({
      '@context': 'https://schema.org',
      '@graph': meta.jsonLdGraph,
    })}</script>`;
    out = replaceOrInsertHeadTag(
      out,
      /<script\s+id=["']sm-dynamic-jsonld["'][^>]*>[\s\S]*?<\/script>/i,
      ldTag
    );
  }
  return out;
}

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...JSON_HEADERS, ...extraHeaders },
  });
}

function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex) {
  const clean = String(hex || '');
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function bytesToBase64(bytes) {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function base64ToBytes(base64) {
  const binary = atob(String(base64 || ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function timingSafeEqual(a, b) {
  const enc = new TextEncoder();
  const ab = enc.encode(String(a));
  const bb = enc.encode(String(b));
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i += 1) {
    diff |= ab[i] ^ bb[i];
  }
  return diff === 0;
}

async function sha256Hex(value) {
  const data = new TextEncoder().encode(value);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return bytesToHex(new Uint8Array(hash));
}

async function hashPassword(password, saltHex) {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: hexToBytes(saltHex),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return bytesToHex(new Uint8Array(derived));
}

function generateRandomToken(byteLength = 32) {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

function generateSixDigitOtp() {
  const array = new Uint32Array(1);
  crypto.getRandomValues(array);
  return String(array[0] % 1000000).padStart(6, '0');
}

function maskEmail(email) {
  const clean = String(email || '').trim();
  const at = clean.indexOf('@');
  if (at <= 0) return 'store email';
  const local = clean.slice(0, at);
  const domain = clean.slice(at + 1);
  const prefix = local.slice(0, Math.min(2, local.length));
  return `${prefix}***@${domain}`;
}

function isValidEmail(email) {
  const s = String(email || '').trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) && s.length <= 160;
}

function parseCookies(header) {
  const result = {};
  if (!header) return result;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

function buildSessionCookie(token, maxAgeSeconds) {
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${maxAgeSeconds}`;
}

function isSameOriginRequest(request) {
  const origin = request.headers.get('Origin');
  if (!origin) return true;
  const host = request.headers.get('X-Forwarded-Host') || request.headers.get('Host');
  if (!host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

function isSafeImageUrl(url) {
  if (!url) return true;
  const s = String(url).trim();
  if (!s) return true;
  if (s.startsWith('/api/images/')) return true;
  try {
    const parsed = new URL(s);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function normalizeImageUrls(imageUrl, imageUrls) {
  const list = [];
  if (Array.isArray(imageUrls)) {
    for (const item of imageUrls) {
      if (typeof item === 'string' && item.trim()) {
        list.push(item.trim());
      }
    }
  }
  if (typeof imageUrl === 'string' && imageUrl.trim()) {
    const clean = imageUrl.trim();
    if (!list.includes(clean)) {
      list.unshift(clean);
    }
  }
  const seen = new Set();
  const unique = [];
  for (const url of list) {
    if (!seen.has(url)) {
      seen.add(url);
      unique.push(url);
    }
    if (unique.length >= MAX_PRODUCT_IMAGES) break;
  }
  return unique;
}

function parseProductRow(row) {
  if (!row) return null;
  let parsedUrls = [];
  try {
    const raw = JSON.parse(row.image_urls_json || '[]');
    if (Array.isArray(raw)) parsedUrls = raw;
  } catch {
    parsedUrls = [];
  }
  const imageUrls = normalizeImageUrls(row.image_url, parsedUrls);
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    description: row.description,
    price: row.price,
    unit: row.unit,
    stock_quantity: row.stock_quantity,
    availability: row.availability,
    image_url: imageUrls[0] ?? null,
    image_urls: imageUrls,
    offer_active: Boolean(row.offer_active),
    offer_price:
      row.offer_price === null || row.offer_price === undefined
        ? null
        : Number(row.offer_price),
    offer_label: row.offer_label || null,
    offer_ends_at: row.offer_ends_at || null,
    published_at: row.published_at,
    updated_at: row.updated_at,
  };
}

function validateProductPayload(input) {
  if (!input || typeof input !== 'object') {
    throw new Error('Product details are required');
  }
  const name = String(input.name ?? '').trim();
  const category = String(input.category ?? '').trim();
  const unit = String(input.unit ?? '').trim();
  const availability = String(input.availability ?? '');
  const price = Number(input.price);
  const stock = Number(input.stock_quantity);
  const rawImageUrl = input.image_url ? String(input.image_url).trim() : null;
  const hasExplicitArray = Array.isArray(input.image_urls);
  const imageUrls = hasExplicitArray
    ? normalizeImageUrls(null, input.image_urls)
    : normalizeImageUrls(rawImageUrl, []);

  if (!name || name.length > 120) {
    throw new Error('Product name is required (maximum 120 characters)');
  }
  if (!category || category.length > 60) {
    throw new Error('Category is required (maximum 60 characters)');
  }
  if (!unit || unit.length > 30) {
    throw new Error('Please select a valid unit');
  }
  if (!Number.isFinite(price) || price < 0 || price > 10000000) {
    throw new Error('Enter a valid product price');
  }
  if (!Number.isInteger(stock) || stock < 0 || stock > 10000000) {
    throw new Error('Enter a valid whole-number stock quantity');
  }
  if (!ALLOWED_AVAILABILITY.has(availability)) {
    throw new Error('Select a valid availability status');
  }
  if (stock === 0 && availability === 'Available') {
    throw new Error('A product with zero stock cannot be marked Available');
  }
  for (const url of imageUrls) {
    if (!isSafeImageUrl(url)) {
      throw new Error('Product image URL must be an uploaded image or HTTPS link');
    }
  }

  const offerActive = Boolean(input.offer_active);
  let offerPrice = null;
  let offerLabel = null;
  let offerEndsAt = null;
  if (offerActive) {
    const parsedDeal = Number(input.offer_price);
    if (
      input.offer_price === null ||
      input.offer_price === undefined ||
      !Number.isFinite(parsedDeal) ||
      parsedDeal < 0
    ) {
      throw new Error('Enter a valid offer price for the active deal');
    }
    if (price <= 0 || parsedDeal >= price) {
      throw new Error('Offer price must be lower than the normal M.R.P. price');
    }
    offerPrice = parsedDeal;
    const rawLabel = String(input.offer_label ?? '').trim();
    offerLabel = (rawLabel || 'Limited time deal').slice(0, 40);
    if (input.offer_ends_at) {
      const endsMs = Date.parse(String(input.offer_ends_at));
      if (!Number.isFinite(endsMs)) {
        throw new Error('Enter a valid offer end date and time');
      }
      offerEndsAt = new Date(endsMs).toISOString();
    }
  }

  return {
    name,
    category,
    description: String(input.description ?? '').trim().slice(0, 500),
    price,
    unit,
    stock_quantity: stock,
    availability,
    image_url: imageUrls[0] ?? null,
    image_urls: imageUrls,
    offer_active: offerActive,
    offer_price: offerPrice,
    offer_label: offerLabel,
    offer_ends_at: offerEndsAt,
  };
}

function hasValidImageMagicBytes(bytes, mimeType) {
  if (bytes.length < 12) return false;
  if (mimeType === 'image/jpeg') {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47
    );
  }
  if (mimeType === 'image/webp') {
    return (
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    );
  }
  return false;
}

async function getAdminRow(env) {
  return env.DB.prepare(
    'SELECT id, username, email, password_hash, password_salt FROM admin_users WHERE id = 1'
  ).first();
}

async function getAdminEmail(env) {
  if (env.ADMIN_EMAIL && isValidEmail(env.ADMIN_EMAIL)) {
    return String(env.ADMIN_EMAIL).trim();
  }
  const row = await getAdminRow(env);
  if (row?.email && isValidEmail(row.email)) {
    return row.email;
  }
  return DEFAULT_ADMIN_EMAIL;
}

function validateAdminProfilePayload(input) {
  if (!input || typeof input !== 'object') {
    throw new Error('Profile details are required');
  }
  const displayName = String(input.display_name ?? '').trim();
  const roleTitle = String(input.role_title ?? '').trim() || 'Administrator';
  const email = String(input.email ?? '').trim();
  const phone = String(input.phone ?? '').trim();
  const bio = String(input.bio ?? '').trim();
  const avatarUrl =
    typeof input.avatar_url === 'string' && input.avatar_url.trim()
      ? input.avatar_url.trim()
      : null;

  if (!displayName || displayName.length > 60) {
    throw new Error('Display name is required (maximum 60 characters)');
  }
  if (roleTitle.length > 40) {
    throw new Error('Role title must be 40 characters or fewer');
  }
  if (!isValidEmail(email)) {
    throw new Error('Enter a valid email address');
  }
  if (phone && (phone.length > 24 || !/^[0-9+\-\s()]+$/.test(phone))) {
    throw new Error('Enter a valid contact phone number');
  }
  if (bio.length > 240) {
    throw new Error('Bio / notes must be 240 characters or fewer');
  }
  if (avatarUrl && !isSafeImageUrl(avatarUrl)) {
    throw new Error('Profile photo must be an uploaded image or HTTPS link');
  }

  return {
    display_name: displayName,
    role_title: roleTitle,
    email,
    phone,
    bio,
    avatar_url: avatarUrl,
  };
}

async function getAdminProfile(env) {
  const row = await env.DB.prepare(
    'SELECT username, display_name, role_title, email, phone, bio, avatar_url, updated_at FROM admin_profile WHERE id = 1'
  ).first();
  if (row) {
    return {
      username: FIXED_ADMIN_USERNAME,
      display_name: row.display_name || 'Store Admin',
      role_title: row.role_title || 'Administrator',
      email: row.email || DEFAULT_ADMIN_EMAIL,
      phone: row.phone || '',
      bio: row.bio || '',
      avatar_url: row.avatar_url || null,
      updated_at: row.updated_at || null,
    };
  }
  const email = await getAdminEmail(env);
  return {
    username: FIXED_ADMIN_USERNAME,
    display_name: 'Store Admin',
    role_title: 'Administrator',
    email,
    phone: '',
    bio: '',
    avatar_url: null,
    updated_at: null,
  };
}

async function hasConfiguredAdmin(env) {
  if (env.ADMIN_PASSWORD) {
    return true;
  }
  const row = await getAdminRow(env);
  return Boolean(row);
}

async function sendOtpEmail(env, toEmail, otp) {
  if (typeof env.SEND_OTP_EMAIL === 'function') {
    await env.SEND_OTP_EMAIL({ to: toEmail, otp, username: FIXED_ADMIN_USERNAME });
    return;
  }
  throw new Error(
    'Email delivery on Cloudflare Workers requires a custom SEND_OTP_EMAIL binding. On the Node.js server, Gmail SMTP via Nodemailer is used (SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS, EMAIL_FROM).'
  );
}

async function getSessionUser(request, env) {
  const cookies = parseCookies(request.headers.get('Cookie'));
  const authHeader = request.headers.get('Authorization') || '';
  const bearerToken = authHeader.startsWith('Bearer ')
    ? authHeader.slice(7).trim()
    : '';
  const token = bearerToken || cookies[SESSION_COOKIE_NAME] || '';
  if (!token) return null;

  const tokenHash = await sha256Hex(token);
  const now = new Date().toISOString();
  const row = await env.DB.prepare(
    'SELECT username, expires_at FROM admin_sessions WHERE token_hash = ?'
  )
    .bind(tokenHash)
    .first();

  if (!row || row.expires_at <= now || row.username !== FIXED_ADMIN_USERNAME) {
    if (row) {
      await env.DB.prepare('DELETE FROM admin_sessions WHERE token_hash = ?')
        .bind(tokenHash)
        .run();
    }
    return null;
  }

  return { username: row.username, tokenHash };
}

async function createSession(env, username) {
  const token = generateRandomToken(32);
  const tokenHash = await sha256Hex(token);
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  await env.DB.prepare(
    'INSERT INTO admin_sessions (token_hash, username, expires_at, created_at) VALUES (?, ?, ?, ?)'
  )
    .bind(tokenHash, username, expiresAt, now)
    .run();
  return token;
}

async function listProducts(env) {
  const { results } = await env.DB.prepare(
    'SELECT id, name, category, description, price, unit, stock_quantity, availability, image_url, image_urls_json, offer_active, offer_price, offer_label, offer_ends_at, published_at, updated_at FROM products ORDER BY LOWER(name) ASC'
  ).all();
  return (results || []).map(parseProductRow);
}

async function listAdminState(env) {
  const [products, draftsRes, historyRes] = await Promise.all([
    listProducts(env),
    env.DB.prepare(
      'SELECT id, product_id, operation, payload_json, product_name, created_at, status FROM product_drafts ORDER BY created_at DESC LIMIT 200'
    ).all(),
    env.DB.prepare(
      'SELECT id, product_id, draft_id, operation, before_json, after_json, published_at FROM product_history ORDER BY published_at DESC LIMIT 200'
    ).all(),
  ]);

  const drafts = (draftsRes.results || []).map((row) => ({
    id: row.id,
    product_id: row.product_id,
    operation: row.operation,
    payload: JSON.parse(row.payload_json || '{}'),
    product_name: row.product_name,
    created_at: row.created_at,
    status: row.status,
  }));

  const history = (historyRes.results || []).map((row) => ({
    id: row.id,
    product_id: row.product_id,
    draft_id: row.draft_id,
    operation: row.operation,
    before: row.before_json ? JSON.parse(row.before_json) : null,
    after: row.after_json ? JSON.parse(row.after_json) : null,
    published_at: row.published_at,
  }));

  return { products, drafts, history };
}

async function handleApiRequest(request, env, url, ctx) {
  const { pathname } = url;
  const method = request.method.toUpperCase();

  // CSRF Origin validation for state-changing requests
  if (
    ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) &&
    !isSameOriginRequest(request)
  ) {
    return jsonResponse({ error: 'Cross-origin request denied' }, 403);
  }

  // Health probe used by frontend to detect Cloudflare D1 mode
  if (pathname === '/api/health' && method === 'GET') {
    const dbReady = Boolean(env.DB);
    return jsonResponse({
      ok: dbReady,
      mode: 'cloudflare',
      images: Boolean(env.IMAGES || env.DB),
      imageStorage: env.IMAGES ? 'r2' : 'd1',
      workerVersion: '2026-12-20-v5',
    });
  }

  if (!env.DB) {
    return jsonResponse(
      { error: 'Cloudflare D1 database binding (DB) is not configured' },
      503
    );
  }

  // Public product catalogue (edge-cached + ETag/304, purged automatically on admin publish)
  if (pathname === '/api/products' && method === 'GET') {
    const categoryParam = String(url.searchParams.get('category') || '').trim();
    const limitParam = Number(url.searchParams.get('limit') || 0);
    const hasFilter = Boolean(categoryParam || (Number.isInteger(limitParam) && limitParam > 0));
    const cache = !hasFilter ? getEdgeCache() : null;
    const cacheKey = cache
      ? new Request(`${url.origin}/api/products`, { method: 'GET' })
      : null;

    if (cache && cacheKey) {
      const cached = await cache.match(cacheKey);
      if (cached) {
        const cachedEtag = cached.headers.get('ETag');
        const ifNoneMatch = request.headers.get('If-None-Match');
        if (cachedEtag && ifNoneMatch === cachedEtag) {
          return new Response(null, {
            status: 304,
            headers: {
              ETag: cachedEtag,
              'Cache-Control': PUBLIC_PRODUCTS_CACHE_CONTROL,
              'X-Content-Type-Options': 'nosniff',
            },
          });
        }
        return cached;
      }
    }

    let products = await listProducts(env);
    if (categoryParam) {
      const catKey = categoryParam.toLowerCase();
      products = products.filter((p) => String(p.category || '').trim().toLowerCase() === catKey);
    }
    if (Number.isInteger(limitParam) && limitParam > 0) {
      products = products.slice(0, Math.min(limitParam, 500));
    }

    const bodyText = JSON.stringify({ products });
    const etag = `"${(await sha256Hex(bodyText)).slice(0, 16)}"`;
    const headers = {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': PUBLIC_PRODUCTS_CACHE_CONTROL,
      ETag: etag,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    };

    if (request.headers.get('If-None-Match') === etag) {
      return new Response(null, { status: 304, headers });
    }

    const response = new Response(bodyText, { status: 200, headers });
    if (cache && cacheKey) {
      const cachePut = cache.put(cacheKey, response.clone());
      if (ctx?.waitUntil) {
        ctx.waitUntil(cachePut);
      } else {
        await cachePut;
      }
    }
    return response;
  }

  // Public image serving (prefers R2 when bound, falls back to free D1 product_images table)
  if (pathname.startsWith('/api/images/') && method === 'GET') {
    const key = pathname.slice('/api/images/'.length);
    if (!/^[a-zA-Z0-9_-]+\.(jpg|png|webp)$/.test(key)) {
      return jsonResponse({ error: 'Invalid image key' }, 400);
    }
    if (env.IMAGES) {
      const object = await env.IMAGES.get(key);
      if (object) {
        const ext = key.split('.').pop();
        const contentType =
          ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
        return new Response(object.body, {
          status: 200,
          headers: {
            'Content-Type': contentType,
            'Cache-Control': 'public, max-age=31536000, immutable',
            'X-Content-Type-Options': 'nosniff',
          },
        });
      }
    }
    const row = await env.DB.prepare(
      'SELECT content_type, data_base64 FROM product_images WHERE key = ?'
    )
      .bind(key)
      .first();
    if (!row || !row.data_base64) {
      return jsonResponse({ error: 'Image not found' }, 404);
    }
    const ext = key.split('.').pop();
    const fallbackType =
      ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
    const contentType = ALLOWED_IMAGE_TYPES.has(row.content_type)
      ? row.content_type
      : fallbackType;
    return new Response(base64ToBytes(row.data_base64), {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }

  // Admin auth status & single-account info
  if (pathname === '/api/admin/me' && method === 'GET') {
    const [session, configured, adminEmail] = await Promise.all([
      getSessionUser(request, env),
      hasConfiguredAdmin(env),
      getAdminEmail(env),
    ]);
    return jsonResponse({
      authenticated: Boolean(session),
      username: session ? session.username : null,
      fixedUsername: FIXED_ADMIN_USERNAME,
      needsSetup: !configured,
      maskedEmail: maskEmail(adminEmail),
      emailConfigured: typeof env.SEND_OTP_EMAIL === 'function',
    });
  }

  // One-time setup ONLY for the single fixed username "Smstoreadmin"
  if (pathname === '/api/admin/setup' && method === 'POST') {
    const alreadyConfigured = await hasConfiguredAdmin(env);
    if (alreadyConfigured) {
      return jsonResponse(
        { error: 'Only 1 admin account (Smstoreadmin) is allowed. Multiple accounts cannot be created.' },
        409
      );
    }
    let body;
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ error: 'Invalid JSON request body' }, 400);
    }
    const username = String(body?.username ?? '').trim();
    const password = String(body?.password ?? '');
    const email = String(body?.email ?? DEFAULT_ADMIN_EMAIL).trim();

    if (username !== FIXED_ADMIN_USERNAME) {
      return jsonResponse(
        { error: `Only the single admin username "${FIXED_ADMIN_USERNAME}" is allowed` },
        400
      );
    }
    if (!isValidEmail(email)) {
      return jsonResponse({ error: 'Enter a valid recovery email address' }, 400);
    }
    if (password.length < 8 || password.length > 128) {
      return jsonResponse({ error: 'Password must be at least 8 characters' }, 400);
    }

    const salt = generateRandomToken(16);
    const passwordHash = await hashPassword(password, salt);
    const now = new Date().toISOString();

    try {
      await env.DB.prepare(
        'INSERT INTO admin_users (id, username, email, password_hash, password_salt, created_at, updated_at) VALUES (1, ?, ?, ?, ?, ?, ?)'
      )
        .bind(FIXED_ADMIN_USERNAME, email, passwordHash, salt, now, now)
        .run();
    } catch {
      return jsonResponse(
        { error: 'Only 1 admin account (Smstoreadmin) is allowed. Multiple accounts cannot be created.' },
        409
      );
    }

    const token = await createSession(env, FIXED_ADMIN_USERNAME);
    return jsonResponse(
      { ok: true, username: FIXED_ADMIN_USERNAME, token },
      201,
      { 'Set-Cookie': buildSessionCookie(token, SESSION_TTL_MS / 1000) }
    );
  }

  // Request 6-digit Email OTP to change/reset password for Smstoreadmin
  if (pathname === '/api/admin/otp/request' && method === 'POST') {
    const configured = await hasConfiguredAdmin(env);
    if (!configured) {
      return jsonResponse(
        { error: 'Set up the Smstoreadmin account first before requesting a password change OTP.' },
        400
      );
    }

    // Enforce 60-second resend cooldown
    const latestOtp = await env.DB.prepare(
      'SELECT created_at FROM password_reset_otps WHERE username = ? ORDER BY created_at DESC LIMIT 1'
    )
      .bind(FIXED_ADMIN_USERNAME)
      .first();

    if (latestOtp) {
      const elapsed = Date.now() - Date.parse(latestOtp.created_at);
      if (elapsed < OTP_RESEND_COOLDOWN_MS) {
        const waitSeconds = Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsed) / 1000);
        return jsonResponse(
          { error: `Please wait ${waitSeconds}s before requesting another OTP.` },
          429
        );
      }
    }

    const adminEmail = await getAdminEmail(env);
    const otp = generateSixDigitOtp();
    const otpHash = await sha256Hex(otp);
    const otpId = `otp-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + OTP_TTL_MS).toISOString();

    try {
      await sendOtpEmail(env, adminEmail, otp);
    } catch (err) {
      return jsonResponse(
        { error: err instanceof Error ? err.message : 'Failed to send OTP email' },
        503
      );
    }

    // Invalidate any previous unused OTPs and store only the hashed OTP
    await env.DB.batch([
      env.DB.prepare(
        'UPDATE password_reset_otps SET used_at = ? WHERE username = ? AND used_at IS NULL'
      ).bind(now, FIXED_ADMIN_USERNAME),
      env.DB.prepare(
        'INSERT INTO password_reset_otps (id, username, otp_hash, attempts, expires_at, used_at, created_at) VALUES (?, ?, ?, 0, ?, NULL, ?)'
      ).bind(otpId, FIXED_ADMIN_USERNAME, otpHash, expiresAt, now),
    ]);

    return jsonResponse({
      ok: true,
      maskedEmail: maskEmail(adminEmail),
      expiresInMinutes: 10,
      cooldownSeconds: 60,
    });
  }

  // Verify Email OTP and change password for the single Smstoreadmin account
  if (pathname === '/api/admin/password/change' && method === 'POST') {
    let body;
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ error: 'Invalid JSON request body' }, 400);
    }

    const username = String(body?.username ?? FIXED_ADMIN_USERNAME).trim();
    const otp = String(body?.otp ?? '').trim();
    const newPassword = String(body?.newPassword ?? '');

    if (username !== FIXED_ADMIN_USERNAME) {
      return jsonResponse(
        { error: `Only the single admin username "${FIXED_ADMIN_USERNAME}" is allowed` },
        400
      );
    }
    if (!/^\d{6}$/.test(otp)) {
      return jsonResponse({ error: 'Enter the valid 6-digit OTP code from your email' }, 400);
    }
    if (newPassword.length < 8 || newPassword.length > 128) {
      return jsonResponse({ error: 'New password must be at least 8 characters' }, 400);
    }

    const otpRow = await env.DB.prepare(
      'SELECT id, otp_hash, attempts, expires_at, used_at FROM password_reset_otps WHERE username = ? AND used_at IS NULL ORDER BY created_at DESC LIMIT 1'
    )
      .bind(FIXED_ADMIN_USERNAME)
      .first();

    const now = new Date().toISOString();
    if (!otpRow || otpRow.expires_at <= now) {
      return jsonResponse(
        { error: 'OTP has expired or is invalid. Request a new OTP.' },
        400
      );
    }
    if (Number(otpRow.attempts) >= OTP_MAX_ATTEMPTS) {
      await env.DB.prepare('UPDATE password_reset_otps SET used_at = ? WHERE id = ?')
        .bind(now, otpRow.id)
        .run();
      return jsonResponse(
        { error: 'Too many invalid attempts. Request a new OTP.' },
        429
      );
    }

    const candidateHash = await sha256Hex(otp);
    if (!timingSafeEqual(candidateHash, otpRow.otp_hash)) {
      const nextAttempts = Number(otpRow.attempts) + 1;
      await env.DB.prepare(
        'UPDATE password_reset_otps SET attempts = ?, used_at = ? WHERE id = ?'
      )
        .bind(nextAttempts, nextAttempts >= OTP_MAX_ATTEMPTS ? now : null, otpRow.id)
        .run();
      return jsonResponse(
        {
          error:
            nextAttempts >= OTP_MAX_ATTEMPTS
              ? 'Too many invalid attempts. Request a new OTP.'
              : `Invalid OTP code. ${OTP_MAX_ATTEMPTS - nextAttempts} attempt(s) left.`,
        },
        400
      );
    }

    const salt = generateRandomToken(16);
    const passwordHash = await hashPassword(newPassword, salt);
    const adminEmail = await getAdminEmail(env);
    const existingAdmin = await getAdminRow(env);

    const statements = [
      env.DB.prepare('UPDATE password_reset_otps SET used_at = ? WHERE id = ?').bind(
        now,
        otpRow.id
      ),
      // Revoke all existing sessions whenever the password changes
      env.DB.prepare('DELETE FROM admin_sessions'),
    ];

    if (existingAdmin) {
      statements.push(
        env.DB.prepare(
          'UPDATE admin_users SET password_hash = ?, password_salt = ?, updated_at = ? WHERE id = 1'
        ).bind(passwordHash, salt, now)
      );
    } else {
      statements.push(
        env.DB.prepare(
          'INSERT INTO admin_users (id, username, email, password_hash, password_salt, created_at, updated_at) VALUES (1, ?, ?, ?, ?, ?, ?)'
        ).bind(FIXED_ADMIN_USERNAME, adminEmail, passwordHash, salt, now, now)
      );
    }

    await env.DB.batch(statements);
    return jsonResponse(
      { ok: true, message: 'Password updated successfully. Please sign in with your new password.' },
      200,
      { 'Set-Cookie': buildSessionCookie('', 0) }
    );
  }

  // Admin login (strictly Smstoreadmin only, with D1 brute-force lockout)
  if (pathname === '/api/admin/login' && method === 'POST') {
    const clientIp = (request.headers.get('CF-Connecting-IP') || 'default').slice(0, 80);
    const attemptKey = `login:${clientIp}`;
    const nowIso = new Date().toISOString();

    const attemptRow = await env.DB.prepare(
      'SELECT attempts, locked_until FROM admin_login_attempts WHERE attempt_key = ?'
    )
      .bind(attemptKey)
      .first();

    if (attemptRow?.locked_until && attemptRow.locked_until > nowIso) {
      const waitSeconds = Math.max(
        1,
        Math.ceil((Date.parse(attemptRow.locked_until) - Date.now()) / 1000)
      );
      return jsonResponse(
        { error: `Too many failed sign-in attempts. Please wait ${waitSeconds} second(s) and try again.` },
        429
      );
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ error: 'Invalid JSON request body' }, 400);
    }
    const username = String(body?.username ?? '').trim();
    const password = String(body?.password ?? '');

    let valid = false;
    if (username && password && username === FIXED_ADMIN_USERNAME) {
      const row = await getAdminRow(env);
      if (row && row.password_hash && row.password_salt) {
        const candidateHash = await hashPassword(password, row.password_salt);
        valid = timingSafeEqual(candidateHash, row.password_hash);
      } else if (env.ADMIN_PASSWORD) {
        valid = timingSafeEqual(password, env.ADMIN_PASSWORD);
      }
    }

    if (!valid) {
      const baseAttempts =
        attemptRow?.locked_until && attemptRow.locked_until <= nowIso
          ? 0
          : Number(attemptRow?.attempts ?? 0);
      const nextAttempts = baseAttempts + 1;
      const lockedUntil =
        nextAttempts >= LOGIN_MAX_ATTEMPTS
          ? new Date(Date.now() + LOGIN_LOCKOUT_MS).toISOString()
          : null;

      await env.DB.prepare(
        'INSERT INTO admin_login_attempts (attempt_key, attempts, locked_until, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(attempt_key) DO UPDATE SET attempts = excluded.attempts, locked_until = excluded.locked_until, updated_at = excluded.updated_at'
      )
        .bind(attemptKey, nextAttempts, lockedUntil, nowIso)
        .run();

      if (lockedUntil) {
        return jsonResponse(
          { error: 'Too many failed sign-in attempts. Admin sign-in is locked for 60 seconds.' },
          429
        );
      }
      return jsonResponse({ error: 'Invalid username or password' }, 401);
    }

    // Clear failed login counter on successful sign-in
    await env.DB.prepare('DELETE FROM admin_login_attempts WHERE attempt_key = ?')
      .bind(attemptKey)
      .run();

    const token = await createSession(env, FIXED_ADMIN_USERNAME);
    return jsonResponse(
      { ok: true, username: FIXED_ADMIN_USERNAME, token },
      200,
      { 'Set-Cookie': buildSessionCookie(token, SESSION_TTL_MS / 1000) }
    );
  }

  // Admin logout
  if (pathname === '/api/admin/logout' && method === 'POST') {
    const session = await getSessionUser(request, env);
    if (session) {
      await env.DB.prepare('DELETE FROM admin_sessions WHERE token_hash = ?')
        .bind(session.tokenHash)
        .run();
    }
    return jsonResponse(
      { ok: true },
      200,
      { 'Set-Cookie': buildSessionCookie('', 0) }
    );
  }

  // ---- Protected admin routes below ----
  const session = await getSessionUser(request, env);
  if (!session) {
    return jsonResponse({ error: 'Authentication required' }, 401);
  }

  if (pathname === '/api/admin/state' && method === 'GET') {
    const state = await listAdminState(env);
    return jsonResponse(state);
  }

  if (pathname === '/api/admin/profile' && method === 'GET') {
    const profile = await getAdminProfile(env);
    return jsonResponse({ profile });
  }

  if (pathname === '/api/admin/profile' && method === 'PUT') {
    let body;
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ error: 'Invalid JSON request body' }, 400);
    }
    let validated;
    try {
      validated = validateAdminProfilePayload(body);
    } catch (err) {
      return jsonResponse({ error: err.message }, 400);
    }
    const now = new Date().toISOString();
    const statements = [
      env.DB.prepare(
        'INSERT INTO admin_profile (id, username, display_name, role_title, email, phone, bio, avatar_url, updated_at) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET display_name = excluded.display_name, role_title = excluded.role_title, email = excluded.email, phone = excluded.phone, bio = excluded.bio, avatar_url = excluded.avatar_url, updated_at = excluded.updated_at'
      ).bind(
        FIXED_ADMIN_USERNAME,
        validated.display_name,
        validated.role_title,
        validated.email,
        validated.phone,
        validated.bio,
        validated.avatar_url,
        now
      ),
    ];
    const adminRow = await getAdminRow(env);
    if (adminRow) {
      statements.push(
        env.DB.prepare('UPDATE admin_users SET email = ?, updated_at = ? WHERE id = 1').bind(
          validated.email,
          now
        )
      );
    }
    await env.DB.batch(statements);
    const profile = await getAdminProfile(env);
    return jsonResponse({ ok: true, profile });
  }

  if (pathname === '/api/admin/images' && method === 'POST') {
    const formData = await request.formData();
    const file = formData.get('image');
    if (!(file instanceof File)) {
      return jsonResponse({ error: 'No image file provided' }, 400);
    }
    const ext = ALLOWED_IMAGE_TYPES.get(file.type);
    if (!ext) {
      return jsonResponse(
        { error: 'Only valid JPG, PNG or WebP images are accepted' },
        400
      );
    }
    if (file.size <= 0 || file.size > MAX_IMAGE_BYTES) {
      return jsonResponse({ error: 'Image must be 5 MB or smaller' }, 400);
    }
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    if (!hasValidImageMagicBytes(bytes, file.type)) {
      return jsonResponse({ error: 'Uploaded file is not a valid image' }, 400);
    }
    const key = `${crypto.randomUUID()}.${ext}`;
    if (env.IMAGES) {
      await env.IMAGES.put(key, buffer, {
        httpMetadata: { contentType: file.type },
      });
      return jsonResponse({ image_url: `/api/images/${key}`, storage: 'r2' }, 201);
    }
    if (bytes.byteLength > MAX_D1_IMAGE_BYTES) {
      return jsonResponse(
        {
          error:
            'Image is too large for free D1 storage (max 1.2 MB after compression). Please upload a smaller JPG, PNG, or WebP image.',
        },
        400
      );
    }
    const dataBase64 = bytesToBase64(bytes);
    const now = new Date().toISOString();
    await env.DB.prepare(
      'CREATE TABLE IF NOT EXISTS product_images (key TEXT PRIMARY KEY, content_type TEXT NOT NULL, data_base64 TEXT NOT NULL, size_bytes INTEGER NOT NULL, created_at TEXT NOT NULL)'
    ).run();
    await env.DB.prepare(
      'INSERT INTO product_images (key, content_type, data_base64, size_bytes, created_at) VALUES (?, ?, ?, ?, ?)'
    )
      .bind(key, file.type, dataBase64, bytes.byteLength, now)
      .run();
    return jsonResponse({ image_url: `/api/images/${key}`, storage: 'd1' }, 201);
  }

  if (pathname === '/api/admin/drafts' && method === 'POST') {
    let body;
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ error: 'Invalid JSON request body' }, 400);
    }
    const operation = String(body?.operation ?? '');
    if (!['create', 'update', 'delete'].includes(operation)) {
      return jsonResponse({ error: 'Invalid draft operation' }, 400);
    }
    const now = new Date().toISOString();
    const draftId = `draft-${crypto.randomUUID()}`;

    if (operation === 'delete') {
      const productId = String(body?.product_id ?? '').trim();
      if (!productId) return jsonResponse({ error: 'Product ID required' }, 400);
      const existing = await env.DB.prepare('SELECT id, name FROM products WHERE id = ?')
        .bind(productId)
        .first();
      if (!existing) return jsonResponse({ error: 'Product not found' }, 404);

      await env.DB.prepare(
        'INSERT INTO product_drafts (id, product_id, operation, payload_json, product_name, created_at, status) VALUES (?, ?, ?, ?, ?, ?, ?)'
      )
        .bind(draftId, productId, 'delete', '{}', existing.name, now, 'pending')
        .run();

      const state = await listAdminState(env);
      const draft = state.drafts.find((d) => d.id === draftId);
      return jsonResponse({ draft, state }, 201);
    }

    let validated;
    try {
      validated = validateProductPayload(body?.product);
    } catch (err) {
      return jsonResponse({ error: err.message }, 400);
    }

    let productId = String(body?.product_id ?? '').trim();
    if (operation === 'update') {
      const existing = await env.DB.prepare(
        'SELECT id, image_url, image_urls_json FROM products WHERE id = ?'
      )
        .bind(productId)
        .first();
      if (!existing) return jsonResponse({ error: 'Product not found' }, 404);
      if (
        !Array.isArray(body?.product?.image_urls) &&
        (!validated.image_urls || validated.image_urls.length === 0)
      ) {
        const parsedExisting = parseProductRow({
          ...existing,
          name: validated.name,
          category: validated.category,
          description: validated.description,
          price: validated.price,
          unit: validated.unit,
          stock_quantity: validated.stock_quantity,
          availability: validated.availability,
          published_at: '',
          updated_at: '',
        });
        validated.image_urls = parsedExisting.image_urls;
        validated.image_url = parsedExisting.image_url;
      }
    } else {
      productId = `prod-${crypto.randomUUID()}`;
    }

    await env.DB.prepare(
      'INSERT INTO product_drafts (id, product_id, operation, payload_json, product_name, created_at, status) VALUES (?, ?, ?, ?, ?, ?, ?)'
    )
      .bind(
        draftId,
        productId,
        operation,
        JSON.stringify(validated),
        validated.name,
        now,
        'pending'
      )
      .run();

    const state = await listAdminState(env);
    const draft = state.drafts.find((d) => d.id === draftId);
    return jsonResponse({ draft, state }, 201);
  }

  const updateDraftMatch = pathname.match(/^\/api\/admin\/drafts\/([^/]+)$/);
  if (updateDraftMatch && method === 'PUT') {
    const draftId = decodeURIComponent(updateDraftMatch[1]);
    const existingDraft = await env.DB.prepare(
      'SELECT id, operation, status FROM product_drafts WHERE id = ? AND status = ?'
    )
      .bind(draftId, 'pending')
      .first();
    if (!existingDraft || existingDraft.operation === 'delete') {
      return jsonResponse({ error: 'Pending draft not found' }, 404);
    }
    let body;
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ error: 'Invalid JSON request body' }, 400);
    }
    let validated;
    try {
      validated = validateProductPayload(body?.product);
    } catch (err) {
      return jsonResponse({ error: err.message }, 400);
    }
    const now = new Date().toISOString();
    await env.DB.prepare(
      'UPDATE product_drafts SET payload_json = ?, product_name = ?, created_at = ? WHERE id = ? AND status = ?'
    )
      .bind(JSON.stringify(validated), validated.name, now, draftId, 'pending')
      .run();

    const state = await listAdminState(env);
    const draft = state.drafts.find((d) => d.id === draftId);
    return jsonResponse({ draft, state });
  }

  const publishMatch = pathname.match(/^\/api\/admin\/drafts\/([^/]+)\/publish$/);
  if (publishMatch && method === 'POST') {
    const draftId = decodeURIComponent(publishMatch[1]);
    const draftRow = await env.DB.prepare(
      'SELECT id, product_id, operation, payload_json, product_name, status FROM product_drafts WHERE id = ? AND status = ?'
    )
      .bind(draftId, 'pending')
      .first();
    if (!draftRow) {
      return jsonResponse({ error: 'Pending draft not found' }, 404);
    }

    const beforeRow = await env.DB.prepare(
      'SELECT id, name, category, description, price, unit, stock_quantity, availability, image_url, image_urls_json, offer_active, offer_price, offer_label, offer_ends_at, published_at, updated_at FROM products WHERE id = ?'
    )
      .bind(draftRow.product_id)
      .first();
    const before = beforeRow ? parseProductRow(beforeRow) : null;

    const now = new Date().toISOString();
    const historyId = `hist-${crypto.randomUUID()}`;
    const statements = [];
    let after = null;

    if (draftRow.operation === 'create') {
      const payload = validateProductPayload(JSON.parse(draftRow.payload_json || '{}'));
      after = {
        id: draftRow.product_id,
        ...payload,
        published_at: now,
        updated_at: now,
      };
      statements.push(
        env.DB.prepare(
          'INSERT INTO products (id, name, category, description, price, unit, stock_quantity, availability, image_url, image_urls_json, offer_active, offer_price, offer_label, offer_ends_at, published_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        ).bind(
          after.id,
          after.name,
          after.category,
          after.description,
          after.price,
          after.unit,
          after.stock_quantity,
          after.availability,
          after.image_url,
          JSON.stringify(after.image_urls || []),
          after.offer_active ? 1 : 0,
          after.offer_price ?? null,
          after.offer_label ?? null,
          after.offer_ends_at ?? null,
          after.published_at,
          after.updated_at
        )
      );
    } else if (draftRow.operation === 'update') {
      if (!before) {
        return jsonResponse({ error: 'Product not found' }, 404);
      }
      const rawDraftPayload = JSON.parse(draftRow.payload_json || '{}');
      const payload = validateProductPayload(rawDraftPayload);
      const nextUrls = Array.isArray(rawDraftPayload.image_urls)
        ? payload.image_urls
        : normalizeImageUrls(payload.image_url || before.image_url, before.image_urls);
      after = {
        ...before,
        ...payload,
        image_url: nextUrls[0] ?? null,
        image_urls: nextUrls,
        updated_at: now,
      };
      statements.push(
        env.DB.prepare(
          'UPDATE products SET name = ?, category = ?, description = ?, price = ?, unit = ?, stock_quantity = ?, availability = ?, image_url = ?, image_urls_json = ?, offer_active = ?, offer_price = ?, offer_label = ?, offer_ends_at = ?, updated_at = ? WHERE id = ?'
        ).bind(
          after.name,
          after.category,
          after.description,
          after.price,
          after.unit,
          after.stock_quantity,
          after.availability,
          after.image_url,
          JSON.stringify(after.image_urls || []),
          after.offer_active ? 1 : 0,
          after.offer_price ?? null,
          after.offer_label ?? null,
          after.offer_ends_at ?? null,
          after.updated_at,
          after.id
        )
      );
    } else {
      statements.push(
        env.DB.prepare('DELETE FROM products WHERE id = ?').bind(draftRow.product_id)
      );
    }

    statements.push(
      env.DB.prepare('UPDATE product_drafts SET status = ? WHERE id = ?').bind(
        'published',
        draftId
      ),
      env.DB.prepare(
        'INSERT INTO product_history (id, product_id, draft_id, operation, before_json, after_json, published_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).bind(
        historyId,
        draftRow.product_id,
        draftId,
        draftRow.operation,
        before ? JSON.stringify(before) : null,
        after ? JSON.stringify(after) : null,
        now
      )
    );

    await env.DB.batch(statements);
    const purgePromise = purgeProductsCache(url.origin);
    if (ctx?.waitUntil) {
      ctx.waitUntil(purgePromise);
    } else {
      await purgePromise;
    }
    const state = await listAdminState(env);
    return jsonResponse({ ok: true, product: after, state });
  }

  const cancelMatch = pathname.match(/^\/api\/admin\/drafts\/([^/]+)\/cancel$/);
  if (cancelMatch && method === 'POST') {
    const draftId = decodeURIComponent(cancelMatch[1]);
    const res = await env.DB.prepare(
      'UPDATE product_drafts SET status = ? WHERE id = ? AND status = ?'
    )
      .bind('cancelled', draftId, 'pending')
      .run();
    if (!res.meta || res.meta.changes === 0) {
      return jsonResponse({ error: 'Pending draft not found' }, 404);
    }
    const state = await listAdminState(env);
    return jsonResponse({ ok: true, state });
  }

  return jsonResponse({ error: 'API route not found' }, 404);
}

const D1_SCHEMA_STATEMENTS = [
  "CREATE TABLE IF NOT EXISTS admin_users (id INTEGER PRIMARY KEY CHECK (id = 1), username TEXT NOT NULL UNIQUE CHECK (username = 'Smstoreadmin'), email TEXT NOT NULL DEFAULT 'santhoshimathastore@gmail.com', password_hash TEXT NOT NULL, password_salt TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS password_reset_otps (id TEXT PRIMARY KEY, username TEXT NOT NULL CHECK (username = 'Smstoreadmin'), otp_hash TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, expires_at TEXT NOT NULL, used_at TEXT, created_at TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS admin_sessions (token_hash TEXT PRIMARY KEY, username TEXT NOT NULL CHECK (username = 'Smstoreadmin'), expires_at TEXT NOT NULL, created_at TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS admin_login_attempts (attempt_key TEXT PRIMARY KEY, attempts INTEGER NOT NULL DEFAULT 0, locked_until TEXT, updated_at TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS admin_profile (id INTEGER PRIMARY KEY CHECK (id = 1), username TEXT NOT NULL UNIQUE CHECK (username = 'Smstoreadmin'), display_name TEXT NOT NULL DEFAULT 'Store Admin', role_title TEXT NOT NULL DEFAULT 'Administrator', email TEXT NOT NULL DEFAULT 'santhoshimathastore@gmail.com', phone TEXT NOT NULL DEFAULT '', bio TEXT NOT NULL DEFAULT '', avatar_url TEXT, updated_at TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS products (id TEXT PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', price REAL NOT NULL CHECK (price >= 0), unit TEXT NOT NULL, stock_quantity INTEGER NOT NULL CHECK (stock_quantity >= 0), availability TEXT NOT NULL CHECK (availability IN ('Available', 'Out of Stock', 'Temporarily Unavailable')), image_url TEXT, image_urls_json TEXT NOT NULL DEFAULT '[]', offer_active INTEGER NOT NULL DEFAULT 0, offer_price REAL, offer_label TEXT, offer_ends_at TEXT, published_at TEXT NOT NULL, updated_at TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS product_drafts (id TEXT PRIMARY KEY, product_id TEXT NOT NULL, operation TEXT NOT NULL CHECK (operation IN ('create', 'update', 'delete')), payload_json TEXT NOT NULL, product_name TEXT NOT NULL, created_at TEXT NOT NULL, status TEXT NOT NULL CHECK (status IN ('pending', 'published', 'cancelled')))",
  "CREATE TABLE IF NOT EXISTS product_history (id TEXT PRIMARY KEY, product_id TEXT NOT NULL, draft_id TEXT NOT NULL, operation TEXT NOT NULL CHECK (operation IN ('create', 'update', 'delete')), before_json TEXT, after_json TEXT, published_at TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS product_images (key TEXT PRIMARY KEY, content_type TEXT NOT NULL, data_base64 TEXT NOT NULL, size_bytes INTEGER NOT NULL, created_at TEXT NOT NULL)",
  'CREATE INDEX IF NOT EXISTS idx_products_name ON products(name)',
  'CREATE INDEX IF NOT EXISTS idx_products_category_name ON products(category, name)',
  'CREATE INDEX IF NOT EXISTS idx_products_offer_active ON products(offer_active, offer_ends_at)',
  'CREATE INDEX IF NOT EXISTS idx_drafts_status ON product_drafts(status, created_at DESC)',
  'CREATE INDEX IF NOT EXISTS idx_history_published ON product_history(published_at DESC)',
  'CREATE INDEX IF NOT EXISTS idx_sessions_expires ON admin_sessions(expires_at)',
  'CREATE INDEX IF NOT EXISTS idx_otps_created ON password_reset_otps(created_at DESC)',
];

async function ensureD1Schema(env) {
  if (!env?.DB) return;
  await env.DB.batch(D1_SCHEMA_STATEMENTS.map((sql) => env.DB.prepare(sql)));
}

function isMissingTableError(err) {
  const msg = String(err?.message || err || '');
  return /no such table/i.test(msg);
}

function getSafeApiError(err) {
  const msg = String(err?.message || '');
  if (/no such table/i.test(msg)) {
    return {
      status: 503,
      error: 'Database tables are not initialized yet. Run cloudflare/schema.sql on your D1 database.',
    };
  }
  if (/no such column/i.test(msg)) {
    return {
      status: 503,
      error: 'Database schema is out of date. Please apply cloudflare/schema.sql to your D1 database.',
    };
  }
  if (/D1_ERROR|SQLITE_/i.test(msg)) {
    return {
      status: 503,
      error: 'Database error occurred. Please check your D1 database binding and schema.',
    };
  }
  const errName = String(err?.name || 'Error').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 40) || 'Error';
  return {
    status: 500,
    error: `Internal server error (${errName})`,
  };
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const lowerPath = url.pathname.toLowerCase();

    if (lowerPath.startsWith('/api/')) {
      const canRetryBody = lowerPath !== '/api/admin/images';
      const retryRequest = canRetryBody ? request.clone() : null;
      try {
        return await handleApiRequest(request, env, url, ctx);
      } catch (err) {
        if (env?.DB && isMissingTableError(err)) {
          try {
            await ensureD1Schema(env);
            if (retryRequest) {
              return await handleApiRequest(retryRequest, env, url, ctx);
            }
          } catch (retryErr) {
            console.error('Worker API schema init/retry error:', retryErr);
            const mapped = getSafeApiError(retryErr);
            return jsonResponse({ error: mapped.error }, mapped.status);
          }
        }
        console.error('Worker API error:', err);
        const mapped = getSafeApiError(err);
        return jsonResponse({ error: mapped.error }, mapped.status);
      }
    }

    // Block the old predictable /admin path completely
    if (lowerPath === '/admin' || lowerPath.startsWith('/admin/')) {
      return new Response('Not Found', {
        status: 404,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'X-Robots-Tag': 'noindex, nofollow, noarchive',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    // Dynamic XML sitemap backed by D1 + edge cache (purged automatically on admin publish)
    if (lowerPath === '/sitemap.xml' && (request.method === 'GET' || request.method === 'HEAD')) {
      const cache = getEdgeCache();
      const cacheKey = new Request(`${url.origin}/sitemap.xml`, { method: 'GET' });
      if (cache && request.method === 'GET') {
        const cached = await cache.match(cacheKey);
        if (cached) return cached;
      }

      let products = [];
      if (env.DB) {
        try {
          products = await listProducts(env);
        } catch (err) {
          console.error('Sitemap D1 query error:', err);
        }
      }
      const xml = buildSitemapXml(products);
      const resHeaders = {
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': SITEMAP_CACHE_CONTROL,
        'X-Content-Type-Options': 'nosniff',
      };
      if (request.method === 'HEAD') {
        return new Response(null, { status: 200, headers: resHeaders });
      }
      const response = new Response(xml, { status: 200, headers: resHeaders });
      if (cache) {
        const putPromise = cache.put(cacheKey, response.clone()).catch(() => {});
        if (ctx?.waitUntil) {
          ctx.waitUntil(putPromise);
        }
      }
      return response;
    }

    const fetchSpaIndexHtml = () =>
      env.ASSETS.fetch(new Request(`${url.origin}/index.html`, { method: 'GET' }));

    // Harden the private /smstoreadmin route with strict no-cache & noindex headers
    if (lowerPath === '/smstoreadmin' || lowerPath.startsWith('/smstoreadmin/')) {
      const spaResponse = await fetchSpaIndexHtml();
      const headers = new Headers(spaResponse.headers);
      for (const [key, value] of Object.entries(SECURE_ADMIN_PAGE_HEADERS)) {
        headers.set(key, value);
      }
      return new Response(spaResponse.body, {
        status: 200,
        headers,
      });
    }

    const normalizedPath = lowerPath.replace(/\/+$/, '') || '/';
    const rawPath = url.pathname.replace(/\/+$/, '') || '/';
    const hasSearchQuery = Boolean((url.searchParams.get('q') || '').trim());

    // Stationery shop listing (edge-injected meta + BreadcrumbList JSON-LD)
    if (normalizedPath === '/stationery') {
      const spaResponse = await fetchSpaIndexHtml();
      const headers = new Headers(spaResponse.headers);
      for (const [key, value] of Object.entries(PUBLIC_SECURITY_HEADERS)) {
        headers.set(key, value);
      }
      headers.set('Content-Type', 'text/html; charset=utf-8');
      headers.delete('Content-Length');
      const html = await spaResponse.text();
      const injected = injectHeadMeta(html, {
        title: 'Stationery & Gift Shop | Santhoshi Matha Store',
        description:
          'Browse pens, notebooks, school supplies, art materials, office essentials, and gifts at Santhoshi Matha Store in Lalakamagam, Odisha.',
        canonical: `${SITE_ORIGIN}/stationery`,
        robots: hasSearchQuery ? 'noindex, follow' : 'index, follow, max-image-preview:large',
        jsonLdGraph: [
          buildBreadcrumbJsonLd([
            { name: 'Home', path: '/' },
            { name: 'Stationery Shop', path: '/stationery' },
          ]),
        ],
      });
      return new Response(injected, { status: 200, headers });
    }

    // Category SEO route
    const catMatch = rawPath.match(/^\/stationery\/category\/([^/]+)$/i);
    if (catMatch) {
      const spaResponse = await fetchSpaIndexHtml();
      const headers = new Headers(spaResponse.headers);
      for (const [key, value] of Object.entries(PUBLIC_SECURITY_HEADERS)) {
        headers.set(key, value);
      }
      headers.set('Content-Type', 'text/html; charset=utf-8');
      headers.delete('Content-Length');
      const html = await spaResponse.text();
      let products = null;
      if (env.DB) {
        try {
          products = await listProducts(env);
        } catch {
          products = null;
        }
      }
      const categories = products
        ? [...new Set(products.map((p) => String(p.category || '').trim()).filter(Boolean))]
        : [];
      const matchedCat = products ? findCategoryBySeoSlug(categories, catMatch[1]) : null;
      if (products && !matchedCat) {
        headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
        headers.set('Cache-Control', 'no-store');
        const notFoundHtml = injectHeadMeta(html, {
          title: 'Category Not Found | Santhoshi Matha Store',
          description: 'The requested product category could not be found.',
          canonical: `${SITE_ORIGIN}${rawPath}`,
          robots: 'noindex, nofollow, noarchive, nosnippet',
        });
        return new Response(notFoundHtml, { status: 404, headers });
      }
      const catLabel = matchedCat || decodeURIComponent(catMatch[1]).replace(/-/g, ' ');
      const catSlug = getCategorySeoSlug(catLabel);
      const injected = injectHeadMeta(html, {
        title: `${catLabel} – Stationery | Santhoshi Matha Store`,
        description: `Explore ${catLabel} items available at Santhoshi Matha Store in Lalakamagam, Odisha. View current prices, live offers, and stock availability.`,
        canonical: `${SITE_ORIGIN}/stationery/category/${catSlug}`,
        robots: hasSearchQuery ? 'noindex, follow' : 'index, follow, max-image-preview:large',
        jsonLdGraph: [
          buildBreadcrumbJsonLd([
            { name: 'Home', path: '/' },
            { name: 'Stationery Shop', path: '/stationery' },
            { name: catLabel, path: `/stationery/category/${catSlug}` },
          ]),
        ],
      });
      return new Response(injected, { status: 200, headers });
    }

    // Product SEO route
    const prodMatch = rawPath.match(/^\/stationery\/product\/([^/]+)$/i);
    if (prodMatch) {
      const spaResponse = await fetchSpaIndexHtml();
      const headers = new Headers(spaResponse.headers);
      for (const [key, value] of Object.entries(PUBLIC_SECURITY_HEADERS)) {
        headers.set(key, value);
      }
      headers.set('Content-Type', 'text/html; charset=utf-8');
      headers.delete('Content-Length');
      const html = await spaResponse.text();
      let products = null;
      if (env.DB) {
        try {
          products = await listProducts(env);
        } catch {
          products = null;
        }
      }
      const matchedProduct = products ? findProductBySeoSlug(products, prodMatch[1]) : null;
      if (products && !matchedProduct) {
        headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
        headers.set('Cache-Control', 'no-store');
        const notFoundHtml = injectHeadMeta(html, {
          title: 'Product Not Found | Santhoshi Matha Store',
          description: 'The requested product could not be found.',
          canonical: `${SITE_ORIGIN}${rawPath}`,
          robots: 'noindex, nofollow, noarchive, nosnippet',
        });
        return new Response(notFoundHtml, { status: 404, headers });
      }
      if (matchedProduct) {
        const prodSlug = getProductSeoSlug(matchedProduct);
        const firstImg =
          (Array.isArray(matchedProduct.image_urls) && matchedProduct.image_urls[0]) ||
          matchedProduct.image_url ||
          null;
        const desc = (
          String(matchedProduct.description || '').trim() ||
          `Buy ${matchedProduct.name} (${matchedProduct.category}) at Santhoshi Matha Store in Lalakamagam, Odisha.`
        ).slice(0, 158);
        const injected = injectHeadMeta(html, {
          title: `${matchedProduct.name} | Santhoshi Matha Store`,
          description: desc,
          canonical: `${SITE_ORIGIN}/stationery/product/${prodSlug}`,
          robots: 'index, follow, max-image-preview:large',
          ogType: 'product',
          ogImage: toAbsoluteImageUrl(firstImg),
          ogImageAlt: matchedProduct.name,
          jsonLdGraph: [
            buildBreadcrumbJsonLd([
              { name: 'Home', path: '/' },
              { name: 'Stationery Shop', path: '/stationery' },
              {
                name: matchedProduct.category,
                path: `/stationery/category/${getCategorySeoSlug(matchedProduct.category)}`,
              },
              { name: matchedProduct.name, path: `/stationery/product/${prodSlug}` },
            ]),
            buildProductJsonLd(matchedProduct, Date.now()),
          ],
        });
        return new Response(injected, { status: 200, headers });
      }
      return new Response(html, { status: 200, headers });
    }

    const assetResponse = await env.ASSETS.fetch(request);
    const headers = new Headers(assetResponse.headers);

    // Home page or genuine static asset matched
    const contentType = headers.get('Content-Type') || '';
    if (normalizedPath === '/' || normalizedPath === '/index.html') {
      for (const [key, value] of Object.entries(PUBLIC_SECURITY_HEADERS)) {
        headers.set(key, value);
      }
      return new Response(assetResponse.body, {
        status: assetResponse.status,
        statusText: assetResponse.statusText,
        headers,
      });
    }

    if (assetResponse.status !== 404 && !contentType.includes('text/html')) {
      if (lowerPath.startsWith('/assets/')) {
        if (lowerPath.match(/-[a-zA-Z0-9_-]{8,}\.(js|css)$/)) {
          headers.set('Cache-Control', 'public, max-age=31536000, immutable');
        } else {
          headers.set('Cache-Control', 'public, max-age=604800, stale-while-revalidate=86400');
        }
        headers.set('X-Content-Type-Options', 'nosniff');
      }
      return new Response(assetResponse.body, {
        status: assetResponse.status,
        statusText: assetResponse.statusText,
        headers,
      });
    }

    // Any unknown path -> serve SPA 404 page with genuine HTTP 404 status and noindex
    const spaResponse = await fetchSpaIndexHtml();
    const notFoundHeaders = new Headers(spaResponse.headers);
    for (const [key, value] of Object.entries(PUBLIC_SECURITY_HEADERS)) {
      notFoundHeaders.set(key, value);
    }
    notFoundHeaders.set('Content-Type', 'text/html; charset=utf-8');
    notFoundHeaders.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
    notFoundHeaders.set('Cache-Control', 'no-store');
    notFoundHeaders.delete('Content-Length');
    const html = await spaResponse.text();
    const notFoundHtml = injectHeadMeta(html, {
      title: 'Page Not Found | Santhoshi Matha Store',
      description: 'The requested page could not be found on Santhoshi Matha Store.',
      canonical: `${SITE_ORIGIN}${rawPath}`,
      robots: 'noindex, nofollow, noarchive, nosnippet',
    });
    return new Response(notFoundHtml, { status: 404, headers: notFoundHeaders });
  },
};
