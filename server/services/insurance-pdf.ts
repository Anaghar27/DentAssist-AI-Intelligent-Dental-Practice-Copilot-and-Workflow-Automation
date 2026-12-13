import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { Worker } from 'node:worker_threads'
import { MAX_PDF_BYTES, PDF_MIME } from '../../shared/schemas/clinical'
import { INSURANCE_NORMALIZATION_VERSION, LEGACY_INSURANCE_NORMALIZATION_VERSION, type InsuranceNormalization } from '../../shared/schemas/insurance'
import { ApiError } from '../utils/errors'

export const MAX_PDF_PAGES = 15
export const MAX_PDF_CHARACTERS = 50_000
let activeWorkers = 0

export interface PdfSpan {
  start: number
  end: number
  x: number
  right: number
}

export interface PdfPage {
  page: number
  text: string
  spans?: Record<number, PdfSpan[]>
}

// Keep the PDF.js execution in a terminable worker even when Nitro bundles the calling service.
const workerCode = String.raw`
const { parentPort, workerData } = require('node:worker_threads')
async function extract() {
  const { getDocument, VerbosityLevel } = await import(workerData.moduleUrl)
  const pdf = await getDocument({
    data: workerData.bytes, stopAtErrors: true, verbosity: VerbosityLevel.ERRORS,
    isEvalSupported: false, enableXfa: false, disableFontFace: true, useSystemFonts: false,
    isOffscreenCanvasSupported: false, isImageDecoderSupported: false, useWasm: false,
    disableAutoFetch: true, useWorkerFetch: false,
  }).promise
  if (await pdf.getPermissions() !== null) return { invalid: true }
  if (pdf.numPages < 1 || pdf.numPages > workerData.maxPages) return { limit: true }
  let characters = 0
  const pages = []
  for (let page = 1; page <= pdf.numPages; page++) {
    const { items } = await (await pdf.getPage(page)).getTextContent()
    const lines = []
    const spans = {}
    let row = []
    let previousY
    let offset = 0
    function flush() {
      if (!row.length) return
      if (!workerData.legacy) row.sort((a, b) => a.x - b.x)
      let text = ''
      const positions = []
      for (const { part, x, right } of row) {
        const start = text.length + (text ? 1 : 0)
        text += (text ? ' ' : '') + part
        positions.push({ start, end: text.length, x, right })
      }
      lines.push(text)
      if (!workerData.legacy) spans[offset] = positions
      offset += text.length + 1
      row = []
    }
    for (const item of items) {
      if (!('str' in item)) continue
      const [, , , , x, y] = item.transform
      if (row.length && Math.abs(y - previousY) > 2) flush()
      const part = item.str.normalize('NFKC').replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim()
      if (part) row.push({ part, x, right: x + item.width })
      previousY = y
      characters += part.length + 1
      if (characters > workerData.maxChars) return { limit: true }
      if (workerData.legacy && item.hasEOL) flush()
    }
    flush()
    pages.push({ page, text: lines.join('\n'), ...(workerData.legacy ? {} : { spans }) })
  }
  return { pages }
}
extract().then(value => parentPort.postMessage(value), () => parentPort.postMessage({ invalid: true }))
`

export async function parseInsurancePdf(
  bytes: Uint8Array, mime = PDF_MIME, timeoutMs = 5000,
  normalization: InsuranceNormalization = INSURANCE_NORMALIZATION_VERSION,
): Promise<PdfPage[]> {
  if (bytes.length > MAX_PDF_BYTES) throw new ApiError('PAYLOAD_TOO_LARGE')
  if (mime !== PDF_MIME) throw new ApiError('UNSUPPORTED_MEDIA_TYPE')
  const pdf = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const ending = /startxref\s+(\d+)\s+%%EOF\s*$/.exec(pdf.subarray(-1024).toString('latin1'))
  const xref = Number(ending?.[1])
  if (!/^%PDF-[12]\.\d(?:\r\n|\r|\n)/.test(pdf.subarray(0, 16).toString('latin1'))
    || !Number.isSafeInteger(xref) || xref > pdf.length || !/^(?:xref\s|\d+ +\d+ +obj\b)/.test(pdf.subarray(xref, xref + 40).toString('latin1'))) {
    throw new ApiError('INVALID_SOURCE', 'The upload must be a readable PDF.')
  }

  if (activeWorkers >= 4) throw new ApiError('RATE_LIMITED', 'PDF processing is busy. Try again shortly.')
  const moduleUrl = pathToFileURL(createRequire(import.meta.url).resolve('unpdf/pdfjs')).href
  const worker = new Worker(workerCode, {
    eval: true,
    execArgv: [],
    workerData: { bytes: Uint8Array.from(bytes), moduleUrl, maxPages: MAX_PDF_PAGES, maxChars: MAX_PDF_CHARACTERS,
      legacy: normalization === LEGACY_INSURANCE_NORMALIZATION_VERSION },
    resourceLimits: { maxOldGenerationSizeMb: 96, maxYoungGenerationSizeMb: 16, stackSizeMb: 4 },
    stdout: true,
    stderr: true,
  })
  activeWorkers++
  worker.stdout.resume()
  worker.stderr.resume()
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await new Promise<PdfPage[]>((resolve, reject) => {
      const invalid = () => reject(new ApiError('INVALID_SOURCE', 'The PDF could not be read as text.'))
      timer = setTimeout(() => reject(new ApiError('TIMEOUT', 'PDF processing exceeded its deadline.')), timeoutMs)
      worker.once('error', invalid)
      worker.once('exit', invalid)
      worker.once('message', (result: { limit?: boolean, pages?: PdfPage[] }) => {
        if (result.limit) reject(new ApiError('PAYLOAD_TOO_LARGE', 'The PDF exceeds the page or text limit.'))
        else if (result.pages && result.pages.some(page => /\p{L}{2,}/u.test(page.text) && !page.text.includes('\uFFFD'))) resolve(result.pages)
        else invalid()
      })
    })
  }
  finally {
    clearTimeout(timer)
    await worker.terminate().finally(() => {
      activeWorkers--
    })
  }
}
