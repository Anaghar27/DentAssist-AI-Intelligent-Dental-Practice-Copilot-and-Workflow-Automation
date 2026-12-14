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
  <article class="mx-auto max-w-3xl space-y-8 px-4 pb-16 pt-9 sm:pt-12">
    <NuxtLink
      to="/education"
      class="education-link text-sm underline underline-offset-4"
    >← Education library</NuxtLink>
    <header class="education-intro space-y-4 pb-7">
      <h1 class="education-heading break-words text-4xl leading-tight sm:text-5xl">
        {{ article.content.title }}
      </h1>
      <p class="text-sm">
        Last reviewed {{ article.reviewedAt.slice(0, 10) }}
      </p>
    </header>
    <KnowledgeArticleContent
      :content="article.content"
      :show-summary="article.content.sections[0]?.paragraphs[0] !== article.content.summary"
      class="education-prose leading-relaxed"
    />
    <section
      class="education-sources space-y-3"
      aria-label="Article sources"
    >
      <h2 class="education-heading text-2xl">
        Sources
      </h2>
      <KnowledgeCitations :citations="article.citations" />
    </section>
    <p class="education-note py-4 text-sm leading-relaxed">
      This article is for general education. Speak with a dental professional about your care.
    </p>
  </article>
</template>
