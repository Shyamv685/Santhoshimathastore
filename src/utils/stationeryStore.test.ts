import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addCategoryToState,
  cancelDraftInState,
  changeLocalPasswordWithOtp,
  createDraftInState,
  filterProducts,
  formatDealAmount,
  formatINR,
  getAdminInitials,
  getAllStoreCategories,
  getInitialStoreState,
  getInventoryStats,
  getOfferDiscountPercent,
  getOfferTimeRemaining,
  getUniqueCategories,
  groupProductsByCategory,
  hasOfferExpired,
  hasPendingDraftForProduct,
  isOfferLive,
  loadLocalAdminProfile,
  maskEmail,
  normalizeProductImages,
  publishDraftInState,
  removeCategoryFromState,
  renameCategoryInState,
  requestLocalPasswordOtp,
  saveLocalAdminProfile,
  updateDraftInState,
  validateAdminProfileInput,
  validateImageFile,
  validateProductPayload,
  verifyAdminCredentials,
  DEMO_ADMIN_CREDENTIALS,
  FIXED_ADMIN_USERNAME,
  MAX_PRODUCT_IMAGES,
} from './stationeryStore';

test('formatINR formats rupees cleanly', () => {
  assert.equal(formatINR(60), '₹60.00');
  assert.equal(formatINR(1250.5), '₹1,250.50');
});

test('validateProductPayload enforces stock=0 cannot be Available', () => {
  assert.throws(
    () =>
      validateProductPayload({
        name: 'Test Pen',
        category: 'Writing',
        description: 'Smooth pen',
        price: 10,
        unit: 'piece',
        stock_quantity: 0,
        availability: 'Available',
        image_url: null,
      }),
    /zero stock cannot be marked Available/
  );

  const valid = validateProductPayload({
    name: '  Test Pen  ',
    category: ' Writing ',
    description: ' Smooth pen ',
    price: 10,
    unit: 'piece',
    stock_quantity: 0,
    availability: 'Out of Stock',
    image_url: null,
  });
  assert.equal(valid.name, 'Test Pen');
  assert.equal(valid.category, 'Writing');
  assert.equal(valid.availability, 'Out of Stock');
});

test('validateImageFile rejects unsupported types and oversized files', () => {
  assert.doesNotThrow(() => validateImageFile({ type: 'image/webp', size: 1024 * 500 }));
  assert.throws(
    () => validateImageFile({ type: 'image/gif', size: 1024 }),
    /Only valid JPG, PNG or WebP/
  );
  assert.throws(
    () => validateImageFile({ type: 'image/png', size: 6 * 1024 * 1024 }),
    /5 MB or smaller/
  );
});

test('filterProducts filters by search query, category, and availability', () => {
  const initial = getInitialStoreState();
  const penResults = filterProducts(initial.products, {
    query: 'pen',
    category: '',
    availability: '',
  });
  assert.ok(penResults.length >= 2);
  assert.ok(penResults.every((p) => [p.name, p.category, p.description].join(' ').toLowerCase().includes('pen')));

  const outOfStock = filterProducts(initial.products, {
    query: '',
    category: '',
    availability: 'Out of Stock',
  });
  assert.equal(outOfStock.length, 1);
  assert.equal(outOfStock[0].availability, 'Out of Stock');

  const categories = getUniqueCategories(initial.products);
  assert.ok(categories.includes('Writing'));
  assert.ok(categories.includes('Notebooks'));
});

test('draft create -> publish updates products, history, and stats', () => {
  const initial = getInitialStoreState();
  const initialCount = initial.products.length;

  const { state: withDraft, draft } = createDraftInState(initial, {
    operation: 'create',
    product: {
      name: 'Spiral Drawing Book',
      category: 'Art & Craft',
      description: 'Thick cartridge sheets',
      price: 95,
      unit: 'piece',
      stock_quantity: 20,
      availability: 'Available',
      image_url: null,
    },
  });

  // Published products must remain unchanged while draft is pending
  assert.equal(withDraft.products.length, initialCount);
  assert.equal(getInventoryStats(withDraft).pendingDraftCount, 1);
  assert.equal(hasPendingDraftForProduct(withDraft.drafts, draft.product_id), true);

  const { state: published, product } = publishDraftInState(withDraft, draft.id);
  assert.equal(published.products.length, initialCount + 1);
  assert.equal(product?.name, 'Spiral Drawing Book');
  assert.equal(getInventoryStats(published).pendingDraftCount, 0);
  assert.equal(published.history.length, 1);
  assert.equal(published.history[0].operation, 'create');
});

test('draft cancel leaves published catalogue untouched', () => {
  const initial = getInitialStoreState();
  const target = initial.products[0];

  const { state: withDraft, draft } = createDraftInState(initial, {
    operation: 'update',
    product_id: target.id,
    product: {
      ...target,
      price: 999,
    },
  });

  const cancelled = cancelDraftInState(withDraft, draft.id);
  const unchanged = cancelled.products.find((p) => p.id === target.id);
  assert.equal(unchanged?.price, target.price);
  assert.equal(getInventoryStats(cancelled).pendingDraftCount, 0);
});

test('delete draft publishes removal of existing product', () => {
  const initial = getInitialStoreState();
  const target = initial.products[0];

  const { state: withDraft, draft } = createDraftInState(initial, {
    operation: 'delete',
    product_id: target.id,
  });

  assert.equal(withDraft.products.some((p) => p.id === target.id), true);
  const { state: afterPublish } = publishDraftInState(withDraft, draft.id);
  assert.equal(afterPublish.products.some((p) => p.id === target.id), false);
});

test('verifyAdminCredentials enforces single Smstoreadmin username', () => {
  assert.equal(FIXED_ADMIN_USERNAME, 'Smstoreadmin');
  assert.equal(DEMO_ADMIN_CREDENTIALS.username, 'Smstoreadmin');
  assert.equal(
    verifyAdminCredentials('Smstoreadmin', DEMO_ADMIN_CREDENTIALS.password),
    true
  );
  assert.equal(
    verifyAdminCredentials('otheradmin', DEMO_ADMIN_CREDENTIALS.password),
    false
  );
  assert.equal(verifyAdminCredentials('Smstoreadmin', 'wrong'), false);
  assert.equal(verifyAdminCredentials('', ''), false);
});

test('maskEmail and local OTP password change flow work securely', () => {
  assert.equal(maskEmail('santhoshimathastore@gmail.com'), 'sa***@gmail.com');

  const store = new Map<string, string>();
  const prevWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    },
  };

  try {
    const req1 = requestLocalPasswordOtp();
    assert.match(req1.otp, /^\d{6}$/);

    // Wrong username blocked
    assert.throws(
      () => changeLocalPasswordWithOtp('otheruser', req1.otp, 'NewPassword99'),
      /Smstoreadmin/
    );

    // Wrong OTP decrements remaining attempts
    const badOtp = req1.otp === '000000' ? '111111' : '000000';
    assert.throws(
      () => changeLocalPasswordWithOtp('Smstoreadmin', badOtp, 'NewPassword99'),
      /4 attempt/
    );

    // Valid OTP changes password
    assert.doesNotThrow(() =>
      changeLocalPasswordWithOtp('Smstoreadmin', req1.otp, 'NewPassword99')
    );

    // Old password rejected, new password accepted
    assert.equal(verifyAdminCredentials('Smstoreadmin', DEMO_ADMIN_CREDENTIALS.password), false);
    assert.equal(verifyAdminCredentials('Smstoreadmin', 'NewPassword99'), true);

    // Reuse of consumed OTP rejected
    assert.throws(
      () => changeLocalPasswordWithOtp('Smstoreadmin', req1.otp, 'AnotherPass99'),
      /expired or was already used/
    );

    // 5 consecutive invalid attempts lock the OTP
    const req2 = requestLocalPasswordOtp();
    const badOtp2 = req2.otp === '000000' ? '111111' : '000000';
    for (let i = 0; i < 4; i += 1) {
      assert.throws(
        () => changeLocalPasswordWithOtp('Smstoreadmin', badOtp2, 'LockedPass99'),
        /attempt/
      );
    }
    assert.throws(
      () => changeLocalPasswordWithOtp('Smstoreadmin', badOtp2, 'LockedPass99'),
      /Too many invalid attempts/
    );
    assert.throws(
      () => changeLocalPasswordWithOtp('Smstoreadmin', req2.otp, 'LockedPass99'),
      /expired or was already used/
    );
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  }
});

test('multi-image normalization, capping, and draft update/clear flow work cleanly', () => {
  const legacy = normalizeProductImages({ image_url: 'https://example.com/a.jpg' });
  assert.deepEqual(legacy, ['https://example.com/a.jpg']);

  const many = Array.from({ length: 12 }, (_, i) => `https://example.com/${i}.jpg`);
  const capped = normalizeProductImages({ image_urls: [...many, 'https://example.com/0.jpg'] });
  assert.equal(capped.length, MAX_PRODUCT_IMAGES);
  assert.equal(capped[0], 'https://example.com/0.jpg');

  assert.throws(
    () =>
      validateProductPayload({
        name: 'Bad Img Item',
        category: 'Writing',
        price: 20,
        unit: 'piece',
        stock_quantity: 5,
        availability: 'Available',
        image_urls: ['javascript:alert(1)'],
      }),
    /HTTPS links/
  );

  const initial = getInitialStoreState();
  const { state: s1, draft: d1 } = createDraftInState(initial, {
    operation: 'create',
    product: {
      name: 'Multi-Photo Pen Set',
      category: 'Writing',
      price: 150,
      unit: 'set',
      stock_quantity: 10,
      availability: 'Available',
      image_urls: ['https://example.com/1.jpg', 'https://example.com/2.jpg'],
    },
  });
  const { state: s2, product: created } = publishDraftInState(s1, d1.id);
  assert.equal(created?.image_url, 'https://example.com/1.jpg');
  assert.deepEqual(created?.image_urls, [
    'https://example.com/1.jpg',
    'https://example.com/2.jpg',
  ]);

  // Explicit empty array clears images on publish
  const { state: s3, draft: d2 } = createDraftInState(s2, {
    operation: 'update',
    product_id: created!.id,
    product: {
      ...created!,
      image_url: null,
      image_urls: [],
    },
  });
  const { product: cleared } = publishDraftInState(s3, d2.id);
  assert.equal(cleared?.image_url, null);
  assert.deepEqual(cleared?.image_urls, []);
});

test('limited-time festival offers validate, compute discount, format countdown, and auto-expire', () => {
  assert.equal(formatDealAmount(2499), '2,499');
  assert.equal(formatDealAmount(499.5), '499.50');
  assert.equal(getOfferDiscountPercent(2499, 499), 80);

  // Offer price must be lower than M.R.P.
  assert.throws(
    () =>
      validateProductPayload({
        name: 'Festival Notebook',
        category: 'Notebooks',
        price: 100,
        unit: 'piece',
        stock_quantity: 5,
        availability: 'Available',
        offer_active: true,
        offer_price: 120,
      }),
    /lower than the normal M\.R\.P/
  );

  const now = Date.parse('2026-12-19T10:00:00.000Z');
  const twoHoursLater = new Date(now + 2 * 3600 * 1000 + 5 * 60 * 1000 + 9 * 1000).toISOString();
  const validOffer = validateProductPayload({
    name: 'Festival Notebook',
    category: 'Notebooks',
    price: 200,
    unit: 'piece',
    stock_quantity: 10,
    availability: 'Available',
    offer_active: true,
    offer_price: 100,
    offer_label: '',
    offer_ends_at: twoHoursLater,
  });
  assert.equal(validOffer.offer_label, 'Limited time deal');
  assert.equal(isOfferLive(validOffer, now), true);
  assert.equal(hasOfferExpired(validOffer, now), false);

  const remaining = getOfferTimeRemaining(validOffer.offer_ends_at, now);
  assert.equal(remaining?.expired, false);
  assert.equal(remaining?.text, '02h 05m 09s');

  // After timer finishes, offer automatically ends and reverts to normal price
  const afterEnd = Date.parse(twoHoursLater) + 1000;
  assert.equal(isOfferLive(validOffer, afterEnd), false);
  assert.equal(hasOfferExpired(validOffer, afterEnd), true);
  assert.equal(getOfferTimeRemaining(validOffer.offer_ends_at, afterEnd)?.expired, true);

  // Manual offer with no end time stays live until turned off
  const manualOffer = validateProductPayload({
    name: 'Manual Deal Pen',
    category: 'Writing',
    price: 50,
    unit: 'piece',
    stock_quantity: 10,
    availability: 'Available',
    offer_active: true,
    offer_price: 35,
    offer_label: 'Festival offer',
    offer_ends_at: null,
  });
  assert.equal(isOfferLive(manualOffer, afterEnd), true);
  assert.equal(getOfferTimeRemaining(manualOffer.offer_ends_at, afterEnd), null);
});

test('updateDraftInState edits an existing pending draft without duplicating', () => {
  const initial = getInitialStoreState();
  const { state: s1, draft } = createDraftInState(initial, {
    operation: 'create',
    product: {
      name: 'Draft Gel Pen',
      category: 'Writing',
      price: 20,
      unit: 'piece',
      stock_quantity: 50,
      availability: 'Available',
    },
  });
  assert.equal(s1.drafts.length, 1);

  const { state: s2, draft: updated } = updateDraftInState(s1, draft.id, {
    product: {
      name: 'Draft Gel Pen Blue',
      category: 'Writing',
      price: 25,
      unit: 'pack',
      stock_quantity: 30,
      availability: 'Available',
    },
  });

  assert.equal(s2.drafts.length, 1);
  assert.equal(updated.id, draft.id);
  assert.equal(updated.product_name, 'Draft Gel Pen Blue');
  assert.equal(updated.payload.price, 25);
  assert.equal(s2.products.length, initial.products.length);
});

test('admin profile helpers compute initials, validate inputs, and persist locally', () => {
  assert.equal(getAdminInitials('Shyam Kumar'), 'SK');
  assert.equal(getAdminInitials('Admin'), 'AD');
  assert.equal(getAdminInitials(''), 'SM');

  assert.throws(
    () =>
      validateAdminProfileInput({
        display_name: '',
        email: 'owner@example.com',
      }),
    /Display name is required/
  );
  assert.throws(
    () =>
      validateAdminProfileInput({
        display_name: 'Owner',
        email: 'not-an-email',
      }),
    /valid email/
  );
  assert.throws(
    () =>
      validateAdminProfileInput({
        display_name: 'Owner',
        email: 'owner@example.com',
        phone: 'abc123',
      }),
    /phone number/
  );
  assert.throws(
    () =>
      validateAdminProfileInput({
        display_name: 'Owner',
        email: 'owner@example.com',
        avatar_url: 'javascript:alert(1)',
      }),
    /Profile photo/
  );

  const store = new Map<string, string>();
  const prevWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    },
  };

  try {
    const saved = saveLocalAdminProfile({
      display_name: 'Shyam Kumar',
      role_title: 'Store Owner',
      email: 'shyam@example.com',
      phone: '+91 98490 12345',
      bio: 'Santhoshi Matha Store owner',
      avatar_url: 'https://example.com/avatar.jpg',
    });
    assert.equal(saved.username, 'Smstoreadmin');
    assert.ok(saved.updated_at);

    const loaded = loadLocalAdminProfile();
    assert.equal(loaded.display_name, 'Shyam Kumar');
    assert.equal(loaded.role_title, 'Store Owner');
    assert.equal(loaded.email, 'shyam@example.com');
    assert.equal(loaded.phone, '+91 98490 12345');
    assert.equal(loaded.avatar_url, 'https://example.com/avatar.jpg');
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  }
});

test('dynamic store categories support add, rename, safe delete, auto-register on publish, and offer-first grouping', () => {
  const initial = getInitialStoreState();
  assert.ok(getAllStoreCategories(initial).includes('Writing'));
  assert.equal(getAllStoreCategories(initial).includes('Gifts'), false);

  // Add Gifts section
  const { state: withGifts, category: gifts } = addCategoryToState(initial, '  Gifts  ');
  assert.equal(gifts, 'Gifts');
  assert.ok(getAllStoreCategories(withGifts).includes('Gifts'));
  assert.throws(() => addCategoryToState(withGifts, 'gifts'), /already exists/i);

  // Publish a product inside a brand-new section ("Photo Frames")
  const { state: drafted, draft } = createDraftInState(withGifts, {
    operation: 'create',
    product: {
      name: 'Wooden Gift Photo Frame',
      category: 'Photo Frames',
      price: 350,
      unit: 'piece',
      stock_quantity: 12,
      availability: 'Available',
      offer_active: true,
      offer_price: 249,
      offer_label: 'Festival offer',
    },
  });
  const { state: published } = publishDraftInState(drafted, draft.id);
  assert.ok(published.categories?.includes('Photo Frames'));
  assert.ok(getAllStoreCategories(published).includes('Photo Frames'));

  // Cannot delete in-use custom or default categories
  assert.throws(() => removeCategoryFromState(published, 'Photo Frames'), /Cannot delete/i);
  assert.throws(() => removeCategoryFromState(published, 'Notebooks'), /published product uses it/i);

  // Empty default category can be deleted and stays excluded until re-added
  const afterDeleteDefault = removeCategoryFromState(
    { products: [], drafts: [], history: [] },
    'Notebooks'
  );
  assert.equal(getAllStoreCategories(afterDeleteDefault).includes('Notebooks'), false);
  assert.ok(afterDeleteDefault.deletedCategories?.includes('notebooks'));
  const { state: readdedDefault } = addCategoryToState(afterDeleteDefault, 'Notebooks');
  assert.ok(getAllStoreCategories(readdedDefault).includes('Notebooks'));
  assert.equal(readdedDefault.deletedCategories?.includes('notebooks') ?? false, false);

  // Unused custom category can be removed cleanly
  const afterRemoveGifts = removeCategoryFromState(published, 'Gifts');
  assert.equal(afterRemoveGifts.categories?.includes('Gifts'), false);

  // Rename updates products and pending drafts
  const { state: renamed } = renameCategoryInState(afterRemoveGifts, 'Photo Frames', 'Gifts & Frames');
  assert.ok(getAllStoreCategories(renamed).includes('Gifts & Frames'));
  assert.equal(
    renamed.products.some((p) => p.category === 'Gifts & Frames' && p.name === 'Wooden Gift Photo Frame'),
    true
  );

  // Grouping puts live-offer items first inside each section
  const { state: drafted2, draft: draft2 } = createDraftInState(renamed, {
    operation: 'create',
    product: {
      name: 'Acrylic Gift Box',
      category: 'Gifts & Frames',
      price: 150,
      unit: 'piece',
      stock_quantity: 8,
      availability: 'Available',
    },
  });
  const { state: published2 } = publishDraftInState(drafted2, draft2.id);
  const groups = groupProductsByCategory(published2.products);
  const giftGroup = groups.find((g) => g.category === 'Gifts & Frames');
  assert.ok(giftGroup);
  assert.equal(giftGroup.liveOfferCount, 1);
  // Offer item "Wooden Gift Photo Frame" sorts ahead of "Acrylic Gift Box"
  assert.equal(giftGroup.products[0].name, 'Wooden Gift Photo Frame');
});

