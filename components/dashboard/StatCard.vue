<script setup lang="ts">
defineProps<{ label: string }>()
</script>

<template>
  <div class="rounded-lg border border-slate-200 bg-white p-4">
    <p class="text-sm font-medium text-slate-600">
      {{ label }}
    </p>
    <p class="mt-2 text-lg font-semibold text-slate-400">
      Not available
    </p>
    <p class="mt-1 text-xs text-slate-500">
      This metric arrives with a later milestone. No figures are shown until real data exists.
    </p>
  </div>
</template>
