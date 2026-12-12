import { NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase/service';
import { getAuthenticatedUser, isAdminUser, isHelperUser } from '@/lib/supabase/auth-helpers';

function isUuid(str: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str);
}

// GET all properties for Admin (bypasses RLS)
export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }
  if (!isAdminUser(user)) {
    return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
  }

  const supabase = createServiceClient();

  if (!supabase) {
    return NextResponse.json({ error: 'Supabase service client not configured' }, { status: 500 });
  }

  try {
    const { data, error } = await supabase
      .from('properties')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error fetching admin properties:', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, properties: data || [] });
  } catch (err) {
    console.error('Unexpected error fetching admin properties:', err);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

// DELETE a property by id or property_code (Admin or owning user only)
export async function DELETE(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }
  if (isHelperUser(user)) {
    return NextResponse.json({ error: 'Helper accounts have read-only access' }, { status: 403 });
  }

  const supabase = createServiceClient();

  if (!supabase) {
    return NextResponse.json({ error: 'Supabase service client not configured' }, { status: 500 });
  }

  try {
    const body = await request.json();
    const { id } = body;

    if (!id) {
      return NextResponse.json({ error: 'Property ID is required' }, { status: 400 });
    }

    if (!isAdminUser(user)) {
      let lookupQuery = supabase.from('properties').select('id, user_id, owner_email');
      lookupQuery = isUuid(id) ? lookupQuery.eq('id', id) : lookupQuery.eq('property_code', id);
      const { data: existing, error: lookupErr } = await lookupQuery.maybeSingle();

      if (lookupErr) {
        return NextResponse.json({ error: lookupErr.message }, { status: 500 });
      }
      if (!existing) {
        return NextResponse.json({ error: 'Property not found' }, { status: 404 });
      }

      const ownsById = existing.user_id && existing.user_id === user.id;
      const ownsByEmail =
        existing.owner_email &&
        user.email &&
        existing.owner_email.toLowerCase() === user.email.toLowerCase();

      if (!ownsById && !ownsByEmail) {
        return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
      }
    }

    let query = supabase.from('properties').delete();
    if (isUuid(id)) {
      query = query.eq('id', id);
    } else {
      query = query.eq('property_code', id);
    }

    const { data, error } = await query.select();

    if (error) {
      console.error('Error deleting property:', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, deleted: data });
  } catch (err) {
    console.error('Unexpected error deleting property:', err);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

// PATCH update property status or details (Admin only)
export async function PATCH(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }
  if (!isAdminUser(user)) {
    return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
  }

  const supabase = createServiceClient();

  if (!supabase) {
    return NextResponse.json({ error: 'Supabase service client not configured' }, { status: 500 });
  }

  try {
    const body = await request.json();
    const { id, status, updates } = body;

    if (!id) {
      return NextResponse.json({ error: 'Property ID is required' }, { status: 400 });
    }

    const payload = updates || (status ? { status, updated_at: new Date().toISOString() } : {});

    let query = supabase.from('properties').update(payload);
    if (isUuid(id)) {
      query = query.eq('id', id);
    } else {
      query = query.eq('property_code', id);
    }

    let { data, error } = await query.select();

    if (
      error &&
      error.message?.toLowerCase().includes('source') &&
      payload &&
      typeof payload === 'object' &&
      ('source' in payload || 'source_name' in payload || 'source_location' in payload)
    ) {
      const rest = { ...(payload as Record<string, unknown>) };
      delete rest.source;
      delete rest.source_name;
      delete rest.source_location;
      let retryQuery = supabase.from('properties').update(rest);
      retryQuery = isUuid(id) ? retryQuery.eq('id', id) : retryQuery.eq('property_code', id);
      const retry = await retryQuery.select();
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      console.error('Error updating property:', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, updated: data });
  } catch (err) {
    console.error('Unexpected error updating property:', err);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
