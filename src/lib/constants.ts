export const BRAND = {
  name: 'Rent With You',
  shortName: 'Rent With You',
  tagline: 'RENT | BUY | MOVE',
  subTagline: 'Rent, buy and move - all in one place',
  description:
    'Rent With You helps you find homes, rooms and commercial spaces from owners and trusted dealers. Search, save your favourites, and chat with us on WhatsApp.',
  phone: '+91 9911169115',
  phoneClean: '919911169115',
  email: 'rentwithyou.gurgaon@gmail.com',
  instagram: '@rent.withyou',
  instagramUrl: 'https://instagram.com/rent.withyou',
  address: 'Golf Course Extension Road, Sector 65, Gurgaon, Haryana 122001',
  copyright: '© 2026 Rent With You. All rights reserved.',
  adminEmail: process.env.NEXT_PUBLIC_ADMIN_EMAIL || 'rentwithyou.gurgaon@gmail.com',
  adminEmails: Array.from(
    new Set(
      [
        'satya2me2@gmail.com',
        'rentwithyou.gurgaon@gmail.com',
        process.env.NEXT_PUBLIC_ADMIN_EMAIL || '',
        ...(process.env.NEXT_PUBLIC_ADMIN_EMAILS || '').split(','),
      ]
        .map((e) => e.toLowerCase().trim())
        .filter(Boolean)
    )
  ),
  helperEmails: Array.from(
    new Set(
      [
        'rwy@gmail.com',
        ...(process.env.NEXT_PUBLIC_HELPER_EMAILS || '').split(','),
      ]
        .map((e) => e.toLowerCase().trim())
        .filter(Boolean)
    )
  ),
  defaultVisitorCount: 12480,
};

export function isAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const lower = email.toLowerCase().trim();
  return BRAND.adminEmails.some((e) => e.toLowerCase().trim() === lower);
}

export function isHelperEmail(email?: string | null): boolean {
  if (!email) return false;
  if (isAdminEmail(email)) return false;
  const lower = email.toLowerCase().trim();
  return BRAND.helperEmails.some((e) => e.toLowerCase().trim() === lower);
}

export const COLORS = {
  primaryDark: '#1B2A4A',
  primaryNavy: '#1E2E48',
  accentGold: '#E59A38',
  accentAmber: '#F59E0B',
  surfaceCream: '#F4EFEA',
  surfaceBeige: '#FAF8F5',
  whatsappGreen: '#1F8A5B',
};

export function getWhatsAppLink(message: string): string {
  const encoded = encodeURIComponent(message);
  return `https://wa.me/${BRAND.phoneClean}?text=${encoded}`;
}

export function formatPhoneForWhatsApp(phone?: string | null): string {
  const digits = (phone || '').replace(/\D/g, '');
  if (!digits) return BRAND.phoneClean;
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  return digits;
}

export function getWhatsAppLinkForNumber(phone: string | undefined | null, message: string): string {
  const cleanPhone = formatPhoneForWhatsApp(phone);
  const encoded = encodeURIComponent(message);
  return `https://wa.me/${cleanPhone}?text=${encoded}`;
}

export function formatPrice(price: number, category: string): string {
  if (category === 'rent' || category === 'commercial' || category === 'furniture') {
    return `₹${price.toLocaleString('en-IN')} / month`;
  }
  if (price >= 10000000) {
    const cr = (price / 10000000).toFixed(2).replace(/\.00$/, '');
    return `₹${cr} Cr onwards`;
  }
  if (price >= 100000) {
    const lakh = (price / 100000).toFixed(2).replace(/\.00$/, '');
    return `₹${lakh} Lakh onwards`;
  }
  return `₹${price.toLocaleString('en-IN')}`;
}

export function formatRupeeLabel(label?: string | null): string {
  if (!label) return 'Price on request';
  return label.replace(/Rs\.\s*/gi, '₹');
}

export interface PropertySpecs {
  area_sqft?: string;
  floor?: string;
  deposit?: string;
  no_brokerage?: boolean;
}

const SPECS_REGEX = /\n?<!--specs:(\{[\s\S]*?\})-->/i;

export function parsePropertySpecs(property: {
  description?: string;
  area_sqft?: string;
  floor?: string;
  deposit?: string;
  no_brokerage?: boolean;
}): PropertySpecs & { cleanDescription: string } {
  const rawDesc = property.description || '';
  let parsed: PropertySpecs = {};

  const match = rawDesc.match(SPECS_REGEX);
  if (match && match[1]) {
    try {
      parsed = JSON.parse(match[1]) as PropertySpecs;
    } catch {
      // ignore malformed specs
    }
  }

  const cleanDescription = rawDesc
    .replace(SPECS_REGEX, '')
    .replace(/Listed by:\s*[^|\n]+(\s*\|\s*)?/gi, '')
    .replace(/Property ID:\s*[^\n|]+/gi, '')
    .trim();

  return {
    area_sqft: property.area_sqft || parsed.area_sqft || undefined,
    floor: property.floor || parsed.floor || undefined,
    deposit: property.deposit || parsed.deposit || undefined,
    no_brokerage:
      property.no_brokerage !== undefined ? property.no_brokerage : parsed.no_brokerage,
    cleanDescription,
  };
}

export function attachPropertySpecs(description: string, specs: PropertySpecs): string {
  const clean = (description || '').replace(SPECS_REGEX, '').trim();
  const payload: PropertySpecs = {};
  if (specs.area_sqft?.trim()) payload.area_sqft = specs.area_sqft.trim();
  if (specs.floor?.trim()) payload.floor = specs.floor.trim();
  if (specs.deposit?.trim()) payload.deposit = specs.deposit.trim();
  if (specs.no_brokerage) payload.no_brokerage = true;

  if (Object.keys(payload).length === 0) return clean;
  return `${clean}\n<!--specs:${JSON.stringify(payload)}-->`;
}

export interface LocationSeriesGroup {
  label: string;
  locations: string[];
}

export const GURGAON_LOCATION_DIRECTORY: LocationSeriesGroup[] = [
  {
    label: 'Series 1 – Old Gurgaon',
    locations: [
      'Sector 4',
      'Sector 5',
      'Sector 7',
      'Sector 9',
      'Sector 9A',
      'Sector 10',
      'Sector 10A',
      'Sector 12A',
      'Sector 13',
      'Sector 14',
      'Sector 15',
      'Sector 17',
      'Sector 21',
      'Sector 22',
      'Sector 23',
      'Sector 23A',
      'Palam Vihar',
      'New Palam Vihar',
      'Dharam Colony',
      'Ashok Vihar',
      'Rajendra Park',
      'Sheetla Colony',
      'Laxman Vihar',
      'Sector 5 Extension',
    ],
  },
  {
    label: 'Series 2 – DLF & MG Road',
    locations: [
      'DLF Phase 1',
      'DLF Phase 2',
      'DLF Phase 3',
      'DLF Phase 4',
      'DLF Phase 5',
      'Sector 24',
      'Sector 25',
      'Sector 25A',
      'Sector 26',
      'Sector 26A',
      'Sector 27',
      'Sector 28',
      'MG Road',
      'Sushant Lok',
    ],
  },
  {
    label: 'Series 3 – Golf Course Road',
    locations: [
      'Sector 42',
      'Sector 43',
      'Sector 53',
      'Sector 54',
      'Sector 55',
      'Sector 56',
      'Suncity',
      'DLF Phase 5',
    ],
  },
  {
    label: 'Series 4 – Golf Course Extension Road',
    locations: [
      'Sector 58',
      'Sector 59',
      'Sector 60',
      'Sector 61',
      'Sector 62',
      'Sector 63',
      'Sector 63A',
      'Sector 64',
      'Sector 65',
      'Sector 66',
      'Sector 67',
      'Sector 67A',
      'Sector 68',
      'Sector 69',
    ],
  },
  {
    label: 'Series 5 – Sohna Road & South Gurgaon',
    locations: [
      'Sector 30',
      'Sector 31',
      'Sector 38',
      'Sector 39',
      'Sector 40',
      'Sector 41',
      'Sector 45',
      'Sector 46',
      'Sector 47',
      'Sector 48',
      'Sector 49',
      'Sector 50',
      'Sector 51',
      'Sector 52',
      'Sector 57',
      'South City 1',
      'South City 2',
      'Malibu Town',
      'Nirvana Country',
      'Mayfield Garden',
      'Rosewood City',
      'Vatika City',
      'Uppal Southend',
      'Ardee City',
    ],
  },
  {
    label: 'Series 6 – Southern Peripheral Road (SPR)',
    locations: [
      'Sector 70',
      'Sector 70A',
      'Sector 71',
      'Sector 72',
      'Sector 73',
      'Sector 74',
      'Sector 75',
      'Sector 76',
      'Sector 77',
      'Sector 78',
      'Sector 79',
    ],
  },
  {
    label: 'Series 7 – New Gurgaon',
    locations: [
      'Sector 80',
      'Sector 81',
      'Sector 82',
      'Sector 82A',
      'Sector 83',
      'Sector 84',
      'Sector 85',
      'Sector 86',
      'Sector 89',
      'Sector 90',
      'Sector 91',
      'Sector 92',
      'Sector 93',
      'Sector 95',
      'Sector 95A',
      'Sector 102',
      'Sector 103',
    ],
  },
  {
    label: 'Series 8 – Dwarka Expressway',
    locations: [
      'Sector 99',
      'Sector 99A',
      'Sector 102',
      'Sector 103',
      'Sector 104',
      'Sector 105',
      'Sector 106',
      'Sector 107',
      'Sector 108',
      'Sector 109',
      'Sector 110',
      'Sector 111',
      'Sector 112',
      'Sector 113',
      'Sector 114',
      'Sector 115',
    ],
  },
  {
    label: 'Series 9 – Sohna',
    locations: [
      'Sohna Road',
      'Sohna Sector 2',
      'Sohna Sector 4',
      'Sohna Sector 5',
      'Sohna Sector 6',
      'Sohna Sector 7',
      'Sohna Sector 8',
      'Sohna Sector 9',
      'Sohna Sector 11',
      'Sohna Sector 14',
      'South of Gurgaon',
    ],
  },
  {
    label: 'Series 10 – Manesar',
    locations: [
      'Sector M1A',
      'Sector M1B',
      'Sector M1C',
      'Sector 1 Manesar',
      'Sector 2 Manesar',
      'IMT Manesar',
      'Kasan',
      'Pachgaon',
    ],
  },
];

export const OTHER_NCR_CITIES = ['Delhi', 'Noida', 'Faridabad', 'Ghaziabad'];

export const ALL_GURGAON_LOCATIONS: string[] = Array.from(
  new Set(GURGAON_LOCATION_DIRECTORY.flatMap((group) => group.locations))
);

export function matchesLocationQuery(text: string | undefined | null, query: string): boolean {
  if (!text || !query) return false;
  const escaped = query.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i');
  return regex.test(text);
}
