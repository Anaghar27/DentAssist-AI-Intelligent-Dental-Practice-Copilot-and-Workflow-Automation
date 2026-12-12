import type { H3Event } from 'h3'
import type { SupabaseClient } from '@supabase/supabase-js'
import { serverSupabaseClient, serverSupabaseUser } from '#supabase/server'
import type { Database } from '../../shared/types/database'
import type { StaffProfile } from '../../shared/types/domain'
import { mapProfileRow } from './auth-mapping'
import { forbidden, internalError, unauthenticated } from './errors'

export type UserScopedClient = SupabaseClient<Database>

export interface StaffContext {
  /** Supabase client carrying the caller's JWT: every query is subject to RLS. */
  client: UserScopedClient
  profile: StaffProfile
}

/**
 * Verify the session (JWT signature/claims via Supabase Auth) and load the caller's ACTIVE
 * staff profile with a user-scoped client.
 *
 *  - no/invalid session          -> 401 UNAUTHENTICATED
 *  - no active profile (or bad)  -> 403 FORBIDDEN
 *
 * Role comes only from public.profiles. JWT user_metadata is never consulted.
 */
export async function requireStaff(event: H3Event): Promise<StaffContext> {
  let userId: string | undefined
  try {
    const claims = await serverSupabaseUser(event)
    userId = typeof claims?.sub === 'string' ? claims.sub : undefined
  }
  catch {
    userId = undefined
  }
  if (!userId) throw unauthenticated()

  const client = (await serverSupabaseClient<Database>(event)) as unknown as UserScopedClient

  // RLS only returns the caller's own row when it is active (practice admins can see all rows,
  // hence the explicit id filter).
  const { data, error } = await client
    .from('profiles')
    .select('id, full_name, role, is_active')
    .eq('id', userId)
    .maybeSingle()

  if (error) {
    // 401 from PostgREST means the JWT was rejected by the database layer.
    if (error.code === 'PGRST301' || error.code === 'PGRST303') throw unauthenticated()
    throw internalError()
  }

  const profile = data ? mapProfileRow(data) : null
  if (!profile || !profile.isActive) {
    throw forbidden('No active staff profile is associated with this account.')
  }
  return { client, profile }
}
