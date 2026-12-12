import type { User } from '@supabase/supabase-js';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { isAdminEmail, isHelperEmail } from '@/lib/constants';

export function isAdminUser(user?: User | null): boolean {
  if (!user?.email) return false;
  return isAdminEmail(user.email);
}

export function isHelperUser(user?: User | null): boolean {
  if (!user?.email) return false;
  if (isAdminUser(user)) return false;
  return user.app_metadata?.role === 'helper' || isHelperEmail(user.email);
}

export async function getAuthenticatedUser(): Promise<User | null> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return null;

  try {
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (error || !user) return null;
    return user;
  } catch {
    return null;
  }
}
