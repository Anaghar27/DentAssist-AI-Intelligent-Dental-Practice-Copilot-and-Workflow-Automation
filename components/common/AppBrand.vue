<script setup lang="ts">
withDefaults(defineProps<{ to?: string }>(), { to: '/' })
</script>

<template>
  <NuxtLink
    :to="to"
    class="app-brand inline-flex items-center gap-2 whitespace-nowrap font-semibold text-slate-900"
  >
    <span
      class="app-brand-mark grid size-8 shrink-0 place-items-center rounded-sm bg-teal-800 text-xs font-semibold tracking-wide text-white"
      aria-hidden="true"
    >DA</span>
    <span>DentAssist <span class="app-brand-accent text-teal-700">AI</span></span>
  </NuxtLink>
</template>
