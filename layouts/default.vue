<script setup lang="ts">
const demo = useRuntimeConfig().public.demoEnabled
</script>

<template>
  <div class="flex min-h-screen flex-col">
    <header class="public-header border-b border-slate-200 bg-white">
      <div class="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
        <CommonAppBrand />
        <nav
          class="flex flex-wrap items-center justify-end gap-1"
          aria-label="Public navigation"
        >
          <NuxtLink
            to="/education"
            class="rounded-md px-2 py-2 text-sm font-medium text-teal-800 hover:bg-teal-50"
          >
            Education library
          </NuxtLink>
          <NuxtLink
            :to="demo ? '/demo' : '/login'"
            class="rounded-md px-3 py-2 text-sm font-medium text-teal-800 hover:bg-teal-50"
          >
            {{ demo ? 'Try the demo' : 'Staff sign in' }}
          </NuxtLink>
        </nav>
      </div>
    </header>
    <main class="flex-1">
      <slot />
    </main>
    <footer class="public-footer border-t border-slate-200 bg-white px-4 py-4 text-center text-xs text-slate-500">
      DentAssist AI portfolio demo. Fictional data only. Not a medical device or clinical product.
    </footer>
  </div>
</template>
