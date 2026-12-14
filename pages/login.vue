<script setup lang="ts">
import { loginFormSchema } from '#shared/schemas/auth'
import { safeRedirectPath } from '#shared/redirect'

useHead({ title: 'Staff sign in | DentAssist AI' })
if (useRuntimeConfig().public.demoEnabled) await navigateTo('/demo', { replace: true })

const supabase = useSupabaseClient()
const session = useSupabaseSession()
const route = useRoute()
const { load, clear } = useStaffProfile()

const submitting = ref(false)
const hydrated = ref(false)
const errorMessage = ref<string | null>(null)
const noticeMessage = ref<string | null>(
  route.query.reason === 'no-access'
    ? 'This account does not have an active staff profile. Contact your practice administrator.'
    : null,
)

const redirectTo = computed(() => safeRedirectPath(route.query.redirect))

onMounted(async () => {
  hydrated.value = true
  if (route.query.reason === 'no-access') {
    // Clear any session that has no active staff profile.
    await supabase.auth.signOut()
    clear()
    return
  }
  // Already signed in with an active profile: skip the form. Only probe when a session exists.
  if (session.value && (await load()) === 'ok') {
    await navigateTo(redirectTo.value, { replace: true })
  }
})

async function onSubmit(event: SubmitEvent) {
  if (submitting.value) return
  const form = event.currentTarget as HTMLFormElement
  // Read the submitted fields directly. Autofill can replace a value without an input event.
  const fields = new FormData(form)
  const submittedEmail = fields.get('email')
  const submittedPassword = fields.get('password')
  errorMessage.value = null
  noticeMessage.value = null
  const parsed = loginFormSchema.safeParse({
    email: typeof submittedEmail === 'string' ? submittedEmail.trim() : '',
    password: submittedPassword ?? '',
  })
  if (!parsed.success) {
    errorMessage.value = parsed.error.issues[0]?.message ?? 'Check your email and password.'
    return
  }

  submitting.value = true
  try {
    const { error } = await supabase.auth.signInWithPassword(parsed.data)
    if (error) {
      // Same message for unknown user, wrong password, rate limiting, etc.
      errorMessage.value = 'Sign in failed. Check your email and password and try again.'
      return
    }
    clear()
    const status = await load()
    if (status === 'ok') {
      form.reset()
      await navigateTo(redirectTo.value, { replace: true })
    }
    else {
      await supabase.auth.signOut()
      clear()
      errorMessage.value
        = status === 'forbidden'
          ? 'This account does not have an active staff profile. Contact your practice administrator.'
          : 'Sign in could not be completed. Please try again.'
    }
  }
  catch {
    errorMessage.value = 'Sign in could not be completed. Please try again.'
  }
  finally {
    submitting.value = false
  }
}
</script>

<template>
  <div class="mx-auto flex max-w-md flex-col px-4 py-12 md:py-20">
    <h1 class="border-b-2 border-teal-800 pb-4 font-editorial text-4xl font-normal text-slate-900">
      Staff sign in
    </h1>
    <p class="mt-4 text-sm leading-relaxed text-slate-600">
      Accounts are created by the practice administrator. There is no public registration.
    </p>

    <div class="mt-4">
      <CommonSyntheticDataNotice compact />
    </div>

    <form
      class="mt-6 space-y-5 rounded-sm border border-slate-200 bg-white p-5 sm:p-6"
      novalidate
      data-testid="login-form"
      @submit.prevent="onSubmit"
    >
      <p
        v-if="noticeMessage"
        class="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900"
        role="status"
      >
        {{ noticeMessage }}
      </p>
      <p
        v-if="errorMessage"
        class="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800"
        role="alert"
        data-testid="login-error"
      >
        {{ errorMessage }}
      </p>

      <div>
        <label
          for="email"
          class="block text-sm font-medium text-slate-700"
        >Email</label>
        <input
          id="email"
          :disabled="!hydrated"
          type="email"
          name="email"
          autocomplete="username"
          required
          class="mt-2 block w-full rounded-sm border border-slate-300 px-3 py-2.5 text-sm focus:border-teal-600"
        >
      </div>
      <div>
        <label
          for="password"
          class="block text-sm font-medium text-slate-700"
        >Password</label>
        <input
          id="password"
          :disabled="!hydrated"
          type="password"
          name="password"
          autocomplete="current-password"
          required
          class="mt-2 block w-full rounded-sm border border-slate-300 px-3 py-2.5 text-sm focus:border-teal-600"
        >
      </div>
      <button
        type="submit"
        class="w-full rounded-sm bg-teal-800 px-4 py-3 text-sm font-semibold text-white hover:bg-teal-900 disabled:opacity-60"
        :disabled="!hydrated || submitting"
      >
        {{ submitting ? 'Signing in…' : 'Sign in' }}
      </button>
    </form>
  </div>
</template>
