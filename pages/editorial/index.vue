<script setup lang="ts">
import { educationTopics, knowledgeTopics } from '#shared/knowledge/catalog'
import type { ArticleContent, Citation, EducationDraftRow, Topic } from '#shared/schemas/knowledge'
import type { ApiResponse } from '#shared/types/api'

definePageMeta({ layout: 'dashboard', middleware: 'auth' })
useHead({ title: 'Education drafts | DentAssist AI' })

const demo = useRuntimeConfig().public.demoEnabled
const topic = ref<Topic>('oral-hygiene')
const busy = ref(false)
const message = ref('')
const offset = ref(0)
const drafts = demo ? undefined : await useApiGet<EducationDraftRow[]>('education-drafts', '/api/education/drafts', () => ({ offset: offset.value }))
const rows = computed(() => drafts?.data.value?.success ? drafts.data.value.data : [])
const preview = ref<{ simulation: boolean, content: ArticleContent, citations: Citation[] }>()
const draftKey = ref('')
watch(topic, () => {
  draftKey.value = ''
})

async function createDraft() {
  busy.value = true
  message.value = ''
  preview.value = undefined
  try {
    draftKey.value ||= crypto.randomUUID()
    const response = await $fetch<ApiResponse<{ id: string } | { simulation: boolean, content: ArticleContent, citations: Citation[] }>>('/api/education/drafts', {
      method: 'POST', body: demo ? { topic: topic.value } : { topic: topic.value, idempotencyKey: draftKey.value }, ignoreResponseError: true,
    })
    if (!response.success) message.value = response.error.message
    else if ('id' in response.data) {
      draftKey.value = ''
      await navigateTo('/editorial/' + response.data.id)
    }
    else preview.value = response.data
  }
  catch {
    message.value = 'The education draft could not be created.'
  }
  finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="max-w-4xl space-y-5">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h1 class="text-2xl font-bold">
        Education drafts
      </h1>
      <NuxtLink
        to="/education"
        class="text-sm text-teal-800 underline"
      >Public library</NuxtLink>
    </div>
    <form
      class="flex flex-wrap items-end gap-3 rounded-md border bg-white p-4"
      @submit.prevent="createDraft"
    >
      <div class="min-w-0">
        <label
          for="draft-topic"
          class="block font-semibold"
        >Approved topic</label>
        <select
          id="draft-topic"
          v-model="topic"
          :disabled="busy"
          class="mt-2 max-w-full rounded border p-2"
        >
          <option
            v-for="item in educationTopics"
            :key="item"
            :value="item"
          >
            {{ knowledgeTopics[item].title }}
          </option>
        </select>
      </div>
      <button
        type="submit"
        :disabled="busy"
        class="rounded-md bg-teal-800 px-4 py-2 text-white disabled:opacity-60"
      >
        {{ busy ? 'Preparing draft…' : demo ? 'Generate draft preview' : 'Create education draft' }}
      </button>
    </form>
    <p
      v-if="message"
      role="alert"
      class="rounded bg-red-50 p-3 text-red-800"
    >
      {{ message }}
    </p>
    <template v-if="demo">
      <p>Preview an education draft for an approved topic. Published articles are available in the library.</p>
      <article
        v-if="preview"
        class="space-y-4 rounded-lg border bg-white p-4"
      >
        <h2 class="text-xl font-semibold">
          {{ preview.content.title }}
        </h2>
        <p class="text-sm text-slate-600">
          {{ preview.simulation ? 'Simulated AI output' : 'Drafted with OpenAI and retrieved sources' }} · Unreviewed draft
        </p>
        <KnowledgeArticleContent :content="preview.content" />
        <KnowledgeCitations :citations="preview.citations" />
      </article>
    </template>
    <template v-else>
      <p
        v-if="drafts?.status.value === 'pending'"
        role="status"
      >
        Loading drafts…
      </p>
      <p
        v-else-if="drafts?.status.value === 'error' || drafts?.data.value?.success === false"
        role="alert"
      >
        Education drafts are unavailable.
      </p>
      <p v-else-if="!rows.length">
        No education drafts.
      </p>
      <ul
        v-else
        class="divide-y rounded-lg border bg-white"
      >
        <li
          v-for="row in rows"
          :key="row.id"
          class="flex flex-wrap items-baseline justify-between gap-2 p-4"
        >
          <NuxtLink
            :to="'/editorial/' + row.id"
            class="font-semibold text-teal-800 underline"
          >{{ row.title }}</NuxtLink>
          <span class="capitalize">{{ row.status.replaceAll('_', ' ') }} · Version {{ row.version }}</span>
        </li>
      </ul>
      <nav
        v-if="offset || rows.length === 20"
        aria-label="Draft pages"
        class="flex gap-3"
      >
        <button
          class="rounded border p-2 disabled:opacity-50"
          type="button"
          :disabled="!offset"
          @click="offset -= 20"
        >
          Previous
        </button>
        <button
          class="rounded border p-2 disabled:opacity-50"
          type="button"
          :disabled="rows.length < 20 || offset >= 500"
          @click="offset += 20"
        >
          Next
        </button>
      </nav>
    </template>
  </section>
</template>
