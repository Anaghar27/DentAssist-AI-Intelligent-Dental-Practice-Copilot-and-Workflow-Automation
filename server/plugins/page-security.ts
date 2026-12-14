import { inlineHashes, setPageCsp } from '../utils/csp'

export default defineNitroPlugin((nitro) => {
  if (import.meta.dev) return
  nitro.hooks.hook('render:html', (html, { event }) => {
    // Nuxt and Unhead place executable hydration metadata in these slots. Never
    // authorize inline scripts from rendered page content.
    const slots = [...html.head, ...html.bodyPrepend, ...html.bodyAppend]
    setPageCsp(event, inlineHashes(slots, 'script'), inlineHashes(slots, 'style'))
    setResponseHeader(event, 'cache-control', 'private, no-store')
  })
})
