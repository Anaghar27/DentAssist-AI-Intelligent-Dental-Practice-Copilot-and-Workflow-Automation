<script setup lang="ts">
withDefaults(defineProps<{ compact?: boolean }>(), { compact: false })
</script>

<template>
  <div
    role="note"
    class="border-l-2 border-clay bg-slate-100 leading-relaxed text-slate-700"
    :class="compact ? 'px-3 py-2 text-xs' : 'px-4 py-3 text-sm'"
  >
    <strong class="font-semibold">Synthetic demo.</strong>
    All patients, staff and records are fictional. This portfolio project is not a clinical
    product. Do not enter real patient information.
  </div>
</template>
