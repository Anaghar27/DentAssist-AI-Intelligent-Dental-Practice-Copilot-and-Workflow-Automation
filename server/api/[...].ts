// Catch-all so unknown API routes return the standard JSON error envelope.
export default defineApiHandler(() => {
  throw notFound('API route not found.')
})
