import { createHash } from 'node:crypto'
import { MAX_SOURCE_BYTES, MAX_TRANSCRIPT_CHARACTERS, TXT_MIME } from '../../shared/schemas/clinical'
import { ApiError } from '../utils/errors'

export function sha256(bytes: Uint8Array | string) {
  return createHash('sha256').update(bytes).digest('hex')
}

export function validateText(bytes: Uint8Array, mime: string, expected?: { sizeBytes: number, checksum: string }) {
  if (bytes.byteLength > MAX_SOURCE_BYTES) throw new ApiError('PAYLOAD_TOO_LARGE')
  if (!/^text\/plain(?:\s*;\s*charset=utf-8)?$/i.test(mime)) throw new ApiError('UNSUPPORTED_MEDIA_TYPE')
  if (expected && (bytes.byteLength !== expected.sizeBytes || sha256(bytes) !== expected.checksum)) {
    throw new ApiError('INVALID_SOURCE', 'Uploaded bytes differ from the declared size or checksum.')
  }
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
  }
  catch {
    throw new ApiError('INVALID_SOURCE', 'The source must be valid UTF-8 text.')
  }
  if (Array.from(text).length > MAX_TRANSCRIPT_CHARACTERS) throw new ApiError('PAYLOAD_TOO_LARGE')
  if (!text.trim() || Array.from(text).some(char => char.charCodeAt(0) < 32 && !['\n', '\r', '\t'].includes(char))) {
    throw new ApiError('INVALID_SOURCE', 'The transcript must contain nonempty plain text.')
  }
  return text
}

export function encodeTranscript(text: string) {
  const bytes = Buffer.from(text, 'utf8')
  if (validateText(bytes, TXT_MIME) !== text) throw new ApiError('INVALID_SOURCE')
  return bytes
}
