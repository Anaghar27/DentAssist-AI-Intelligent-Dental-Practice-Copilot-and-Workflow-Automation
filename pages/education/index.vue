<script setup lang="ts">
import { educationTopics, knowledgeTopics } from '#shared/knowledge/catalog'
import type { PublicArticleSummary } from '#shared/schemas/knowledge'

useSeoMeta({ title: 'Patient education | DentAssist AI', description: 'Browse published dental education articles.' })
const search = ref('')
const category = ref('')
const offset = ref(0)
const query = ref({ q: '', category: undefined as string | undefined, offset: 0 })
const { data, status } = await useApiGet<PublicArticleSummary[]>('education-library', '/api/education', () => query.value)
const articles = computed(() => data.value?.success ? data.value.data : [])
function applySearch(pageOffset = 0) {
  offset.value = pageOffset
  query.value = { q: search.value, category: category.value || undefined, offset: pageOffset }
}
</script>

<template>
  <section class="mx-auto max-w-5xl space-y-5 px-4 py-10">
    <h1 class="text-3xl font-bold">
      Patient education
    </h1>
    <p class="max-w-2xl text-slate-700">
      Browse published articles for general information about oral health. For advice about your care, speak with a dental professional.
    </p>
    <form
      class="flex flex-wrap items-end gap-3 rounded-lg border bg-white p-4"
      @submit.prevent="applySearch()"
    >
      <div class="min-w-0 flex-1">
        <label
          for="education-search"
          class="block font-semibold"
        >Search articles</label>
        <input
          id="education-search"
          v-model="search"
          type="search"
          maxlength="100"
          class="mt-1 w-full rounded-md border p-2"
        >
      </div>
      <div class="max-w-full">
        <label
          for="education-topic"
          class="block font-semibold"
        >Topic</label>
        <select
          id="education-topic"
          v-model="category"
          class="mt-1 max-w-full rounded-md border p-2"
        >
          <option value="">
            All topics
          </option>
          <option
            v-for="topic in educationTopics"
            :key="topic"
            :value="topic"
          >
            {{ knowledgeTopics[topic].title }}
          </option>
        </select>
      </div>
      <button
        type="submit"
        class="rounded-md bg-teal-800 px-4 py-2 text-white"
      >
        Search
      </button>
    </form>
    <p
      v-if="status === 'pending'"
      role="status"
    >
      Loading articles…
    </p>
    <p
      v-else-if="status === 'error' || data?.success === false"
      role="alert"
    >
      The education library is unavailable.
    </p>
    <p
      v-else-if="!articles.length"
      role="status"
    >
      No published articles match your search.
    </p>
    <ul
      v-else
      class="grid gap-4 sm:grid-cols-2"
    >
      <li
        v-for="article in articles"
        :key="article.slug"
        class="min-w-0 space-y-2 rounded-lg border bg-white p-4"
      >
        <h2 class="text-xl font-semibold">
          <NuxtLink
            :to="'/education/' + article.slug"
            class="break-words text-teal-800 underline"
          >{{ article.title }}</NuxtLink>
        </h2>
        <p class="break-words">
          {{ article.summary }}
        </p>
      </li>
    </ul>
    <nav
      v-if="offset || articles.length === 20"
      class="flex gap-3"
      aria-label="Article pages"
    >
      <button
        type="button"
        class="rounded border p-2 disabled:opacity-50"
        :disabled="!offset || status === 'pending'"
        @click="applySearch(offset - 20)"
      >
        Previous
      </button>
      <button
        type="button"
        class="rounded border p-2 disabled:opacity-50"
        :disabled="articles.length < 20 || offset >= 500 || status === 'pending'"
        @click="applySearch(offset + 20)"
      >
        Next
      </button>
    </nav>
  </section>
</template>
