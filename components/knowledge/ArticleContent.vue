<script setup lang="ts">
import type { ArticleContent } from '#shared/schemas/knowledge'

defineProps<{ content: ArticleContent }>()
</script>

<template>
  <div class="space-y-5 break-words">
    <p class="text-lg">
      {{ content.summary }}
    </p>
    <section
      v-for="(section, index) in content.sections"
      :key="index"
      class="space-y-2"
    >
      <h2 class="text-lg font-semibold">
        {{ section.heading }}
      </h2>
      <p
        v-for="(paragraph, pIndex) in section.paragraphs"
        :key="pIndex"
      >
        {{ paragraph }}
      </p>
    </section>
  </div>
</template>
