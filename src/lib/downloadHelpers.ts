import { BRAND, formatRupeeLabel, parsePropertySpecs } from '@/lib/constants';
import { Property } from '@/types';

export type HelperProperty = Omit<
  Property,
  'owner_phone' | 'owner_email' | 'owner_name' | 'source' | 'source_name' | 'source_location' | 'user_id'
>;

export interface ZipEntry {
  name: string;
  data: Uint8Array;
}

// Precompute CRC-32 lookup table (IEEE 802.3 polynomial)
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function getDosDateTime(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, date.getFullYear());
  const dosTime =
    ((date.getHours() & 0x1f) << 11) |
    ((date.getMinutes() & 0x3f) << 5) |
    ((date.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((year - 1980) & 0x7f) << 9) |
    (((date.getMonth() + 1) & 0x0f) << 5) |
    (date.getDate() & 0x1f);
  return { dosTime, dosDate };
}

/**
 * Pure-TS ZIP (Store method 0) builder with UTF-8 filenames and CRC-32 checksums.
 */
export function createZipBytes(entries: ZipEntry[]): Uint8Array {
  const encoder = new TextEncoder();
  const { dosTime, dosDate } = getDosDateTime(new Date());

  const localChunks: Uint8Array[] = [];
  const centralChunks: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const cleanName = entry.name.replace(/^\/+/, '');
    const nameBytes = encoder.encode(cleanName);
    const data = entry.data;
    const checksum = crc32(data);

    // Local file header (30 bytes + filename)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true); // Local file header signature
    lv.setUint16(4, 20, true); // Version needed to extract (2.0)
    lv.setUint16(6, 0x0800, true); // General purpose bit flag (UTF-8)
    lv.setUint16(8, 0, true); // Compression method: 0 = Store
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, data.length, true); // Compressed size
    lv.setUint32(22, data.length, true); // Uncompressed size
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true); // Extra field length
    localHeader.set(nameBytes, 30);

    localChunks.push(localHeader, data);

    // Central directory header (46 bytes + filename)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true); // Central file header signature
    cv.setUint16(4, 20, true); // Version made by
    cv.setUint16(6, 20, true); // Version needed
    cv.setUint16(8, 0x0800, true); // UTF-8 flag
    cv.setUint16(10, 0, true); // Compression method: 0 = Store
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true); // Extra field length
    cv.setUint16(32, 0, true); // Comment length
    cv.setUint16(34, 0, true); // Disk number start
    cv.setUint16(36, 0, true); // Internal file attributes
    cv.setUint32(38, 0, true); // External file attributes
    cv.setUint32(42, offset, true); // Relative offset of local header
    centralHeader.set(nameBytes, 46);

    centralChunks.push(centralHeader);
    offset += localHeader.length + data.length;
  }

  const centralDirSize = centralChunks.reduce((sum, c) => sum + c.length, 0);

  // End of central directory record (22 bytes)
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true); // EOCD signature
  ev.setUint16(4, 0, true); // Disk number
  ev.setUint16(6, 0, true); // Central directory start disk
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralDirSize, true);
  ev.setUint32(16, offset, true); // Offset of start of central directory
  ev.setUint16(20, 0, true); // Comment length

  const totalLength = offset + centralDirSize + eocd.length;
  const result = new Uint8Array(totalLength);
  let cursor = 0;

  for (const chunk of localChunks) {
    result.set(chunk, cursor);
    cursor += chunk.length;
  }
  for (const chunk of centralChunks) {
    result.set(chunk, cursor);
    cursor += chunk.length;
  }
  result.set(eocd, cursor);

  return result;
}

export function createZipBlob(entries: ZipEntry[]): Blob {
  const bytes = createZipBytes(entries);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy], { type: 'application/zip' });
}

export function sanitizeFileName(value: string, maxLen = 60): string {
  const cleaned = (value || 'property')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLen);
  return cleaned || 'property';
}

export function getPropertyFolderName(property: HelperProperty): string {
  const code = sanitizeFileName(property.property_code || property.id, 24);
  const title = sanitizeFileName(property.title, 48);
  return `${code}_${title}`;
}

export function getPropertyShareUrl(property: HelperProperty, origin?: string): string {
  const path = `/property/${property.property_code || property.id}`;
  return origin ? `${origin}${path}` : path;
}

export function buildInstagramCaption(property: HelperProperty, origin?: string): string {
  const specs = parsePropertySpecs(property);
  const priceText = formatRupeeLabel(property.price_label);
  const categoryLabel =
    property.category === 'rent'
      ? 'FOR RENT'
      : property.category === 'buy'
      ? 'FOR SALE'
      : property.category === 'commercial'
      ? 'COMMERCIAL SPACE'
      : 'FURNITURE';

  const bulletLines: string[] = [];
  if (property.bedrooms && property.bedrooms !== 'N/A') {
    bulletLines.push(`🛏️ Config: ${property.bedrooms}`);
  }
  if (property.property_type) {
    bulletLines.push(`🏠 Type: ${property.property_type}`);
  }
  if (property.furnishing && property.furnishing !== 'N/A') {
    bulletLines.push(`🛋️ Furnishing: ${property.furnishing}`);
  }
  if (specs.area_sqft) {
    bulletLines.push(`📐 Area: ${specs.area_sqft}`);
  }
  if (specs.floor) {
    bulletLines.push(`🏢 Floor: ${specs.floor}`);
  }
  if (specs.deposit) {
    const dep = specs.deposit.startsWith('₹')
      ? specs.deposit
      : `₹${specs.deposit.replace(/^Rs\.?\s*/i, '')}`;
    bulletLines.push(`🔐 Deposit: ${dep}`);
  }
  if (specs.no_brokerage || property.listed_by_role === 'Owner') {
    bulletLines.push(`✨ Zero / No Brokerage`);
  }
  if (property.available_from) {
    bulletLines.push(`📅 Available: ${property.available_from}`);
  }

  const cityTag = sanitizeFileName(property.city || 'Gurgaon', 24).replace(/-/g, '');
  const areaTag = sanitizeFileName(property.area || '', 28).replace(/-/g, '');
  const hashtags = [
    '#RentWithYou',
    `#${cityTag}RealEstate`,
    areaTag ? `#${areaTag}` : '',
    property.category === 'rent'
      ? '#GurgaonRentals #FlatForRent'
      : property.category === 'buy'
      ? '#GurgaonProperties #HomeForSale'
      : property.category === 'commercial'
      ? '#CommercialSpace #OfficeSpace'
      : '#FurnitureRental',
    '#VerifiedListing #NoBrokerage #DelhiNCR',
  ]
    .filter(Boolean)
    .join(' ');

  const lines = [
    `✨ [${categoryLabel}] ${property.title}`,
    `💰 Price: ${priceText}`,
    `📍 Location: ${property.area}, ${property.city}${property.landmark ? ` (Near ${property.landmark})` : ''}`,
    `🆔 Property Code: ${property.property_code}`,
    '',
    ...bulletLines,
  ];

  if (specs.cleanDescription) {
    lines.push('', specs.cleanDescription);
  }

  lines.push(
    '',
    `📞 Call / WhatsApp: ${BRAND.phone}`,
    `📸 Instagram: ${BRAND.instagram}`,
    `🔗 View Property: ${getPropertyShareUrl(property, origin)}`,
    '',
    hashtags
  );

  return lines.join('\n');
}

export function buildPropertyDetailsText(property: HelperProperty, origin?: string): string {
  const specs = parsePropertySpecs(property);
  const priceText = formatRupeeLabel(property.price_label);
  const images = Array.isArray(property.images) ? property.images.filter(Boolean) : [];

  return [
    '====================================================',
    `RENT WITH YOU - PROPERTY MEDIA KIT`,
    '====================================================',
    `Title:           ${property.title}`,
    `Property Code:   ${property.property_code}`,
    `Status:          ${property.status.toUpperCase()}`,
    `Category:        ${property.category.toUpperCase()} (${property.sub_category})`,
    `Property Type:   ${property.property_type}`,
    `Price:           ${priceText} (Numeric: ${property.price})`,
    `Bedrooms/Config: ${property.bedrooms}`,
    `Furnishing:      ${property.furnishing}`,
    `Area / Size:     ${specs.area_sqft || 'N/A'}`,
    `Floor:           ${specs.floor || 'N/A'}`,
    `Security Deposit:${specs.deposit ? ` ${specs.deposit}` : ' N/A'}`,
    `No Brokerage:    ${specs.no_brokerage || property.listed_by_role === 'Owner' ? 'Yes' : 'No'}`,
    `Location:        ${property.area}, ${property.city}`,
    `Landmark:        ${property.landmark || 'N/A'}`,
    `Available From:  ${property.available_from || 'Immediate'}`,
    `Badge:           ${property.badge || 'None'}`,
    `Listed By Role:  ${property.listed_by_role}`,
    `Property Link:   ${getPropertyShareUrl(property, origin)}`,
    `Total Photos:    ${images.length}`,
    '',
    '--- DESCRIPTION ---',
    specs.cleanDescription || 'No description provided.',
    '',
    '--- IMAGE URLS ---',
    ...(images.length > 0 ? images.map((url, idx) => `${idx + 1}. ${url}`) : ['No images']),
    '',
    '====================================================',
    'READY-TO-POST INSTAGRAM / FACEBOOK CAPTION',
    '====================================================',
    buildInstagramCaption(property, origin),
    '',
  ].join('\n');
}

export function buildPropertyDetailsJson(property: HelperProperty, origin?: string): string {
  const specs = parsePropertySpecs(property);
  return JSON.stringify(
    {
      property_code: property.property_code,
      id: property.id,
      title: property.title,
      category: property.category,
      sub_category: property.sub_category,
      property_type: property.property_type,
      bedrooms: property.bedrooms,
      furnishing: property.furnishing,
      price: property.price,
      price_label: formatRupeeLabel(property.price_label),
      area: property.area,
      city: property.city,
      landmark: property.landmark || null,
      available_from: property.available_from,
      area_sqft: specs.area_sqft || null,
      floor: specs.floor || null,
      deposit: specs.deposit || null,
      no_brokerage: Boolean(specs.no_brokerage || property.listed_by_role === 'Owner'),
      badge: property.badge || null,
      status: property.status,
      description: specs.cleanDescription,
      images: (property.images || []).filter(Boolean),
      property_url: getPropertyShareUrl(property, origin),
      instagram_facebook_caption: buildInstagramCaption(property, origin),
      created_at: property.created_at || null,
    },
    null,
    2
  );
}

function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function buildPropertiesCsv(properties: HelperProperty[], origin?: string): string {
  const headers = [
    'Property Code',
    'Title',
    'Category',
    'Property Type',
    'Bedrooms',
    'Furnishing',
    'Price Label',
    'Numeric Price',
    'Area / Locality',
    'City',
    'Landmark',
    'Area Sqft',
    'Floor',
    'Deposit',
    'No Brokerage',
    'Available From',
    'Badge',
    'Status',
    'Description',
    'Photo Count',
    'Image URLs',
    'Property Link',
    'Insta/FB Caption',
  ];

  const rows = properties.map((p) => {
    const specs = parsePropertySpecs(p);
    const images = (p.images || []).filter(Boolean);
    return [
      p.property_code,
      p.title,
      p.category,
      p.property_type,
      p.bedrooms,
      p.furnishing,
      formatRupeeLabel(p.price_label),
      p.price,
      p.area,
      p.city,
      p.landmark || '',
      specs.area_sqft || '',
      specs.floor || '',
      specs.deposit || '',
      specs.no_brokerage || p.listed_by_role === 'Owner' ? 'Yes' : 'No',
      p.available_from || 'Immediate',
      p.badge || '',
      p.status,
      specs.cleanDescription,
      images.length,
      images.join(' | '),
      getPropertyShareUrl(p, origin),
      buildInstagramCaption(p, origin),
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  // UTF-8 BOM so Excel opens ₹ symbols and emojis cleanly
  return '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
