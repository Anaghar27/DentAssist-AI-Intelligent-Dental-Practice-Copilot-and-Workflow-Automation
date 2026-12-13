<script setup lang="ts">
defineProps<{ label: string, value: number | undefined, loading: boolean, description: string }>()
</script>

<template>
  <dl class="rounded-lg border border-slate-200 bg-white p-4">
    <dt class="text-sm font-medium text-slate-600">
      {{ label }}
    </dt>
    <dd class="mt-2 text-lg font-semibold tabular-nums text-slate-900">
      {{ value ?? (loading ? 'Loading…' : 'Not available') }}
    </dd>
    <dd class="mt-1 text-xs text-slate-500">
      {{ description }}
    </dd>
  </dl>
</template>
