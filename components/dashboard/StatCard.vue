<script setup lang="ts">
defineProps<{ label: string, value: number | undefined, loading: boolean, description: string }>()
</script>

<template>
  <dl class="flex flex-col px-4 py-5">
    <dt class="text-sm font-semibold text-slate-700">
      {{ label }}
    </dt>
    <dd
      class="mt-2 tabular-nums text-teal-900"
      :class="value === undefined ? 'text-sm font-medium' : 'font-editorial text-4xl leading-none'"
    >
      {{ value ?? (loading ? 'Loading…' : 'Not available') }}
    </dd>
    <dd class="mt-2 text-xs leading-relaxed text-slate-600">
      {{ description }}
    </dd>
  </dl>
</template>
