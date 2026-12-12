import { randomUUID } from 'node:crypto'
import { MAX_SOURCE_BYTES, SIGNED_URL_SECONDS, TXT_MIME } from '../../shared/schemas/clinical'
import { ApiError, forbidden, notFound } from '../utils/errors'
import { sha256 } from '../services/source-validation'
import { uploadHeaders, type StorageProvider } from './storage'

type Ticket = {
  key: string
  until: number
} & ({ method: 'PUT', headers: Record<string, string> } | { method: 'GET', version: string })

export function createMockStorage(now = Date.now) {
  const objects = new Map<string, Map<string, { bytes: Uint8Array, mime: string }>>()
  const tickets = new Map<string, Ticket>()
  let totalBytes = 0

  function get(key: string, version?: string) {
    const versions = objects.get(key)
    const resolved = version ?? (versions && Array.from(versions.keys()).at(-1))
    const value = resolved && versions?.get(resolved)
    if (!value || !resolved) throw notFound('Source bytes are unavailable.')
    return { ...value, version: resolved }
  }

  function write(key: string, bytes: Uint8Array) {
    if (bytes.length > MAX_SOURCE_BYTES) throw new ApiError('PAYLOAD_TOO_LARGE')
    if (totalBytes + bytes.length > 64 * MAX_SOURCE_BYTES) throw new ApiError('UNAVAILABLE', 'The local mock store is full.')
    const version = randomUUID()
    const versions = objects.get(key) ?? new Map()
    versions.set(version, { bytes: Uint8Array.from(bytes), mime: TXT_MIME })
    objects.set(key, versions)
    totalBytes += bytes.length
    return version
  }

  function sign(ticket: Omit<Ticket, 'until'> & ({ method: 'PUT', headers: Record<string, string> } | { method: 'GET', version: string })) {
    const time = now()
    for (const [id, entry] of tickets) {
      if (entry.until <= time) tickets.delete(id)
    }
    if (tickets.size >= 4096) throw new ApiError('RATE_LIMITED')
    const id = randomUUID()
    tickets.set(id, { ...ticket, until: time + SIGNED_URL_SECONDS * 1000 })
    return `/api/mock-storage/${id}`
  }

  function authorize(id: string, method: string) {
    const ticket = tickets.get(id)
    if (!ticket || ticket.method !== method || ticket.until <= now()) throw forbidden('The storage URL is invalid or expired.')
    return ticket
  }

  const provider: StorageProvider = {
    mode: 'mock',
    async signUpload(source) {
      const requiredHeaders = uploadHeaders(source.checksum)
      return { uploadUrl: sign({ method: 'PUT', key: source.key, headers: requiredHeaders }), requiredHeaders }
    },
    async put(source, bytes) {
      if (sha256(bytes) !== source.checksum) throw new ApiError('INVALID_SOURCE')
      return write(source.key, bytes)
    },
    async head(key, version) {
      const source = get(key, version)
      return { version: source.version, size: source.bytes.length, mime: source.mime }
    },
    async read(key, version) {
      return Uint8Array.from(get(key, version).bytes)
    },
    async signDownload(key, version) {
      get(key, version)
      return sign({ method: 'GET', key, version })
    },
  }

  return {
    provider,
    authorize,
    upload(ticket: Extract<Ticket, { method: 'PUT' }>, headers: Record<string, string | undefined>, bytes: Uint8Array) {
      for (const [name, expected] of Object.entries(ticket.headers)) {
        if (headers[name] !== expected) throw forbidden('The upload headers do not match the signed request.')
      }
      const actual = uploadHeaders(sha256(bytes))['x-amz-checksum-sha256']
      if (ticket.headers['x-amz-checksum-sha256'] !== actual) throw new ApiError('INVALID_SOURCE', 'The upload checksum does not match.')
      return write(ticket.key, bytes)
    },
    download(ticket: Extract<Ticket, { method: 'GET' }>) {
      return Uint8Array.from(get(ticket.key, ticket.version).bytes)
    },
  }
}

export const mockStorage = createMockStorage()
