import {
  AVAILABILITY_OPTIONS,
  INITIAL_STATIONERY_PRODUCTS,
  STATIONERY_CATEGORIES,
  type AvailabilityStatus,
  type StationeryProduct,
} from '../data/storeData';

export type DraftOperation = 'create' | 'update' | 'delete';
export type DraftStatus = 'pending' | 'published' | 'cancelled';

export const MAX_PRODUCT_IMAGES = 8;

export interface ProductPayload {
  name: string;
  category: string;
  description: string;
  price: number;
  unit: string;
  stock_quantity: number;
  availability: AvailabilityStatus;
  image_url: string | null;
  image_urls?: string[];
  offer_active?: boolean;
  offer_price?: number | null;
  offer_label?: string | null;
  offer_ends_at?: string | null;
}

export const DEFAULT_OFFER_LABEL = 'Limited time deal';

export const OFFER_LABEL_PRESETS = [
  'Limited time deal',
  'Festival offer',
  'Special offer',
  'Weekend deal',
] as const;

export interface ProductDraft {
  id: string;
  product_id: string;
  operation: DraftOperation;
  payload: Partial<ProductPayload>;
  product_name: string;
  created_at: string;
  status: DraftStatus;
}

export interface ProductHistoryEntry {
  id: string;
  product_id: string;
  draft_id: string;
  operation: DraftOperation;
  before: StationeryProduct | null;
  after: StationeryProduct | null;
  published_at: string;
}

export interface StationeryStoreState {
  products: StationeryProduct[];
  drafts: ProductDraft[];
  history: ProductHistoryEntry[];
  categories?: string[];
  deletedCategories?: string[];
}

export interface ProductFilterCriteria {
  query: string;
  category: string;
  availability: string;
}

export interface InventoryStats {
  publishedCount: number;
  pendingDraftCount: number;
  outOfStockCount: number;
}

export const STORAGE_KEY = 'sm_store_stationery_v1';
const ADMIN_SESSION_KEY = 'sm_store_admin_session_v1';
const LOCAL_ADMIN_PASSWORD_KEY = 'sm_store_admin_local_pw_v1';
const LOCAL_ADMIN_OTP_KEY = 'sm_store_admin_local_otp_v1';
const ADMIN_PROFILE_KEY = 'sm_store_admin_profile_v1';

export const FIXED_ADMIN_USERNAME = 'Smstoreadmin';
export const DEFAULT_ADMIN_EMAIL = 'santhoshimathastore@gmail.com';

export interface AdminProfile {
  username: string;
  display_name: string;
  role_title: string;
  email: string;
  phone: string;
  bio: string;
  avatar_url: string | null;
  updated_at: string | null;
}

export const DEMO_ADMIN_CREDENTIALS = {
  username: FIXED_ADMIN_USERNAME,
  password:
    typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.PROD
      ? ''
      : 'santhoshi123',
} as const;

export function formatINR(value: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(Number(value) || 0);
}

/**
 * Formats an amount for Amazon-style deal display (e.g. "499" or "2,499.50").
 */
export function formatDealAmount(value: number): string {
  const num = Number(value) || 0;
  const hasDecimals = Math.abs(num - Math.round(num)) >= 0.005;
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: hasDecimals ? 2 : 0,
  }).format(num);
}

export function isOfferLive(
  product?: {
    price?: number;
    offer_active?: boolean;
    offer_price?: number | null;
    offer_ends_at?: string | null;
  } | null,
  nowMs: number = Date.now()
): boolean {
  if (!product || !product.offer_active) return false;
  const mrp = Number(product.price);
  const deal = Number(product.offer_price);
  if (!Number.isFinite(mrp) || mrp <= 0) return false;
  if (!Number.isFinite(deal) || deal < 0 || deal >= mrp) return false;
  if (product.offer_ends_at) {
    const endsMs = Date.parse(product.offer_ends_at);
    if (!Number.isFinite(endsMs) || endsMs <= nowMs) {
      return false;
    }
  }
  return true;
}

export function hasOfferExpired(
  product?: {
    offer_active?: boolean;
    offer_ends_at?: string | null;
  } | null,
  nowMs: number = Date.now()
): boolean {
  if (!product || !product.offer_active || !product.offer_ends_at) return false;
  const endsMs = Date.parse(product.offer_ends_at);
  return Number.isFinite(endsMs) && endsMs <= nowMs;
}

export function getOfferDiscountPercent(mrp: number, offerPrice: number): number {
  const m = Number(mrp);
  const d = Number(offerPrice);
  if (!Number.isFinite(m) || m <= 0 || !Number.isFinite(d) || d >= m || d < 0) {
    return 0;
  }
  return Math.max(1, Math.min(99, Math.round(((m - d) / m) * 100)));
}

export function getOfferTimeRemaining(
  offerEndsAt?: string | null,
  nowMs: number = Date.now()
): { expired: boolean; text: string; totalSeconds: number } | null {
  if (!offerEndsAt) return null;
  const endsMs = Date.parse(offerEndsAt);
  if (!Number.isFinite(endsMs)) return null;
  const diffMs = endsMs - nowMs;
  if (diffMs <= 0) {
    return { expired: true, text: 'Ended', totalSeconds: 0 };
  }
  const totalSeconds = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');

  if (days > 0) {
    return {
      expired: false,
      totalSeconds,
      text: `${days}d ${pad(hours)}h ${pad(minutes)}m`,
    };
  }
  if (hours > 0) {
    return {
      expired: false,
      totalSeconds,
      text: `${pad(hours)}h ${pad(minutes)}m ${pad(seconds)}s`,
    };
  }
  return {
    expired: false,
    totalSeconds,
    text: `${pad(minutes)}m ${pad(seconds)}s`,
  };
}

/**
 * Returns a clean, deduplicated array of product image URLs (max 8).
 * Backwards compatible with legacy records that only specify `image_url`.
 */
export function normalizeProductImages(input?: {
  image_url?: string | null;
  image_urls?: string[] | null;
} | null): string[] {
  if (!input) return [];
  const rawList: string[] = [];
  if (Array.isArray(input.image_urls)) {
    for (const url of input.image_urls) {
      if (typeof url === 'string' && url.trim()) {
        rawList.push(url.trim());
      }
    }
  }
  if (typeof input.image_url === 'string' && input.image_url.trim()) {
    if (!rawList.includes(input.image_url.trim())) {
      rawList.unshift(input.image_url.trim());
    }
  }
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const url of rawList) {
    if (!seen.has(url)) {
      seen.add(url);
      unique.push(url);
    }
    if (unique.length >= MAX_PRODUCT_IMAGES) break;
  }
  return unique;
}

export function isSafeProductImageUrl(url: string): boolean {
  const s = url.trim();
  if (!s) return false;
  if (s.startsWith('/api/images/')) return true;
  if (s.startsWith('data:image/jpeg;base64,')) return true;
  if (s.startsWith('data:image/png;base64,')) return true;
  if (s.startsWith('data:image/webp;base64,')) return true;
  try {
    const parsed = new URL(s);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function validateProductPayload(input: Partial<ProductPayload>): ProductPayload {
  if (!input || typeof input !== 'object') {
    throw new Error('Product details are required');
  }

  const name = String(input.name ?? '').trim();
  const category = String(input.category ?? '').trim();
  const unit = String(input.unit ?? '').trim();
  const availability = String(input.availability ?? '') as AvailabilityStatus;
  const price = Number(input.price);
  const stock = Number(input.stock_quantity);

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
  if (!AVAILABILITY_OPTIONS.includes(availability)) {
    throw new Error('Select a valid availability status');
  }
  if (stock === 0 && availability === 'Available') {
    throw new Error('A product with zero stock cannot be marked Available');
  }

  const rawImages = Array.isArray(input.image_urls)
    ? input.image_urls.filter((u): u is string => typeof u === 'string' && Boolean(u.trim()))
    : [];
  const mergedImages =
    rawImages.length > 0
      ? normalizeProductImages({ image_urls: rawImages })
      : normalizeProductImages({ image_url: input.image_url });

  for (const imgUrl of mergedImages) {
    if (!isSafeProductImageUrl(imgUrl)) {
      throw new Error('Product images must be uploaded JPG, PNG, WebP files or HTTPS links');
    }
  }

  const offerActive = Boolean(input.offer_active);
  let offerPrice: number | null = null;
  let offerLabel: string | null = null;
  let offerEndsAt: string | null = null;

  if (offerActive) {
    const parsedOfferPrice = Number(input.offer_price);
    if (
      input.offer_price === null ||
      input.offer_price === undefined ||
      !Number.isFinite(parsedOfferPrice) ||
      parsedOfferPrice < 0
    ) {
      throw new Error('Enter a valid offer price for the active deal');
    }
    if (price <= 0 || parsedOfferPrice >= price) {
      throw new Error('Offer price must be lower than the normal M.R.P. price');
    }
    offerPrice = parsedOfferPrice;
    const rawLabel = String(input.offer_label ?? '').trim();
    offerLabel = (rawLabel || DEFAULT_OFFER_LABEL).slice(0, 40);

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
    image_url: mergedImages[0] ?? null,
    image_urls: mergedImages,
    offer_active: offerActive,
    offer_price: offerPrice,
    offer_label: offerLabel,
    offer_ends_at: offerEndsAt,
  };
}

export function validateImageFile(file: { type: string; size: number }): void {
  const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
  if (!allowedTypes.includes(file.type)) {
    throw new Error('Only valid JPG, PNG or WebP images are accepted');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Image must be 5 MB or smaller');
  }
}

export function filterProducts(
  products: StationeryProduct[],
  criteria: ProductFilterCriteria
): StationeryProduct[] {
  const q = criteria.query.trim().toLowerCase();
  return products
    .filter((p) => {
      const matchesQuery =
        !q ||
        [p.name, p.category, p.description]
          .join(' ')
          .toLowerCase()
          .includes(q);
      const matchesCategory = !criteria.category || p.category === criteria.category;
      const matchesAvailability =
        !criteria.availability || p.availability === criteria.availability;
      return matchesQuery && matchesCategory && matchesAvailability;
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
}

export function getUniqueCategories(products: StationeryProduct[]): string[] {
  return [...new Set(products.map((p) => p.category).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, 'en', { sensitivity: 'base' })
  );
}

export function normalizeCategoryName(raw: string): string {
  return String(raw ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function getAllStoreCategories(
  state: Pick<StationeryStoreState, 'products' | 'categories' | 'deletedCategories'>
): string[] {
  const deletedKeys = new Set(
    (state.deletedCategories ?? [])
      .map((c) => normalizeCategoryName(c).toLowerCase())
      .filter(Boolean)
  );
  const seen = new Map<string, string>();
  const register = (value: string | undefined | null, respectDeleted = false) => {
    const clean = normalizeCategoryName(value ?? '');
    if (!clean) return;
    const key = clean.toLowerCase();
    if (respectDeleted && deletedKeys.has(key)) return;
    if (!seen.has(key)) {
      seen.set(key, clean);
    }
  };
  for (const cat of STATIONERY_CATEGORIES) register(cat, true);
  for (const cat of state.categories ?? []) register(cat);
  for (const product of state.products) register(product.category);
  return [...seen.values()].sort((a, b) =>
    a.localeCompare(b, 'en', { sensitivity: 'base' })
  );
}

export function addCategoryToState(
  state: StationeryStoreState,
  rawName: string
): { state: StationeryStoreState; category: string } {
  const clean = normalizeCategoryName(rawName);
  if (!clean) {
    throw new Error('Section / category name is required');
  }
  if (clean.length > 60) {
    throw new Error('Section / category name must be 60 characters or fewer');
  }
  const existing = getAllStoreCategories(state);
  if (existing.some((c) => c.toLowerCase() === clean.toLowerCase())) {
    throw new Error(`"${clean}" already exists`);
  }
  const key = clean.toLowerCase();
  const nextCategories = [...new Set([...(state.categories ?? []), clean])];
  const nextDeleted = (state.deletedCategories ?? []).filter(
    (c) => normalizeCategoryName(c).toLowerCase() !== key
  );
  return {
    category: clean,
    state: {
      ...state,
      categories: nextCategories,
      deletedCategories: nextDeleted.length > 0 ? nextDeleted : undefined,
    },
  };
}

export function renameCategoryInState(
  state: StationeryStoreState,
  oldName: string,
  rawNewName: string
): { state: StationeryStoreState; category: string } {
  const oldClean = normalizeCategoryName(oldName);
  const newClean = normalizeCategoryName(rawNewName);
  if (!oldClean) {
    throw new Error('Select a section / category to rename');
  }
  if (!newClean) {
    throw new Error('New section / category name is required');
  }
  if (newClean.length > 60) {
    throw new Error('Section / category name must be 60 characters or fewer');
  }
  const oldKey = oldClean.toLowerCase();
  const newKey = newClean.toLowerCase();
  const existing = getAllStoreCategories(state);
  if (oldKey !== newKey && existing.some((c) => c.toLowerCase() === newKey)) {
    throw new Error(`"${newClean}" already exists`);
  }
  const now = new Date().toISOString();
  const nextProducts = state.products.map((p) =>
    p.category.trim().toLowerCase() === oldKey
      ? { ...p, category: newClean, updated_at: now }
      : p
  );
  const nextDrafts = state.drafts.map((d) =>
    d.status === 'pending' &&
    typeof d.payload.category === 'string' &&
    d.payload.category.trim().toLowerCase() === oldKey
      ? { ...d, payload: { ...d.payload, category: newClean } }
      : d
  );
  const baseCategories = (state.categories ?? []).filter(
    (c) => normalizeCategoryName(c).toLowerCase() !== oldKey
  );
  const nextCategories = [...new Set([...baseCategories, newClean])];
  const isOldDefault = (STATIONERY_CATEGORIES as readonly string[]).some(
    (c) => c.toLowerCase() === oldKey
  );
  const nextDeletedSet = new Set(
    (state.deletedCategories ?? [])
      .map((c) => normalizeCategoryName(c).toLowerCase())
      .filter((c) => c && c !== newKey)
  );
  if (isOldDefault && oldKey !== newKey) {
    nextDeletedSet.add(oldKey);
  }
  const nextDeleted = [...nextDeletedSet];

  return {
    category: newClean,
    state: {
      ...state,
      products: nextProducts,
      drafts: nextDrafts,
      categories: nextCategories,
      deletedCategories: nextDeleted.length > 0 ? nextDeleted : undefined,
    },
  };
}

export function removeCategoryFromState(
  state: StationeryStoreState,
  rawName: string
): StationeryStoreState {
  const clean = normalizeCategoryName(rawName);
  const key = clean.toLowerCase();
  if (!key) {
    throw new Error('Select a section / category to delete');
  }
  const productCount = state.products.filter(
    (p) => p.category.trim().toLowerCase() === key
  ).length;
  if (productCount > 0) {
    throw new Error(
      `Cannot delete "${clean}" because ${productCount} published product${productCount === 1 ? ' uses' : 's use'} it. Move or rename those products first.`
    );
  }
  const draftCount = state.drafts.filter(
    (d) =>
      d.status === 'pending' &&
      typeof d.payload.category === 'string' &&
      d.payload.category.trim().toLowerCase() === key
  ).length;
  if (draftCount > 0) {
    throw new Error(
      `Cannot delete "${clean}" because ${draftCount} pending draft${draftCount === 1 ? ' uses' : 's use'} it. Update or discard those drafts first.`
    );
  }
  const isDefault = (STATIONERY_CATEGORIES as readonly string[]).some(
    (c) => c.toLowerCase() === key
  );
  const nextDeletedSet = new Set(
    (state.deletedCategories ?? [])
      .map((c) => normalizeCategoryName(c).toLowerCase())
      .filter(Boolean)
  );
  if (isDefault) {
    nextDeletedSet.add(key);
  }
  const nextDeleted = [...nextDeletedSet];
  return {
    ...state,
    categories: (state.categories ?? []).filter(
      (c) => normalizeCategoryName(c).toLowerCase() !== key
    ),
    deletedCategories: nextDeleted.length > 0 ? nextDeleted : undefined,
  };
}

export function groupProductsByCategory(
  products: StationeryProduct[],
  nowMs: number = Date.now()
): Array<{ category: string; products: StationeryProduct[]; liveOfferCount: number }> {
  const map = new Map<string, StationeryProduct[]>();
  for (const product of products) {
    const key = normalizeCategoryName(product.category) || 'General';
    const list = map.get(key) ?? [];
    list.push(product);
    map.set(key, list);
  }
  return [...map.entries()]
    .sort(([a], [b]) => a.localeCompare(b, 'en', { sensitivity: 'base' }))
    .map(([category, items]) => {
      const sorted = [...items].sort((a, b) => {
        const aOffer = isOfferLive(a, nowMs) ? 1 : 0;
        const bOffer = isOfferLive(b, nowMs) ? 1 : 0;
        if (aOffer !== bOffer) return bOffer - aOffer;
        return a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
      });
      return {
        category,
        products: sorted,
        liveOfferCount: sorted.filter((p) => isOfferLive(p, nowMs)).length,
      };
    });
}

export function getInventoryStats(state: StationeryStoreState): InventoryStats {
  return {
    publishedCount: state.products.length,
    pendingDraftCount: state.drafts.filter((d) => d.status === 'pending').length,
    outOfStockCount: state.products.filter((p) => p.availability === 'Out of Stock').length,
  };
}

export function hasPendingDraftForProduct(
  drafts: ProductDraft[],
  productId: string
): boolean {
  return drafts.some((d) => d.status === 'pending' && d.product_id === productId);
}

function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createDraftInState(
  state: StationeryStoreState,
  input: {
    operation: DraftOperation;
    product_id?: string | null;
    product?: Partial<ProductPayload>;
  }
): { state: StationeryStoreState; draft: ProductDraft } {
  const { operation } = input;
  const now = new Date().toISOString();

  if (operation === 'delete') {
    const productId = input.product_id;
    if (!productId) {
      throw new Error('Product ID required');
    }
    const existing = state.products.find((p) => p.id === productId);
    if (!existing) {
      throw new Error('Product not found');
    }
    const draft: ProductDraft = {
      id: generateId('draft'),
      product_id: productId,
      operation: 'delete',
      payload: {},
      product_name: existing.name,
      created_at: now,
      status: 'pending',
    };
    return {
      draft,
      state: {
        ...state,
        drafts: [draft, ...state.drafts],
      },
    };
  }

  const validated = validateProductPayload(input.product ?? {});
  let productId = input.product_id || '';

  if (operation === 'update') {
    const existing = state.products.find((p) => p.id === productId);
    if (!existing) {
      throw new Error('Product not found');
    }
    // Only fall back to existing images when the caller didn't explicitly pass image_urls
    if (
      !Array.isArray(input.product?.image_urls) &&
      (!validated.image_urls || validated.image_urls.length === 0)
    ) {
      const fallback = normalizeProductImages(existing);
      validated.image_urls = fallback;
      validated.image_url = fallback[0] ?? null;
    }
  } else {
    productId = generateId('prod');
  }

  const draft: ProductDraft = {
    id: generateId('draft'),
    product_id: productId,
    operation,
    payload: validated,
    product_name: validated.name,
    created_at: now,
    status: 'pending',
  };

  return {
    draft,
    state: {
      ...state,
      drafts: [draft, ...state.drafts],
    },
  };
}

export function publishDraftInState(
  state: StationeryStoreState,
  draftId: string
): { state: StationeryStoreState; product: StationeryProduct | null } {
  const draft = state.drafts.find((d) => d.id === draftId && d.status === 'pending');
  if (!draft) {
    throw new Error('Pending draft not found');
  }

  const now = new Date().toISOString();
  const before = state.products.find((p) => p.id === draft.product_id) ?? null;
  let after: StationeryProduct | null = null;
  let nextProducts = [...state.products];

  if (draft.operation === 'create') {
    const validated = validateProductPayload(draft.payload);
    after = {
      id: draft.product_id,
      ...validated,
      published_at: now,
      updated_at: now,
    };
    nextProducts.push(after);
  } else if (draft.operation === 'update') {
    if (!before) {
      throw new Error('Product not found');
    }
    const validated = validateProductPayload(draft.payload);
    const nextImages = Array.isArray(draft.payload.image_urls)
      ? validated.image_urls ?? []
      : normalizeProductImages(validated.image_url ? validated : before);
    after = {
      ...before,
      ...validated,
      image_url: nextImages[0] ?? null,
      image_urls: nextImages,
      updated_at: now,
    };
    nextProducts = nextProducts.map((p) => (p.id === draft.product_id ? after! : p));
  } else {
    nextProducts = nextProducts.filter((p) => p.id !== draft.product_id);
  }

  const historyEntry: ProductHistoryEntry = {
    id: generateId('hist'),
    product_id: draft.product_id,
    draft_id: draft.id,
    operation: draft.operation,
    before,
    after,
    published_at: now,
  };

  const nextDrafts = state.drafts.map((d) =>
    d.id === draftId ? { ...d, status: 'published' as const } : d
  );

  const publishedCategory = after?.category ? normalizeCategoryName(after.category) : '';
  const publishedKey = publishedCategory.toLowerCase();
  const prevCategories = state.categories ?? [];
  const nextCategories =
    publishedCategory &&
    !prevCategories.some((c) => c.toLowerCase() === publishedKey)
      ? [...prevCategories, publishedCategory]
      : prevCategories;
  const nextDeleted = (state.deletedCategories ?? []).filter(
    (c) => normalizeCategoryName(c).toLowerCase() !== publishedKey
  );

  return {
    product: after,
    state: {
      products: nextProducts,
      drafts: nextDrafts,
      history: [historyEntry, ...state.history],
      ...(nextCategories.length > 0 ? { categories: nextCategories } : {}),
      ...(nextDeleted.length > 0 ? { deletedCategories: nextDeleted } : {}),
    },
  };
}

export function updateDraftInState(
  state: StationeryStoreState,
  draftId: string,
  input: { product: Partial<ProductPayload> }
): { state: StationeryStoreState; draft: ProductDraft } {
  const existing = state.drafts.find(
    (d) => d.id === draftId && d.status === 'pending' && d.operation !== 'delete'
  );
  if (!existing) {
    throw new Error('Pending draft not found');
  }
  const validated = validateProductPayload(input.product ?? {});
  const now = new Date().toISOString();
  const updated: ProductDraft = {
    ...existing,
    payload: validated,
    product_name: validated.name,
    created_at: now,
  };
  return {
    draft: updated,
    state: {
      ...state,
      drafts: state.drafts.map((d) => (d.id === draftId ? updated : d)),
    },
  };
}

export function cancelDraftInState(
  state: StationeryStoreState,
  draftId: string
): StationeryStoreState {
  const exists = state.drafts.some((d) => d.id === draftId && d.status === 'pending');
  if (!exists) {
    throw new Error('Pending draft not found');
  }
  return {
    ...state,
    drafts: state.drafts.map((d) =>
      d.id === draftId ? { ...d, status: 'cancelled' as const } : d
    ),
  };
}

export function getDefaultAdminProfile(): AdminProfile {
  return {
    username: FIXED_ADMIN_USERNAME,
    display_name: 'Store Admin',
    role_title: 'Administrator',
    email: DEFAULT_ADMIN_EMAIL,
    phone: '',
    bio: '',
    avatar_url: null,
    updated_at: null,
  };
}

export function getAdminInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'SM';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function validateAdminProfileInput(
  input: Partial<AdminProfile>
): Omit<AdminProfile, 'username' | 'updated_at'> {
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
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 160) {
    throw new Error('Enter a valid email address');
  }
  if (phone && (phone.length > 24 || !/^[0-9+\-\s()]+$/.test(phone))) {
    throw new Error('Enter a valid contact phone number');
  }
  if (bio.length > 240) {
    throw new Error('Bio / notes must be 240 characters or fewer');
  }
  if (avatarUrl && !isSafeProductImageUrl(avatarUrl)) {
    throw new Error('Profile photo must be an uploaded JPG, PNG, WebP image or HTTPS link');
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

export function loadLocalAdminProfile(): AdminProfile {
  const fallback = getDefaultAdminProfile();
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(ADMIN_PROFILE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<AdminProfile>;
    return {
      username: FIXED_ADMIN_USERNAME,
      display_name:
        typeof parsed.display_name === 'string' && parsed.display_name.trim()
          ? parsed.display_name.trim()
          : fallback.display_name,
      role_title:
        typeof parsed.role_title === 'string' && parsed.role_title.trim()
          ? parsed.role_title.trim()
          : fallback.role_title,
      email:
        typeof parsed.email === 'string' && parsed.email.trim()
          ? parsed.email.trim()
          : fallback.email,
      phone: typeof parsed.phone === 'string' ? parsed.phone.trim() : '',
      bio: typeof parsed.bio === 'string' ? parsed.bio.trim() : '',
      avatar_url:
        typeof parsed.avatar_url === 'string' && isSafeProductImageUrl(parsed.avatar_url)
          ? parsed.avatar_url
          : null,
      updated_at: typeof parsed.updated_at === 'string' ? parsed.updated_at : null,
    };
  } catch {
    return fallback;
  }
}

export function saveLocalAdminProfile(input: Partial<AdminProfile>): AdminProfile {
  const validated = validateAdminProfileInput(input);
  const next: AdminProfile = {
    username: FIXED_ADMIN_USERNAME,
    ...validated,
    updated_at: new Date().toISOString(),
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(ADMIN_PROFILE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}

export function maskEmail(email: string): string {
  const clean = email.trim();
  const at = clean.indexOf('@');
  if (at <= 0) return 'store email';
  const local = clean.slice(0, at);
  const domain = clean.slice(at + 1);
  return `${local.slice(0, Math.min(2, local.length))}***@${domain}`;
}

function getLocalAdminPassword(): string {
  if (typeof window === 'undefined') return DEMO_ADMIN_CREDENTIALS.password;
  try {
    return window.localStorage.getItem(LOCAL_ADMIN_PASSWORD_KEY) || DEMO_ADMIN_CREDENTIALS.password;
  } catch {
    return DEMO_ADMIN_CREDENTIALS.password;
  }
}

export function verifyAdminCredentials(username: string, password: string): boolean {
  const cleanUser = username.trim();
  if (!cleanUser || !password) {
    return false;
  }
  return cleanUser === FIXED_ADMIN_USERNAME && password === getLocalAdminPassword();
}

interface LocalOtpRecord {
  otp: string;
  expiresAt: number;
  attempts: number;
  used: boolean;
}

export function requestLocalPasswordOtp(): {
  otp: string;
  maskedEmail: string;
  expiresInMinutes: number;
} {
  let otp = '000000';
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    otp = String(arr[0] % 1000000).padStart(6, '0');
  } else {
    otp = String(Math.floor(Math.random() * 1000000)).padStart(6, '0');
  }
  const record: LocalOtpRecord = {
    otp,
    expiresAt: Date.now() + 10 * 60 * 1000,
    attempts: 0,
    used: false,
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(LOCAL_ADMIN_OTP_KEY, JSON.stringify(record));
    } catch {
      // Ignore storage errors
    }
  }
  return {
    otp,
    maskedEmail: maskEmail(DEFAULT_ADMIN_EMAIL),
    expiresInMinutes: 10,
  };
}

export function changeLocalPasswordWithOtp(
  username: string,
  otpInput: string,
  newPassword: string
): void {
  if (username.trim() !== FIXED_ADMIN_USERNAME) {
    throw new Error(`Only the single admin username "${FIXED_ADMIN_USERNAME}" is allowed`);
  }
  const cleanOtp = otpInput.trim();
  if (!/^\d{6}$/.test(cleanOtp)) {
    throw new Error('Enter the valid 6-digit OTP code');
  }
  if (newPassword.length < 8 || newPassword.length > 128) {
    throw new Error('New password must be at least 8 characters');
  }
  if (typeof window === 'undefined') {
    throw new Error('Password change requires browser storage in local preview');
  }
  const raw = window.localStorage.getItem(LOCAL_ADMIN_OTP_KEY);
  if (!raw) {
    throw new Error('Request an OTP code first');
  }
  const record = JSON.parse(raw) as LocalOtpRecord;
  if (record.used || Date.now() > record.expiresAt) {
    throw new Error('OTP has expired or was already used. Request a new OTP.');
  }
  if (record.attempts >= 5) {
    throw new Error('Too many invalid attempts. Request a new OTP.');
  }
  if (cleanOtp !== record.otp) {
    record.attempts += 1;
    if (record.attempts >= 5) record.used = true;
    window.localStorage.setItem(LOCAL_ADMIN_OTP_KEY, JSON.stringify(record));
    throw new Error(
      record.attempts >= 5
        ? 'Too many invalid attempts. Request a new OTP.'
        : `Invalid OTP code. ${5 - record.attempts} attempt(s) left.`
    );
  }
  record.used = true;
  window.localStorage.setItem(LOCAL_ADMIN_OTP_KEY, JSON.stringify(record));
  window.localStorage.setItem(LOCAL_ADMIN_PASSWORD_KEY, newPassword);
}

export function getInitialStoreState(): StationeryStoreState {
  return {
    products: INITIAL_STATIONERY_PRODUCTS,
    drafts: [],
    history: [],
  };
}

export function loadStoreState(): StationeryStoreState {
  if (typeof window === 'undefined') {
    return getInitialStoreState();
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return getInitialStoreState();
    const parsed = JSON.parse(raw) as Partial<StationeryStoreState>;
    if (!Array.isArray(parsed.products)) return getInitialStoreState();
    return {
      products: parsed.products,
      drafts: Array.isArray(parsed.drafts) ? parsed.drafts : [],
      history: Array.isArray(parsed.history) ? parsed.history : [],
      categories: Array.isArray(parsed.categories)
        ? parsed.categories
            .filter((c): c is string => typeof c === 'string')
            .map(normalizeCategoryName)
            .filter(Boolean)
        : [],
      deletedCategories: Array.isArray(parsed.deletedCategories)
        ? [
            ...new Set(
              parsed.deletedCategories
                .filter((c): c is string => typeof c === 'string')
                .map((c) => normalizeCategoryName(c).toLowerCase())
                .filter(Boolean)
            ),
          ]
        : [],
    };
  } catch {
    return getInitialStoreState();
  }
}

export function saveStoreState(state: StationeryStoreState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota errors in restricted storage environments
  }
}

export function loadAdminSession(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage.getItem(ADMIN_SESSION_KEY);
  } catch {
    return null;
  }
}

export function saveAdminSession(username: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (username) {
      window.sessionStorage.setItem(ADMIN_SESSION_KEY, username);
    } else {
      window.sessionStorage.removeItem(ADMIN_SESSION_KEY);
    }
  } catch {
    // Ignore session storage restrictions
  }
}
