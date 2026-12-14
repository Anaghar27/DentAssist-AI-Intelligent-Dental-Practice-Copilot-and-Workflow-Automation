<script setup lang="ts">
import { ROLE_LABELS, STAFF_ROLES, type StaffRole } from '#shared/types/roles'

useHead({ title: 'Try DentAssist AI' })
const settings = useRuntimeConfig().public
const client = useSupabaseClient()
const { clear, load } = useStaffProfile()
const host = useTemplateRef('challenge')
const role = ref<StaffRole>('dentist')
const ready = ref(false)
const stage = ref<'idle' | 'loading' | 'verifying' | 'opening'>('idle')
const busy = computed(() => stage.value !== 'idle')
const error = ref('')
let loadTimeout: ReturnType<typeof setTimeout> | undefined
onMounted(async () => {
  if (settings.demoEnabled && await load() === 'ok') await navigateTo('/dashboard')
  ready.value = true
})
let widget: string | undefined

interface Turnstile {
  render(element: HTMLElement, options: {
    'sitekey': string
    'retry': 'never'
    'refresh-expired': 'never'
    'refresh-timeout': 'never'
    'callback': (token: string) => void
    'expired-callback': () => void
    'timeout-callback': () => void
    'error-callback': () => void
  }): string
  remove(id: string): void
}

const turnstile = () => (window as Window & { turnstile?: Turnstile }).turnstile
let currentScript: HTMLScriptElement | undefined
let attempt = 0

function renderChallenge() {
  const api = turnstile()
  if (!host.value || !api) {
    challengeUnavailable()
    return
  }
  clearTimeout(loadTimeout)
  stage.value = 'verifying'
  const currentAttempt = attempt
  function challengeFailed(message: string) {
    if (attempt !== currentAttempt || stage.value !== 'verifying') return
    error.value = message
    stage.value = 'idle'
  }
  const options: Parameters<Turnstile['render']>[1] = {
    'sitekey': settings.turnstileSiteKey,
    'retry': 'never',
    'refresh-expired': 'never',
    'refresh-timeout': 'never',
    'callback': (captchaToken) => {
      if (attempt === currentAttempt && stage.value === 'verifying') void enter(captchaToken)
    },
    'expired-callback': () => challengeFailed('The verification expired. Try again.'),
    'timeout-callback': () => challengeFailed('The verification timed out. Try again.'),
    'error-callback': () => challengeFailed('The verification could not complete. Try again.'),
  }
  try {
    widget = api.render(host.value, options)
  }
  catch {
    challengeFailed('The verification could not load. Try again.')
  }
}

function challengeUnavailable() {
  clearTimeout(loadTimeout)
  stage.value = 'idle'
  error.value = 'The verification could not load. Try again.'
  currentScript?.remove()
}

function startChallenge() {
  if (busy.value) return
  if (!settings.turnstileSiteKey) {
    error.value = 'Demo verification is unavailable.'
    return
  }
  attempt++
  if (widget !== undefined) turnstile()?.remove(widget)
  widget = undefined
  error.value = ''
  if (turnstile()) {
    renderChallenge()
    return
  }
  stage.value = 'loading'
  currentScript = document.createElement('script')
  currentScript.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
  currentScript.async = true
  currentScript.onload = renderChallenge
  currentScript.onerror = challengeUnavailable
  loadTimeout = setTimeout(challengeUnavailable, 12_000)
  document.head.append(currentScript)
}

onBeforeUnmount(() => {
  attempt++
  clearTimeout(loadTimeout)
  if (widget !== undefined) turnstile()?.remove(widget)
  currentScript?.remove()
})

async function enter(captchaToken: string) {
  stage.value = 'opening'
  try {
    const { error: failed } = await client.auth.signInAnonymously({ options: { captchaToken } })
    if (failed?.code === 'anonymous_provider_disabled' || failed?.code === 'signup_disabled') {
      throw new Error('Demo sign-in is temporarily closed.')
    }
    if (failed?.code === 'captcha_failed') throw new Error('The security check could not be validated. Try again.')
    if (failed) throw new Error('The demo sign-in could not be completed.')
    await clinicalRequest('/api/demo/session', { role: role.value })
    clear()
    if (await load() !== 'ok') throw new Error('The demo session is unavailable.')
    await navigateTo('/dashboard')
  }
  catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'The demo is unavailable.'
    if (widget !== undefined) turnstile()?.remove(widget)
    widget = undefined
  }
  finally {
    stage.value = 'idle'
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
      @submit.prevent="startChallenge"
    >
      <p class="text-sm leading-relaxed text-slate-600">
        Explore a staff role in a private 30-minute workspace with fictional patient records.
      </p>
      <label class="grid gap-2 text-sm font-semibold">
        Staff role
        <select
          v-model="role"
          :disabled="!ready || busy"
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
        v-if="stage === 'loading' || stage === 'verifying'"
        role="status"
        class="text-sm"
      >
        {{ stage === 'loading' ? 'Loading verification…' : 'Complete the security check to open the demo.' }}
      </p>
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
        :disabled="!ready || busy"
      >
        {{ stage === 'opening' ? 'Opening demo…' : busy ? 'Verifying…' : 'Open demo' }}
      </button>
    </form>
  </section>
</template>
