<script setup lang="ts">
import { ROLE_LABELS, STAFF_ROLES, type StaffRole } from '#shared/types/roles'

useHead({ title: 'Try DentAssist AI' })
const settings = useRuntimeConfig().public
const client = useSupabaseClient()
const { clear, load } = useStaffProfile()
const host = useTemplateRef('challenge')
const role = ref<StaffRole>('dentist')
const busy = ref(false)
const token = ref('')
const error = ref('')
let widget: string | undefined

interface Turnstile {
  render(element: HTMLElement, options: { 'sitekey': string, 'callback': (token: string) => void, 'expired-callback': () => void }): string
  reset(id: string): void
  remove(id: string): void
}

const turnstile = () => (window as Window & { turnstile?: Turnstile }).turnstile
let currentScript: HTMLScriptElement | undefined

function renderChallenge() {
  if (!host.value || !turnstile()) return
  widget = turnstile()!.render(host.value, {
    'sitekey': settings.turnstileSiteKey,
    'callback': (value) => { token.value = value },
    'expired-callback': () => { token.value = '' },
  })
}

onMounted(() => {
  if (!settings.demoEnabled || !settings.turnstileSiteKey) return
  if (turnstile()) {
    renderChallenge()
    return
  }
  currentScript = document.createElement('script')
  currentScript.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
  currentScript.async = true
  currentScript.onload = renderChallenge
  currentScript.onerror = () => {
    error.value = 'The challenge could not load. Reload to try again.'
  }
  document.head.append(currentScript)
})
onBeforeUnmount(() => {
  if (widget) turnstile()?.remove(widget)
  currentScript?.remove()
})

async function enter() {
  if (busy.value || !token.value) return
  busy.value = true
  error.value = ''
  try {
    const { error: failed } = await client.auth.signInAnonymously({ options: { captchaToken: token.value } })
    if (failed) throw new Error('The demo sign-in could not be completed.')
    await clinicalRequest('/api/demo/session', { role: role.value })
    clear()
    if (await load() !== 'ok') throw new Error('The demo session is unavailable.')
    await navigateTo('/dashboard')
  }
  catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'The demo is unavailable.'
  }
  finally {
    token.value = ''
    if (widget) turnstile()?.reset(widget)
    busy.value = false
  }
}
</script>

<template>
  <section class="mx-auto max-w-lg space-y-4 p-6">
    <h1 class="text-2xl font-bold">
      Try DentAssist AI
    </h1>
    <p v-if="!settings.demoEnabled">
      Public demo access is unavailable.
    </p>
    <form
      v-else
      class="space-y-4 rounded-md border bg-white p-4"
      @submit.prevent="enter"
    >
      <p class="text-sm">
        Explore one staff role in a private 30-minute workspace with synthetic fixtures.
      </p>
      <label class="grid gap-1 font-medium">
        Staff role
        <select
          v-model="role"
          class="rounded border p-2"
        >
          <option
            v-for="persona in STAFF_ROLES"
            :key="persona"
            :value="persona"
          >{{ ROLE_LABELS[persona] }}</option>
        </select>
      </label>
      <div ref="challenge" />
      <p
        v-if="error"
        role="alert"
        class="text-sm text-red-800"
      >
        {{ error }}
      </p>
      <button
        type="submit"
        class="rounded bg-teal-700 px-3 py-2 font-semibold text-white disabled:opacity-50"
        :disabled="!token || busy"
      >
        {{ busy ? 'Opening demo…' : 'Open demo' }}
      </button>
    </form>
  </section>
</template>
