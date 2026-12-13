<script setup lang="ts">
withDefaults(defineProps<{ to?: string }>(), { to: '/' })
</script>

<template>
  <NuxtLink
    :to="to"
    class="inline-flex items-center gap-2 font-semibold text-slate-900"
  >
    <span
      class="grid h-8 w-8 place-items-center rounded-lg bg-teal-700 text-sm font-bold text-white"
      aria-hidden="true"
    >DA</span>
    <span>DentAssist <span class="text-teal-700">AI</span></span>
  </NuxtLink>
</template>
