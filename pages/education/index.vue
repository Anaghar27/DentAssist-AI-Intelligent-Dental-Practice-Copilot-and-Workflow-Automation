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
const hasFilters = computed(() => Boolean(query.value.q.trim() || query.value.category))
function applySearch(pageOffset = 0) {
  offset.value = pageOffset
  query.value = { q: search.value, category: category.value || undefined, offset: pageOffset }
}

function clearSearch() {
  search.value = ''
  category.value = ''
  applySearch()
}
</script>

<template>
  <section class="mx-auto max-w-5xl px-4 pb-16 pt-10 sm:pt-16">
    <header class="education-intro grid gap-4 pb-8 md:grid-cols-[1.3fr_1fr] md:items-end md:gap-10 md:pb-10">
      <h1 class="education-heading text-5xl leading-none sm:text-6xl">
        Patient education
      </h1>
      <p class="max-w-md leading-relaxed">
        Explore common oral health topics. Speak with a dental professional for advice about your care.
      </p>
    </header>
    <form
      class="education-filters grid grid-cols-[minmax(0,1fr)_auto] items-end gap-4 py-5 md:grid-cols-[minmax(0,1fr)_minmax(0,15rem)_auto]"
      @submit.prevent="applySearch()"
    >
      <div class="col-span-2 min-w-0 md:col-span-1">
        <label
          for="education-search"
          class="block text-sm font-semibold"
        >Search articles</label>
        <input
          id="education-search"
          v-model="search"
          type="search"
          maxlength="100"
          class="education-field mt-2 w-full px-3 py-2.5"
        >
      </div>
      <div class="min-w-0">
        <label
          for="education-topic"
          class="block text-sm font-semibold"
        >Topic</label>
        <select
          id="education-topic"
          v-model="category"
          class="education-field mt-2 w-full px-3 py-2.5"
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
        class="education-button justify-self-start px-6 py-2.5 font-semibold"
      >
        Search
      </button>
    </form>
    <p
      v-if="status === 'pending'"
      class="py-7"
      role="status"
    >
      Loading articles…
    </p>
    <p
      v-else-if="status === 'error' || data?.success === false"
      class="py-7"
      role="alert"
    >
      The education library is unavailable.
    </p>
    <div
      v-else-if="!articles.length"
      class="space-y-3 py-7"
    >
      <p role="status">
        {{ hasFilters ? 'No published articles match your search.' : 'No articles have been published in this library yet.' }}
      </p>
      <button
        v-if="hasFilters"
        type="button"
        class="education-link text-sm underline underline-offset-4"
        @click="clearSearch"
      >
        Clear filters
      </button>
    </div>
    <ul
      v-else
      class="education-article-list"
    >
      <li
        v-for="article in articles"
        :key="article.slug"
        class="education-article-row py-6"
      >
        <h2 class="education-heading text-2xl sm:text-3xl">
          <NuxtLink
            :to="'/education/' + article.slug"
            class="education-link inline-flex min-w-0 items-baseline gap-3"
          >
            <span class="min-w-0 break-words">{{ article.title }}</span>
            <span
              class="education-arrow text-xl"
              aria-hidden="true"
            >→</span>
          </NuxtLink>
        </h2>
        <p class="mt-2 max-w-2xl break-words leading-relaxed">
          {{ article.summary }}
        </p>
      </li>
    </ul>
    <nav
      v-if="offset || articles.length === 20"
      class="mt-6 flex gap-3"
      aria-label="Article pages"
    >
      <button
        type="button"
        class="education-field px-3 py-2 disabled:opacity-50"
        :disabled="!offset || status === 'pending'"
        @click="applySearch(offset - 20)"
      >
        Previous
      </button>
      <button
        type="button"
        class="education-field px-3 py-2 disabled:opacity-50"
        :disabled="articles.length < 20 || offset >= 500 || status === 'pending'"
        @click="applySearch(offset + 20)"
      >
        Next
      </button>
    </nav>
  </section>
</template>
