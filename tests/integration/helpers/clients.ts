import { createServerClient } from '@supabase/ssr'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../../shared/types/database'
import { DEMO_STAFF } from '../../../scripts/lib/demo-data'
import { getDemoPassword, getLocalSupabase } from '../../../scripts/lib/local-supabase'

export type Client = SupabaseClient<Database>
export type StaffKey = 'dentist' | 'assistant' | 'admin_staff' | 'practice_admin' | 'inactive' | 'no_profile'

const local = getLocalSupabase()
const password = getDemoPassword()

const noPersist = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }

export function emailFor(key: StaffKey): string {
  const staff = DEMO_STAFF.find(s => s.key === key)
  if (!staff) throw new Error(`unknown staff key ${key}`)
  return staff.email
}

/** Anonymous client: publishable key only, no user session. */
export function anonClient(): Client {
  return createClient<Database>(local.apiUrl, local.publishableKey, noPersist)
}

/** Real staff session: signs in with email/password and returns a JWT-carrying client. */
export async function signInAs(key: StaffKey): Promise<Client> {
  const client = createClient<Database>(local.apiUrl, local.publishableKey, noPersist)
  const { data, error } = await client.auth.signInWithPassword({ email: emailFor(key), password })
  if (error || !data.session) throw new Error(`sign-in failed for ${key}: ${error?.message}`)
  return client
}

/** User id from the client's own session (no network call). */
export async function userIdOf(client: Client): Promise<string> {
  const { data } = await client.auth.getSession()
  if (!data.session) throw new Error('client has no session')
  return data.session.user.id
}

/**
 * Setup/verification identity (local secret key). Used ONLY to confirm fixtures exist and that
 * denied writes left data unchanged. Never used for access assertions.
 */
export function setupClient(): Client {
  return createClient<Database>(local.apiUrl, local.secretKey, noPersist)
}

/** Sign in through @supabase/ssr exactly like the Nuxt app and return the resulting Cookie header. */
export async function sessionCookieFor(key: StaffKey): Promise<string> {
  const jar = new Map<string, string>()
  const client = createServerClient(local.apiUrl, local.publishableKey, {
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (cookies) => {
        for (const { name, value } of cookies) {
          if (value) jar.set(name, value)
          else jar.delete(name)
        }
      },
    },
  })
  const { error } = await client.auth.signInWithPassword({ email: emailFor(key), password })
  if (error) throw new Error(`cookie sign-in failed for ${key}: ${error.message}`)
  if (jar.size === 0) throw new Error('no auth cookies were produced')
  return [...jar].map(([name, value]) => `${name}=${value}`).join('; ')
}
