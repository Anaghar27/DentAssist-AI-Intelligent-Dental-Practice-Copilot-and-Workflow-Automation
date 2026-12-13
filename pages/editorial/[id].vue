<script setup lang="ts">
import { articleContent } from '#shared/schemas/knowledge'
import type { ArticleContent, EducationDraft } from '#shared/schemas/knowledge'
import type { ApiResponse } from '#shared/types/api'

definePageMeta({ layout: 'dashboard', middleware: 'auth', key: route => route.path })
useHead({ title: 'Education draft | DentAssist AI' })

const { profile } = useStaffProfile()
const id = String(useRoute().params.id)
const path = '/api/education/drafts/' + encodeURIComponent(id)
const { data, refresh } = await useApiGet<EducationDraft>('education-draft-' + id, path)
const article = computed(() => data.value?.success ? data.value.data : null)
const editor = ref<ArticleContent>()
const editorAllowed = computed(() => profile.value?.id === article.value?.owner || ['dentist', 'practice_admin'].includes(profile.value?.role ?? ''))
const draftEditable = computed(() => editorAllowed.value && article.value?.status === 'draft')
const dirty = ref(false)
const conflict = ref(false)
const busy = ref(false)
const error = ref('')
const success = ref('')
const reason = ref('')
const deciding = ref<'reject' | 'publish' | 'unpublish' | null>(null)

function useSavedDraft() {
  editor.value = article.value ? articleContent.parse(article.value.content) : undefined
  dirty.value = false
  conflict.value = false
}
useSavedDraft()

async function mutate(action: string) {
  if (!article.value || busy.value || conflict.value) return
  busy.value = true
  error.value = ''
  success.value = ''
  const body: Record<string, unknown> = { expectedVersion: article.value.version }
  if (action === 'edit') body.content = editor.value
  if (action === 'approve' || action === 'reject') body.decision = action
  if (action === 'reject') body.reason = reason.value
  const endpoint = action === 'approve' || action === 'reject' ? 'review' : action
  try {
    const response = await $fetch<ApiResponse<{ version: number }>>(action === 'edit' ? path : '/api/education/' + id + '/' + endpoint, {
      method: action === 'edit' ? 'PATCH' : 'POST', body, ignoreResponseError: true,
    })
    if (response.success) {
      deciding.value = null
      await refresh()
      useSavedDraft()
      success.value = 'Version ' + response.data.version + ' saved.'
    }
    else if (response.error.code === 'CONFLICT') {
      conflict.value = true
      error.value = 'The article has changed. Compare with the latest saved version before trying again.'
      await refresh()
    }
    else error.value = response.error.message
  }
  catch {
    error.value = 'The education change could not be saved.'
  }
  finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="max-w-5xl space-y-5">
    <NuxtLink
      to="/editorial"
      class="text-teal-800 underline"
    >Education drafts</NuxtLink>
    <p
      v-if="!article"
      role="alert"
    >
      This education draft is unavailable.
    </p>
    <template v-else>
      <header class="space-y-1">
        <h1 class="break-words text-2xl font-bold">
          {{ article.content.title }}
        </h1>
        <p class="capitalize">
          {{ article.status.replaceAll('_', ' ') }} · Version {{ article.version }}
        </p>
        <NuxtLink
          v-if="article.publishedVersion"
          :to="'/education/' + article.slug"
          class="text-teal-800 underline"
        >View published article</NuxtLink>
      </header>
      <p
        v-if="error"
        role="alert"
        class="rounded bg-red-50 p-3 text-red-900"
      >
        {{ error }}
      </p>
      <div
        v-if="conflict"
        class="space-y-2 rounded-md border bg-white p-4"
      >
        <h2 class="font-semibold">
          Latest saved version {{ article.version }}
        </h2>
        <KnowledgeArticleContent :content="article.content" />
        <div class="flex flex-wrap gap-2">
          <button
            v-if="dirty && draftEditable"
            type="button"
            class="rounded border p-2"
            @click="conflict = false"
          >
            Keep my edits for a new save
          </button>
          <button
            type="button"
            class="rounded border p-2"
            @click="useSavedDraft"
          >
            Load saved version
          </button>
        </div>
      </div>
      <p
        v-if="success"
        role="status"
        class="rounded bg-teal-50 p-3 text-teal-900"
      >
        {{ success }}
      </p>
      <div class="grid items-start gap-4 lg:grid-cols-2">
        <section class="space-y-3 rounded-md border bg-white p-4">
          <h2 class="text-lg font-semibold">
            Original AI draft
          </h2>
          <KnowledgeArticleContent :content="article.original" />
        </section>
        <section class="space-y-3 rounded-md border bg-white p-4">
          <h2 class="text-lg font-semibold">
            Public source evidence
          </h2>
          <p v-if="!article.citations.length">
            The cited source revision is no longer available.
          </p>
          <KnowledgeCitations
            v-else
            :citations="article.citations"
          />
        </section>
      </div>
      <form
        v-if="editor && (draftEditable || (conflict && dirty))"
        class="space-y-4 rounded-md border bg-white p-4"
        @submit.prevent="mutate('edit')"
        @input="dirty = true"
      >
        <h2 class="text-lg font-semibold">
          Edit working draft
        </h2>
        <label class="block">Title
          <input
            v-model="editor.title"
            required
            maxlength="120"
            class="mt-1 block w-full rounded border p-2"
          >
        </label>
        <label class="block">Summary
          <textarea
            v-model="editor.summary"
            required
            maxlength="400"
            rows="3"
            class="mt-1 block w-full rounded border p-2"
          />
        </label>
        <fieldset
          v-for="(section, s) in editor.sections"
          :key="s"
          class="space-y-2 rounded border p-3"
        >
          <legend class="px-1 font-medium">
            Section {{ s + 1 }}
          </legend>
          <label class="block">Heading
            <input
              v-model="section.heading"
              required
              maxlength="100"
              class="mt-1 block w-full rounded border p-2"
            >
          </label>
          <label
            v-for="(_, p) in section.paragraphs"
            :key="p"
            class="block"
          >Paragraph {{ p + 1 }}
            <textarea
              v-model="section.paragraphs[p]"
              required
              maxlength="1000"
              rows="3"
              class="mt-1 block w-full rounded border p-2"
            />
          </label>
        </fieldset>
        <button
          class="rounded bg-teal-800 px-4 py-2 text-white disabled:opacity-60"
          type="submit"
          :disabled="busy || conflict"
        >
          Save corrections
        </button>
      </form>
      <section
        v-else
        class="space-y-3 rounded-md border bg-white p-4"
      >
        <h2 class="text-lg font-semibold">
          Saved working content
        </h2>
        <KnowledgeArticleContent :content="article.content" />
      </section>
      <div
        class="flex flex-wrap gap-2"
        aria-label="Editorial actions"
      >
        <button
          v-if="draftEditable"
          type="button"
          :disabled="busy || dirty || conflict"
          class="rounded border px-4 py-2 disabled:opacity-50"
          @click="mutate('submit')"
        >
          Submit for review
        </button>
        <template v-if="profile?.role === 'dentist' && article.status === 'pending_review'">
          <button
            type="button"
            :disabled="busy || conflict"
            class="rounded bg-teal-800 px-4 py-2 text-white disabled:opacity-50"
            @click="mutate('approve')"
          >
            Approve draft
          </button>
          <button
            type="button"
            :disabled="busy || conflict"
            class="rounded border px-4 py-2 disabled:opacity-50"
            @click="deciding = 'reject'"
          >
            Reject draft
          </button>
        </template>
        <button
          v-if="editorAllowed && ['published', 'rejected', 'approved'].includes(article.status)"
          type="button"
          :disabled="busy || conflict"
          class="rounded border px-4 py-2 disabled:opacity-50"
          @click="mutate('revise')"
        >
          Start revision
        </button>
        <template v-if="profile?.role === 'practice_admin'">
          <button
            v-if="article.status === 'approved' && article.history[0]?.action === 'approve'"
            type="button"
            :disabled="busy || conflict"
            class="rounded bg-teal-800 px-4 py-2 text-white disabled:opacity-50"
            @click="deciding = 'publish'"
          >
            Publish article
          </button>
          <button
            v-if="article.publishedVersion"
            type="button"
            :disabled="busy || conflict"
            class="rounded border px-4 py-2 disabled:opacity-50"
            @click="deciding = 'unpublish'"
          >
            Withdraw article
          </button>
        </template>
      </div>
      <form
        v-if="deciding"
        class="space-y-3 rounded-md border bg-white p-4"
        @submit.prevent="mutate(deciding)"
      >
        <p>{{ deciding === 'publish' ? 'Publish this dentist-approved version to the public library?' : deciding === 'unpublish' ? 'Remove this article from the public library?' : 'Document why this draft needs revision.' }}</p>
        <label
          v-if="deciding === 'reject'"
          class="block"
        >Rejection reason
          <textarea
            v-model="reason"
            required
            minlength="3"
            maxlength="500"
            class="mt-1 block w-full rounded border p-2"
          />
        </label>
        <button
          type="submit"
          :disabled="busy || conflict"
          class="mr-3 rounded bg-teal-800 px-4 py-2 text-white disabled:opacity-50"
        >
          Confirm {{ deciding }}
        </button>
        <button
          type="button"
          class="rounded border px-4 py-2"
          @click="deciding = null"
        >
          Cancel
        </button>
      </form>
      <section
        aria-label="Editorial history"
        class="space-y-2 rounded-md border bg-white p-4"
      >
        <h2 class="text-lg font-semibold">
          Editorial history
        </h2>
        <ol class="space-y-2">
          <li
            v-for="entry in article.history"
            :key="entry.version"
          >
            <span class="capitalize">{{ entry.action }}</span> · Version {{ entry.version }} · {{ entry.date.slice(0, 10) }}
            <p v-if="entry.reason">
              {{ entry.reason }}
            </p>
          </li>
        </ol>
      </section>
    </template>
  </section>
</template>
