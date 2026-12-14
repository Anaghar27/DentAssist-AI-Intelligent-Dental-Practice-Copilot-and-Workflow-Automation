export function isSupavisor(connection: URL) {
  return /^[a-z\d-]+\.pooler\.supabase\.com$/.test(connection.hostname) && connection.port === '6543'
}

export function writerConnectionAllowed(connection: URL) {
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(connection.hostname)
  // node-postgres accepts query parameters that override the connection authority.
  if (['host', 'port', 'user', 'password'].some(name => connection.searchParams.has(name))) return false
  if (!['postgres:', 'postgresql:'].includes(connection.protocol) || !connection.password) return false
  if (loopback) return /^dentassist_m2_[a-z\d_]+$/.test(connection.username)

  const [sslmode, duplicateMode] = connection.searchParams.getAll('sslmode')
  return isSupavisor(connection)
    && /^dentassist_m2_[a-z\d_]+\.[a-z\d]{20}$/.test(connection.username)
    && sslmode === 'verify-full' && duplicateMode === undefined
}
