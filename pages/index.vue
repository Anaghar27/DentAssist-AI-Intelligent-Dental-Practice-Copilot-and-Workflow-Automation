<script setup lang="ts">
const demo = useRuntimeConfig().public.demoEnabled
useHead({ title: 'DentAssist AI | Synthetic dental practice copilot demo' })
</script>

<template>
  <div class="mx-auto max-w-5xl px-4 pb-14 pt-12 md:pt-16">
    <section class="border-b-2 border-teal-800 pb-9 md:pb-12">
      <h1 class="max-w-4xl text-4xl leading-tight text-slate-900 sm:text-6xl md:text-7xl">
        A workflow copilot for dental practice staff
      </h1>
      <div class="mt-6 grid gap-6 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
        <p class="max-w-2xl text-lg leading-relaxed text-slate-600">
          Explore how a dental practice can prepare clinical notes, review insurance paperwork, and check AI-assisted drafts against their sources.
        </p>
        <NuxtLink
          :to="demo ? '/demo' : '/login'"
          class="inline-flex min-h-12 items-center justify-self-start rounded-sm bg-teal-800 px-5 py-3 text-sm font-semibold text-white hover:bg-teal-900"
        >
          {{ demo ? 'Start Demo' : 'Staff sign in' }}
          <span class="ml-4 text-teal-200" aria-hidden="true">→</span>
        </NuxtLink>
      </div>
    </section>
    <section
      class="grid divide-y divide-slate-200 border-b border-slate-200 md:grid-cols-3 md:divide-x md:divide-y-0"
      aria-label="Project scope"
    >
      <div class="py-6 md:pr-6">
        <h2 class="font-editorial text-2xl text-teal-800">
          Role-based access
        </h2>
        <p class="mt-2 text-sm leading-relaxed text-slate-600">
          Dentists, assistants, administrative staff and practice administrators each see only the
          records their role allows, enforced in the database.
        </p>
      </div>
      <div class="py-6 md:px-6">
        <h2 class="font-editorial text-2xl text-teal-800">
          Human review first
        </h2>
        <p class="mt-2 text-sm leading-relaxed text-slate-600">
          Review drafts against the source and save corrections before approving.
        </p>
      </div>
      <div class="py-6 md:pl-6">
        <h2 class="font-editorial text-2xl text-teal-800">
          Patient education
        </h2>
        <p class="mt-2 text-sm leading-relaxed text-slate-600">
          Browse reviewed oral health articles and follow their references to the source material.
        </p>
        <NuxtLink
          to="/education"
          class="mt-3 inline-block text-sm font-semibold text-teal-800 underline underline-offset-4"
        >Browse the library</NuxtLink>
      </div>
    </section>
    <div class="mt-6 space-y-4">
      <CommonSyntheticDataNotice compact />
      <p
        v-if="demo"
        class="max-w-3xl text-sm leading-relaxed text-slate-600"
      >
        AI processing uses OpenAI when live mode is available. Simulated output is labeled. The website simulates document storage. The local application integrates Amazon S3.
      </p>
    </div>
  </div>
</template>
