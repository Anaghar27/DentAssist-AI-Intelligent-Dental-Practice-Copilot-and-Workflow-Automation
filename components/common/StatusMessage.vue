<script setup lang="ts">
const props = defineProps<{
  kind: 'loading' | 'empty' | 'error'
  title: string
  message?: string
}>()

const styles = computed(() => {
  switch (props.kind) {
    case 'error':
      return 'border-red-200 bg-red-50 text-red-800'
    case 'empty':
      return 'border-slate-200 bg-white text-slate-600'
    default:
      return 'border-slate-200 bg-white text-slate-500'
  }
})
</script>

<template>
  <div
    class="rounded-lg border px-4 py-6 text-center"
    :class="styles"
    :role="kind === 'error' ? 'alert' : 'status'"
    :aria-busy="kind === 'loading' ? 'true' : undefined"
  >
    <div
      v-if="kind === 'loading'"
      class="mx-auto mb-3 h-6 w-6 animate-spin rounded-full border-2 border-slate-300 border-t-teal-700"
      aria-hidden="true"
    />
    <p class="font-medium">
      {{ title }}
    </p>
    <p
      v-if="message"
      class="mt-1 text-sm"
    >
      {{ message }}
    </p>
    <div
      v-if="$slots.default"
      class="mt-3"
    >
      <slot />
    </div>
  </div>
</template>
