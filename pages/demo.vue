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
const challengeLoading = ref(false)
let loadTimeout: ReturnType<typeof setTimeout> | undefined
onMounted(async () => {
  if (settings.demoEnabled && await load() === 'ok') await navigateTo('/dashboard')
})
let widget: string | undefined

interface Turnstile {
  render(element: HTMLElement, options: { 'sitekey': string, 'callback': (token: string) => void, 'expired-callback': () => void, 'error-callback': () => void }): string
  reset(id: string): void
  remove(id: string): void
}

const turnstile = () => (window as Window & { turnstile?: Turnstile }).turnstile
let currentScript: HTMLScriptElement | undefined

function renderChallenge() {
  if (!host.value || !turnstile()) return
  clearTimeout(loadTimeout)
  challengeLoading.value = false
  widget = turnstile()!.render(host.value, {
    'sitekey': settings.turnstileSiteKey,
    'callback': (value) => {
      error.value = ''
      token.value = value
    },
    'expired-callback': () => {
      token.value = ''
      error.value = 'The challenge expired. Retry the verification.'
    },
    'error-callback': () => {
      token.value = ''
      error.value = 'The challenge could not complete. Retry the verification.'
    },
  })
}

function challengeUnavailable() {
  clearTimeout(loadTimeout)
  challengeLoading.value = false
  token.value = ''
  error.value = 'The challenge could not load. Retry the verification.'
  currentScript?.remove()
}

function startChallenge() {
  if (!settings.demoEnabled || !settings.turnstileSiteKey) return
  clearTimeout(loadTimeout)
  currentScript?.remove()
  if (widget !== undefined) turnstile()?.remove(widget)
  widget = undefined
  token.value = ''
  error.value = ''
  challengeLoading.value = true
  if (turnstile()) {
    renderChallenge()
    return
  }
  currentScript = document.createElement('script')
  currentScript.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
  currentScript.async = true
  currentScript.onload = () => {
    if (turnstile()) renderChallenge()
    else challengeUnavailable()
  }
  currentScript.onerror = challengeUnavailable
  loadTimeout = setTimeout(challengeUnavailable, 12_000)
  document.head.append(currentScript)
}

onMounted(startChallenge)
onBeforeUnmount(() => {
  clearTimeout(loadTimeout)
  if (widget !== undefined) turnstile()?.remove(widget)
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
    if (widget !== undefined) turnstile()?.reset(widget)
    busy.value = false
  }
}
</script>

<template>
  <section class="mx-auto max-w-lg space-y-6 px-4 py-12 md:py-16">
    <h1 class="border-b-2 border-teal-800 pb-4 font-editorial text-4xl font-normal">
      Try DentAssist AI
    </h1>
    <p v-if="!settings.demoEnabled">
      Public demo access is unavailable.
    </p>
    <form
      v-else
      class="space-y-5 rounded-sm border border-slate-200 bg-white p-5 sm:p-6"
      @submit.prevent="enter"
    >
      <p class="text-sm leading-relaxed text-slate-600">
        Explore a staff role in a private 30-minute workspace with fictional patient records.
      </p>
      <label class="grid gap-2 text-sm font-semibold">
        Staff role
        <select
          v-model="role"
          class="rounded-sm border border-slate-300 bg-white px-3 py-2.5"
        >
          <option
            v-for="persona in STAFF_ROLES"
            :key="persona"
            :value="persona"
          >{{ ROLE_LABELS[persona] }}</option>
        </select>
      </label>
      <p class="text-sm leading-relaxed text-slate-600">
        Choose Dentist to generate and approve a clinical draft. Choose Practice Administrator to extract and approve
        insurance benefits and view your audit history. Sign out to explore a different role in a fresh workspace.
      </p>
      <div ref="challenge" />
      <p
        v-if="challengeLoading"
        role="status"
        class="text-sm"
      >
        Loading verification…
      </p>
      <button
        v-if="error && !busy"
        type="button"
        class="text-sm font-medium text-teal-800 underline"
        @click="startChallenge"
      >
        Retry verification
      </button>
      <p
        v-if="error"
        role="alert"
        class="text-sm text-red-800"
      >
        {{ error }}
      </p>
      <button
        type="submit"
        class="rounded-sm bg-teal-800 px-5 py-3 text-sm font-semibold text-white hover:bg-teal-900 disabled:opacity-50"
        :disabled="!token || busy"
      >
        {{ busy ? 'Opening demo…' : 'Open demo' }}
      </button>
    </form>
  </section>
</template>
