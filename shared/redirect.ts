/**
 * Return a safe in-app path for post-login redirects, preventing open redirects.
 * Only same-origin absolute paths are accepted ("/patients"), never "//host" or "/\host".
 */
export function safeRedirectPath(value: unknown, fallback = '/dashboard'): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 512) return fallback
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return fallback
  // Reject control characters and backslashes anywhere in the path.
  for (const char of value) {
    const code = char.charCodeAt(0)
    if (code < 0x20 || code === 0x7f || char === '\\') return fallback
  }
  if (value === '/login' || value.startsWith('/login?') || value.startsWith('/login#')) return fallback
  return value
}
