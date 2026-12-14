<script setup lang="ts">
import type { NuxtError } from '#app'

const props = defineProps<{ error: NuxtError }>()
const title = computed(() => (props.error.statusCode === 404 ? 'Page not found' : 'Something went wrong'))
</script>

<template>
  <div class="mx-auto max-w-md px-4 py-20 text-center">
    <p class="text-sm font-semibold text-teal-700">
      {{ error.statusCode }}
    </p>
    <h1 class="mt-2 font-editorial text-4xl font-normal text-slate-900">
      {{ title }}
    </h1>
    <button
      type="button"
      class="mt-6 rounded-sm bg-teal-800 px-4 py-3 text-sm font-semibold text-white hover:bg-teal-900"
      @click="clearError({ redirect: '/' })"
    >
      Go to home page
    </button>
  </div>
</template>
