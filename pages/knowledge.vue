<script setup lang="ts">
import { educationTopics, knowledgeTopics } from '#shared/knowledge/catalog'
import type { KnowledgeAnswer, Topic } from '#shared/schemas/knowledge'
import type { ApiResponse } from '#shared/types/api'

definePageMeta({ layout: 'dashboard', middleware: 'auth' })
useHead({ title: 'Dental knowledge | DentAssist AI' })

const demo = useRuntimeConfig().public.demoEnabled
const question = ref('')
const topic = ref<Topic>('oral-hygiene')
const answer = ref<(KnowledgeAnswer & { provider?: 'openai' | 'mock' }) | null>(null)
const busy = ref(false)
const error = ref('')

async function ask() {
  busy.value = true
  error.value = ''
  answer.value = null
  try {
    const response = await $fetch<ApiResponse<KnowledgeAnswer & { provider?: 'openai' | 'mock' }>>('/api/knowledge/query', {
      method: 'POST', body: demo ? { topic: topic.value } : { question: question.value }, ignoreResponseError: true,
    })
    if (response.success) answer.value = response.data
    else error.value = response.error.message
  }
  catch {
    error.value = 'The knowledge service could not be reached.'
  }
  finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="max-w-3xl space-y-5">
    <h1 class="text-2xl font-bold">
      Dental knowledge
    </h1>
    <p>Ask about general dental education or fictional clinic policies. Use general questions without patient details.</p>
    <form
      class="space-y-3 rounded-lg border bg-white p-4 sm:p-5"
      @submit.prevent="ask"
    >
      <div v-if="demo">
        <label
          for="fixed-question"
          class="block font-semibold"
        >Demo question</label>
        <select
          id="fixed-question"
          v-model="topic"
          class="mt-2 w-full rounded-md border p-2"
        >
          <option
            v-for="item in educationTopics"
            :key="item"
            :value="item"
          >
            {{ knowledgeTopics[item].question }}
          </option>
        </select>
      </div>
      <div v-else>
        <label
          for="dental-question"
          class="block font-semibold"
        >Question</label>
        <textarea
          id="dental-question"
          v-model="question"
          required
          minlength="3"
          maxlength="500"
          rows="3"
          class="mt-2 w-full rounded-md border p-2"
        />
        <p class="text-sm text-slate-600">
          Example: {{ knowledgeTopics['oral-hygiene'].question }}
        </p>
      </div>
      <button
        type="submit"
        :disabled="busy"
        class="rounded-md bg-teal-800 px-4 py-2 font-semibold text-white disabled:opacity-60"
      >
        {{ busy ? 'Looking up sources…' : 'Find answer' }}
      </button>
    </form>
    <p
      v-if="error"
      role="alert"
      class="rounded-md bg-red-50 p-3 text-red-800"
    >
      {{ error }}
    </p>
    <div
      v-if="answer"
      role="status"
      class="space-y-3"
    >
      <p
        v-if="answer.provider"
        class="text-sm text-slate-600"
      >
        {{ answer.provider === 'openai' ? 'Answered with OpenAI and retrieved sources' : 'Simulated AI output' }}
      </p>
      <p
        v-if="answer.status === 'abstained'"
        class="rounded-md border bg-white p-4"
      >
        I couldn’t find enough evidence to answer this question. A dental professional can help with personal concerns.
      </p>
      <template v-else>
        <h2 class="text-xl font-semibold">
          Answer from the sources
        </h2>
        <div
          v-for="(claim, index) in answer.claims"
          :key="index"
          class="space-y-3 rounded-md border bg-slate-50 p-4"
        >
          <p>{{ claim.text }}</p>
          <KnowledgeCitations :citations="claim.citations" />
        </div>
      </template>
    </div>
  </section>
</template>
