<script setup lang="ts">
import type { Citation } from '#shared/schemas/knowledge'

defineProps<{ citations: (Omit<Citation, 'number'> & { number?: number })[] }>()
</script>

<template>
  <ul class="space-y-2">
    <li
      v-for="(citation, index) in citations"
      :key="citation.chunkId + index"
    >
      <details class="rounded-md border border-slate-200 bg-white p-3">
        <summary class="cursor-pointer font-medium text-teal-900">
          [{{ citation.number ?? index + 1 }}] {{ citation.title }}
        </summary>
        <p class="mt-2 text-sm text-slate-600">
          {{ citation.publisher }} · {{ citation.section }} · Accessed {{ citation.accessedAt.slice(0, 10) }}
        </p>
        <p class="mt-2 text-sm font-medium">
          Curated source excerpt
        </p>
        <blockquote class="my-2 border-l-2 border-teal-700 pl-3">
          {{ citation.quote }}
        </blockquote>
        <a
          v-if="citation.url"
          :href="citation.url"
          rel="noopener noreferrer"
          class="text-teal-800 underline"
        >Source publication</a>
      </details>
    </li>
  </ul>
</template>
