import { NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase/service';
import { getAuthenticatedUser, isAdminUser, isHelperUser } from '@/lib/supabase/auth-helpers';

const PUBLIC_PROPERTY_COLUMNS = [
  'id',
  'property_code',
  'title',
  'category',
  'sub_category',
  'property_type',
  'bedrooms',
  'furnishing',
  'price',
  'price_label',
  'area',
  'city',
  'landmark',
  'available_from',
  'description',
  'images',
  'badge',
  'listed_by_role',
  'status',
  'created_at',
  'updated_at',
].join(', ');

export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }
  if (!isHelperUser(user) && !isAdminUser(user)) {
    return NextResponse.json({ error: 'Helper or admin access required' }, { status: 403 });
  }

  const supabase = createServiceClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase service client not configured' }, { status: 500 });
  }

  try {
    const { data, error } = await supabase
      .from('properties')
      .select(PUBLIC_PROPERTY_COLUMNS)
      .neq('status', 'rejected')
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error fetching helper properties:', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json(
      { success: true, properties: data || [] },
      {
        headers: {
          'Cache-Control': 'private, no-store',
        },
      }
    );
  } catch (err) {
    console.error('Unexpected error fetching helper properties:', err);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
