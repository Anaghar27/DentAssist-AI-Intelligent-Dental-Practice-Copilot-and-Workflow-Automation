<script setup lang="ts">
const demo = useRuntimeConfig().public.demoEnabled
useHead({ title: 'DentAssist AI | Synthetic dental practice copilot demo' })
</script>

<template>
  <div class="mx-auto max-w-5xl px-4 py-12 md:py-20">
    <CommonSyntheticDataNotice />
    <h1 class="mt-8 text-3xl font-bold tracking-tight text-slate-900 md:text-5xl">
      A workflow copilot for dental practice staff
    </h1>
    <p class="mt-4 max-w-2xl text-lg text-slate-600">
      DentAssist AI is a portfolio demonstration of how a single dental practice could organize
      clinical documentation and insurance paperwork with human review at every step.
    </p>
    <div class="mt-8 flex flex-wrap gap-3">
      <NuxtLink
        :to="demo ? '/demo' : '/login'"
        class="rounded-md bg-teal-700 px-5 py-3 text-sm font-semibold text-white hover:bg-teal-800"
      >
        {{ demo ? 'Start Demo' : 'Staff sign in' }}
      </NuxtLink>
    </div>

    <p
      v-if="demo"
      class="mt-6 max-w-2xl text-sm text-slate-600"
    >
      AI processing uses real OpenAI when live mode is available. Simulated output is labeled.
      The website simulates document storage for security and cost control. The local application integrates Amazon S3.
    </p>

    <section
      class="mt-16 grid gap-4 md:grid-cols-3"
      aria-label="Project scope"
    >
      <div class="rounded-lg border border-slate-200 bg-white p-5">
        <h2 class="font-semibold text-slate-900">
          Role-based access
        </h2>
        <p class="mt-2 text-sm text-slate-600">
          Dentists, assistants, administrative staff and practice administrators each see only the
          records their role allows, enforced in the database.
        </p>
      </div>
      <div class="rounded-lg border border-slate-200 bg-white p-5">
        <h2 class="font-semibold text-slate-900">
          Human review first
        </h2>
        <p class="mt-2 text-sm text-slate-600">
          Review drafts against the source and save corrections before approving.
        </p>
      </div>
      <div class="rounded-lg border border-slate-200 bg-white p-5">
        <h2 class="font-semibold text-slate-900">
          Fictional data only
        </h2>
        <p class="mt-2 text-sm text-slate-600">
          Every patient, transcript and insurance PDF is fictional. Use this portfolio demo for
          exploration only. Keep real patient information and medical decisions out of the demo.
        </p>
      </div>
    </section>
  </div>
</template>
