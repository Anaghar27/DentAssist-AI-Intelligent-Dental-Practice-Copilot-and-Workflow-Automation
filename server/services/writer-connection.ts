export function isSupavisor(connection: URL) {
  return /^[a-z\d-]+\.pooler\.supabase\.com$/.test(connection.hostname) && connection.port === '6543'
}

export function writerConnectionAllowed(connection: URL) {
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(connection.hostname)
  const namedWriter = isSupavisor(connection)
    ? /^dentassist_m2_[a-z\d_]+\.[a-z\d]{20}$/.test(connection.username)
    : /^dentassist_m2_[a-z\d_]+$/.test(connection.username)
  return ['postgres:', 'postgresql:'].includes(connection.protocol)
    && namedWriter && !!connection.password
    && (loopback || connection.searchParams.get('sslmode') === 'verify-full')
}
