import { NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase/service';
import { getAuthenticatedUser, isAdminUser, isHelperUser } from '@/lib/supabase/auth-helpers';

function isUuid(str: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str);
}

function isPrivateOrBlockedHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }

  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [, a, b] = ipv4Match.map(Number);
    if (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return true;
    }
  }

  return false;
}

function extFromContentType(contentType: string): string {
  const lower = contentType.toLowerCase();
  if (lower.includes('png')) return 'png';
  if (lower.includes('webp')) return 'webp';
  if (lower.includes('gif')) return 'gif';
  if (lower.includes('avif')) return 'avif';
  return 'jpg';
}

function sanitizeSlug(value: string): string {
  return (value || 'property')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'property';
}

export async function GET(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }
  if (!isHelperUser(user) && !isAdminUser(user)) {
    return NextResponse.json({ error: 'Helper or admin access required' }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const propertyId = (searchParams.get('propertyId') || '').trim();
  const indexParam = searchParams.get('index');
  const download = searchParams.get('download') === '1';

  const index = Number(indexParam);
  if (!propertyId || !Number.isInteger(index) || index < 0) {
    return NextResponse.json({ error: 'Valid propertyId and index are required' }, { status: 400 });
  }

  const supabase = createServiceClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase service client not configured' }, { status: 500 });
  }

  try {
    let query = supabase.from('properties').select('id, property_code, title, images, status');
    query = isUuid(propertyId) ? query.eq('id', propertyId) : query.eq('property_code', propertyId);

    const { data: prop, error } = await query.maybeSingle();
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    if (!prop || prop.status === 'rejected') {
      return NextResponse.json({ error: 'Property not found' }, { status: 404 });
    }

    const images = Array.isArray(prop.images) ? prop.images.filter(Boolean) : [];
    const targetUrl = images[index];
    if (!targetUrl) {
      return NextResponse.json({ error: 'Image not found' }, { status: 404 });
    }

    const baseName = `${prop.property_code || 'RWY'}-${sanitizeSlug(prop.title)}-photo-${index + 1}`;

    if (targetUrl.startsWith('data:image/')) {
      const match = targetUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
      if (!match) {
        return NextResponse.json({ error: 'Invalid inline image data' }, { status: 400 });
      }
      const contentType = match[1];
      const buffer = Buffer.from(match[2], 'base64');
      const ext = extFromContentType(contentType);
      return new NextResponse(buffer, {
        status: 200,
        headers: {
          'Content-Type': contentType,
          'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${baseName}.${ext}"`,
          'Cache-Control': 'private, max-age=300',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    let parsed: URL;
    try {
      parsed = new URL(targetUrl);
    } catch {
      return NextResponse.json({ error: 'Invalid image URL' }, { status: 400 });
    }

    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return NextResponse.json({ error: 'Unsupported image protocol' }, { status: 400 });
    }
    if (isPrivateOrBlockedHost(parsed.hostname)) {
      return NextResponse.json({ error: 'Blocked image host' }, { status: 403 });
    }

    const upstream = await fetch(parsed.toString(), {
      signal: AbortSignal.timeout(15000),
      headers: {
        Accept: 'image/*,*/*;q=0.8',
      },
    });

    if (!upstream.ok) {
      return NextResponse.json(
        { error: `Upstream image fetch failed (${upstream.status})` },
        { status: 502 }
      );
    }

    const contentTypeHeader = upstream.headers.get('content-type') || 'image/jpeg';
    const contentType = contentTypeHeader.split(';')[0].trim();
    if (!contentType.startsWith('image/')) {
      return NextResponse.json({ error: 'Upstream response is not an image' }, { status: 415 });
    }

    const arrayBuffer = await upstream.arrayBuffer();
    const ext = extFromContentType(contentType);

    return new NextResponse(arrayBuffer, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${baseName}.${ext}"`,
        'Cache-Control': 'private, max-age=300',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (err) {
    console.error('Error proxying helper image:', err);
    return NextResponse.json({ error: 'Failed to download image' }, { status: 500 });
  }
}
