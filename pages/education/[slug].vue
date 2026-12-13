<script setup lang="ts">
import type { PublicArticle } from '#shared/schemas/knowledge'

definePageMeta({ key: route => route.path })
const slug = String(useRoute().params.slug)
const { data } = await useApiGet<PublicArticle>('education-' + slug, '/api/education/' + encodeURIComponent(slug))
if (!data.value?.success) {
  const missing = data.value?.error.code === 'NOT_FOUND' || data.value?.error.code === 'BAD_REQUEST'
  throw createError({ statusCode: missing ? 404 : 503, statusMessage: missing ? 'Article not found' : 'Education library unavailable', fatal: true })
}
const article = data.value.data
useSeoMeta({ title: article.content.title + ' | DentAssist AI', description: article.content.summary })
</script>

<template>
  <article class="mx-auto max-w-3xl space-y-6 px-4 py-10">
    <NuxtLink
      to="/education"
      class="text-teal-800 underline"
    >Education library</NuxtLink>
    <header class="space-y-2">
      <h1 class="break-words text-3xl font-bold">
        {{ article.content.title }}
      </h1>
      <p class="text-sm text-slate-600">
        Last reviewed {{ article.reviewedAt.slice(0, 10) }}
      </p>
    </header>
    <KnowledgeArticleContent :content="article.content" />
    <section
      class="space-y-3"
      aria-label="Article sources"
    >
      <h2 class="text-xl font-semibold">
        Sources
      </h2>
      <KnowledgeCitations :citations="article.citations" />
    </section>
    <p class="rounded-md border bg-slate-50 p-4">
      This article is for general education. Speak with a dental professional about your care.
    </p>
  </article>
</template>
