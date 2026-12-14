<script setup lang="ts">
import { navigationFor } from '#shared/permissions'
import { ROLE_LABELS } from '#shared/types/roles'

const supabase = useSupabaseClient()
const demo = useRuntimeConfig().public.demoEnabled
const { profile, clear } = useStaffProfile()
const mobileOpen = ref(false)
const signingOut = ref(false)
const signOutError = ref(false)

const navItems = computed(() => (profile.value ? navigationFor(profile.value.role) : []))
const roleLabel = computed(() => (profile.value ? ROLE_LABELS[profile.value.role] : ''))

async function signOut() {
  signOutError.value = false
  signingOut.value = true
  try {
    const { error } = await supabase.auth.signOut()
    if (error) throw error
    clear()
    await navigateTo(demo ? '/demo' : '/login', { replace: true })
  }
  catch {
    signOutError.value = true
  }
  finally {
    signingOut.value = false
  }
}

const route = useRoute()
watch(() => route.fullPath, () => {
  mobileOpen.value = false
})
</script>

<template>
  <div class="staff-workspace min-h-screen md:flex">
    <!-- Mobile top bar -->
    <header class="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 md:hidden">
      <CommonAppBrand to="/dashboard" />
      <div class="flex items-center gap-2">
        <button
          type="button"
          class="rounded-md border border-slate-300 px-2 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          :disabled="signingOut"
          @click="signOut"
        >
          {{ signingOut ? 'Signing out…' : 'Sign out' }}
        </button>
        <button
          type="button"
          class="rounded-md p-2 text-slate-700 hover:bg-slate-100"
          :aria-expanded="mobileOpen ? 'true' : 'false'"
          aria-controls="staff-sidebar"
          data-testid="mobile-nav-toggle"
          @click="mobileOpen = !mobileOpen"
        >
          <span class="sr-only">{{ mobileOpen ? 'Close navigation' : 'Open navigation' }}</span>
          <svg
            class="h-6 w-6"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            aria-hidden="true"
          >
            <path
              v-if="!mobileOpen"
              d="M4 6h16M4 12h16M4 18h16"
            />
            <path
              v-else
              d="M6 6l12 12M18 6L6 18"
            />
          </svg>
        </button>
      </div>
    </header>

    <!-- Mobile overlay -->
    <div
      v-if="mobileOpen"
      class="fixed inset-0 z-30 bg-slate-900/40 md:hidden"
      aria-hidden="true"
      @click="mobileOpen = false"
    />

    <!-- Sidebar -->
    <aside
      id="staff-sidebar"
      class="staff-sidebar fixed inset-y-0 left-0 z-40 flex w-60 flex-col bg-teal-950 text-white transition-transform motion-reduce:transition-none md:sticky md:top-0 md:h-dvh md:shrink-0 md:self-start md:translate-x-0"
      :class="mobileOpen ? 'translate-x-0' : '-translate-x-full'"
    >
      <div class="hidden border-b border-white/20 px-5 py-6 md:block">
        <CommonAppBrand to="/dashboard" />
      </div>
      <div class="flex-1 overflow-y-auto px-3 py-4">
        <DashboardSidebarNav
          :items="navItems"
          @navigate="mobileOpen = false"
        />
      </div>
      <div class="border-t border-white/20 p-4">
        <div
          v-if="profile"
          class="mb-3"
          data-testid="current-user"
        >
          <p class="truncate text-sm font-semibold text-white">
            {{ profile.fullName }}
          </p>
          <p class="text-xs text-teal-200">
            {{ roleLabel }}
          </p>
        </div>
        <button
          type="button"
          class="hidden w-full rounded-sm border border-white/[0.35] px-3 py-2 text-sm font-medium text-white hover:bg-white/10 disabled:opacity-50 md:block"
          :disabled="signingOut"
          @click="signOut"
        >
          {{ signingOut ? 'Signing out…' : 'Sign out' }}
        </button>
      </div>
    </aside>

    <div class="flex min-w-0 flex-1 flex-col">
      <div class="mx-auto w-full max-w-screen-2xl px-4 pt-4 md:px-8 md:pt-6">
        <CommonSyntheticDataNotice compact />
        <p
          v-if="signOutError"
          class="mt-3 text-sm text-red-800"
          role="alert"
        >
          Sign out failed. Please try again.
        </p>
      </div>
      <main class="mx-auto w-full max-w-screen-2xl flex-1 px-4 py-7 md:px-8 lg:py-9">
        <slot />
      </main>
    </div>
  </div>
</template>
