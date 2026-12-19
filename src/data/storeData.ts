export const STORE_INFO = {
  name: 'Santhoshi Matha Store',
  shortName: 'SM STORE',
  tagline: 'All Services Under One Roof.',
  phone: '7326810362',
  phoneHref: 'tel:7326810362',
  whatsappNumber: '917326810362',
  whatsappBaseUrl: 'https://wa.me/917326810362',
  email: 'santhoshimathastore@gmail.com',
  address: 'Near Rankuda, Lalakamagam, Odisha-761004',
  addressFormatted: 'Near Rankuda, Lalakamagam, Odisha - 761004',
  locality: 'Lalakamagam',
  logoUrl: '/assets/aistudio/god_103f5398.png',
  faviconUrl: '/favicon-32x32.png',
  googleReviewUrl: 'https://g.page/r/CSO5oejGkzySEBM/review',
  mapsEmbedUrl:
    'https://www.google.com/maps?q=Santhoshi%20Matha%20Store%2C%20Near%20Rankuda%2C%20Lalakamagam%2C%20Odisha%20761004&output=embed',
  mapsDirectionsUrl:
    'https://www.google.com/maps/dir/?api=1&destination=Santhoshi%20Matha%20Store%2C%20Near%20Rankuda%2C%20Lalakamagam%2C%20Odisha%20761004',
} as const;

export interface PopularService {
  id: string;
  icon: string;
  title: string;
  subtitle: string;
}

export const POPULAR_SERVICES: PopularService[] = [
  {
    id: 'aadhaar',
    icon: '🪪',
    title: 'Aadhaar Services',
    subtitle: 'Address change · PVC · E-Aadhaar',
  },
  {
    id: 'pan',
    icon: '📄',
    title: 'PAN Services',
    subtitle: 'New · Corrections · E-PAN',
  },
  {
    id: 'passport',
    icon: '🛂',
    title: 'Passport Services',
    subtitle: 'New application · Renewal',
  },
  {
    id: 'voter',
    icon: '🗳️',
    title: 'Voter Services',
    subtitle: 'New Voter ID · E-Voter ID',
  },
];

export interface StripItem {
  icon: string;
  label: string;
}

export const FEATURE_STRIP: StripItem[] = [
  { icon: '🪪', label: 'Document Services' },
  { icon: '🖨️', label: 'Printing & Xerox' },
  { icon: '💳', label: 'Payments & Transfers' },
  { icon: '🎫', label: 'Travel Tickets' },
];

export interface ServiceItem {
  id: string;
  icon: string;
  title: string;
  items: string[];
  linkLabel: string;
  whatsappText: string;
  accentTone: 'blue' | 'red' | 'green';
}

export const SERVICES_LIST: ServiceItem[] = [
  {
    id: 'aadhaar',
    icon: '🪪',
    title: 'Aadhaar Services',
    items: ['Address change assistance', 'PVC Aadhaar card', 'E-Aadhaar'],
    linkLabel: 'Enquire about Aadhaar',
    whatsappText: 'I need Aadhaar service details',
    accentTone: 'blue',
  },
  {
    id: 'pan',
    icon: '📄',
    title: 'PAN Card Services',
    items: ['New PAN application', 'PAN corrections', 'PVC card and E-PAN'],
    linkLabel: 'Enquire about PAN',
    whatsappText: 'I need PAN service details',
    accentTone: 'red',
  },
  {
    id: 'passport',
    icon: '🛂',
    title: 'Passport Services',
    items: ['New application assistance', 'Passport renewal'],
    linkLabel: 'Enquire about passport',
    whatsappText: 'I need passport service details',
    accentTone: 'green',
  },
  {
    id: 'voter',
    icon: '🗳️',
    title: 'Voter ID Services',
    items: ['New Voter ID application', 'E-Voter ID assistance'],
    linkLabel: 'Enquire about voter services',
    whatsappText: 'I need voter service details',
    accentTone: 'blue',
  },
  {
    id: 'printing',
    icon: '🖨️',
    title: 'Printing & Xerox',
    items: [
      'Passport-size photo printing',
      'Photo frames',
      'Xerox, print and scan',
      'Black & white / colour',
    ],
    linkLabel: 'Enquire about printing',
    whatsappText: 'I need printing or xerox details',
    accentTone: 'red',
  },
  {
    id: 'stationery',
    icon: '📚',
    title: 'Stationery Items',
    items: ['Books', 'Pens', 'Other stationery items'],
    linkLabel: 'Ask about availability',
    whatsappText: 'I need stationery details',
    accentTone: 'green',
  },
  {
    id: 'money-transfer',
    icon: '💸',
    title: 'Money Transfer & UPI',
    items: ['Money transfer to banks', 'UPI-related services'],
    linkLabel: 'Enquire about transfers',
    whatsappText: 'I need money transfer service details',
    accentTone: 'blue',
  },
  {
    id: 'recharge',
    icon: '📱',
    title: 'Recharge & Bill Payments',
    items: [
      'Mobile recharge',
      'DTH recharge',
      'Electricity bill payment',
      'E-Challan payments',
    ],
    linkLabel: 'Enquire about payments',
    whatsappText: 'I need recharge or bill payment details',
    accentTone: 'red',
  },
  {
    id: 'travel',
    icon: '🚆',
    title: 'Travel & Licence Services',
    items: ['Train, bus and flight tickets', 'LLR and driving licence services'],
    linkLabel: 'Enquire about travel',
    whatsappText: 'I need travel or licence service details',
    accentTone: 'green',
  },
  {
    id: 'banking',
    icon: '🏦',
    title: 'Banking & Account Services',
    items: [
      'All Bank savings account opening assistance',
      'PM-Kisan related assistance',
    ],
    linkLabel: 'Enquire about banking',
    whatsappText: 'I need banking service details',
    accentTone: 'blue',
  },
  {
    id: 'insurance',
    icon: '🛡️',
    title: 'Insurance Services',
    items: ['LIC insurance', 'Bike insurance', 'Car insurance'],
    linkLabel: 'Enquire about insurance',
    whatsappText: 'I need insurance service details',
    accentTone: 'red',
  },
  {
    id: 'certificates',
    icon: '📜',
    title: 'Certificate & Registration Services',
    items: [
      'Marriage Registration & Certificate',
      'Birth Registration & Certificate',
      'Death Registration & Certificate',
      'Residence Registration',
    ],
    linkLabel: 'Enquire about certificates',
    whatsappText: 'I need Certificate and Registration service details',
    accentTone: 'green',
  },
];

export interface OnlineOrderPlatform {
  name: string;
  symbol: string;
  description: string;
}

export const ONLINE_PLATFORMS: OnlineOrderPlatform[] = [
  {
    name: 'Amazon',
    symbol: '🛍️',
    description: 'Online shopping order assistance',
  },
  {
    name: 'Flipkart',
    symbol: '🛒',
    description: 'Online shopping order assistance',
  },
  {
    name: 'Meesho',
    symbol: '🛍️',
    description: 'Online shopping order assistance',
  },
];

export const CONVENIENCE_FEATURES: string[] = [
  'Document application assistance',
  'Printing, scanning & Xerox',
  'Recharge and utility payments',
  'Travel ticket assistance',
  'Online shopping assistance',
  'Stationery and photo services',
];

export const STATIONERY_CATEGORIES = [
  'Writing',
  'Notebooks',
  'Art & Craft',
  'Office Supplies',
  'School Supplies',
] as const;

export const PRODUCT_UNITS = [
  'piece',
  'pack',
  'dozen',
  'box',
  'set',
  'ream',
  'bottle',
] as const;

export const AVAILABILITY_OPTIONS = [
  'Available',
  'Out of Stock',
  'Temporarily Unavailable',
] as const;

export type AvailabilityStatus = (typeof AVAILABILITY_OPTIONS)[number];
export type ProductUnit = (typeof PRODUCT_UNITS)[number];

export interface StationeryProduct {
  id: string;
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
  published_at: string;
  updated_at: string;
}

export const INITIAL_STATIONERY_PRODUCTS: StationeryProduct[] = [
  {
    id: 'prod-classmate-notebook-172',
    name: 'Classmate Long Notebook (172 Pages)',
    category: 'Notebooks',
    description: 'Single-line ruled soft cover notebook with smooth bright white paper for school and college notes.',
    price: 60,
    unit: 'piece',
    stock_quantity: 48,
    availability: 'Available',
    image_url: null,
    published_at: '2026-10-12T09:00:00.000Z',
    updated_at: '2026-10-12T09:00:00.000Z',
  },
  {
    id: 'prod-reynolds-ball-pen-pack',
    name: 'Blue Ballpoint Pen Value Pack (10 Pens)',
    category: 'Writing',
    description: 'Smooth-flow 0.7mm tip ballpoint pens with comfortable grip for exams and daily writing.',
    price: 85,
    unit: 'pack',
    stock_quantity: 32,
    availability: 'Available',
    image_url: null,
    published_at: '2026-10-14T10:30:00.000Z',
    updated_at: '2026-10-14T10:30:00.000Z',
  },
  {
    id: 'prod-doms-color-pencils-24',
    name: '24 Shades Colour Pencil Set',
    category: 'Art & Craft',
    description: 'Soft-lead rich pigment colour pencils with sharpener included for school art projects.',
    price: 120,
    unit: 'set',
    stock_quantity: 18,
    availability: 'Available',
    image_url: null,
    published_at: '2026-10-15T11:15:00.000Z',
    updated_at: '2026-10-15T11:15:00.000Z',
  },
  {
    id: 'prod-jk-copier-a4-ream',
    name: 'JK Copier A4 Paper (75 GSM, 500 Sheets)',
    category: 'Office Supplies',
    description: 'Crisp high-whiteness A4 sheets suitable for Xerox, inkjet, and laser office printing.',
    price: 310,
    unit: 'ream',
    stock_quantity: 14,
    availability: 'Available',
    image_url: null,
    published_at: '2026-10-18T08:45:00.000Z',
    updated_at: '2026-10-18T08:45:00.000Z',
  },
  {
    id: 'prod-camlin-geometry-box',
    name: 'Precision Mathematical Geometry Box',
    category: 'School Supplies',
    description: 'Complete student compass set with divider, protractor, set squares, ruler, and pencil.',
    price: 135,
    unit: 'box',
    stock_quantity: 22,
    availability: 'Available',
    image_url: null,
    published_at: '2026-10-20T09:20:00.000Z',
    updated_at: '2026-10-20T09:20:00.000Z',
  },
  {
    id: 'prod-gel-pen-black',
    name: 'Waterproof Black Gel Pen (0.5mm)',
    category: 'Writing',
    description: 'Quick-dry fine-tip gel pen ideal for official forms, applications, and neat handwriting.',
    price: 15,
    unit: 'piece',
    stock_quantity: 65,
    availability: 'Available',
    image_url: null,
    published_at: '2026-10-22T12:00:00.000Z',
    updated_at: '2026-10-22T12:00:00.000Z',
  },
  {
    id: 'prod-kangaro-stapler-no10',
    name: 'Kangaro No. 10 Metal Stapler',
    category: 'Office Supplies',
    description: 'Durable all-metal compact stapler for home, school, and document filing use.',
    price: 75,
    unit: 'piece',
    stock_quantity: 0,
    availability: 'Out of Stock',
    image_url: null,
    published_at: '2026-10-25T15:10:00.000Z',
    updated_at: '2026-10-25T15:10:00.000Z',
  },
  {
    id: 'prod-fevicol-craft-bottle',
    name: 'White Craft Adhesive Glue (100g)',
    category: 'Art & Craft',
    description: 'Strong multi-purpose school craft glue for paper, cardboard, and chart projects.',
    price: 45,
    unit: 'bottle',
    stock_quantity: 6,
    availability: 'Temporarily Unavailable',
    image_url: null,
    published_at: '2026-10-27T14:00:00.000Z',
    updated_at: '2026-10-27T14:00:00.000Z',
  },
];
