<script setup lang="ts">
import { MAX_TRANSCRIPT_CHARACTERS } from '#shared/schemas/clinical'
import type { ClinicalNote } from '#shared/types/clinical'
import bennettConsultation from '../../data/demo/bennett-consultation.txt?raw'

const { profile } = useStaffProfile()

definePageMeta({ layout: 'dashboard', middleware: ['auth', 'clinical'] })
useHead({ title: 'New clinical draft | DentAssist AI' })

const samples = Object.entries(import.meta.glob('../../data/synthetic-transcripts/*.txt', { query: '?raw', import: 'default', eager: true }))
  .map(([path, text]) => ({ name: path.split('/').at(-1)!.replace('.txt', ''), text: String(text) }))
  .sort((a, b) => a.name.localeCompare(b.name))
samples.unshift({ name: 'Maya Bennett (DEMO-P001)', text: bennettConsultation })
const patientId = ref('')
const mode = ref<'paste' | 'upload'>('paste')
const selectedSample = ref('')
const transcript = ref('')
const file = shallowRef<File | null>(null)
const submittedKey = ref('')
const uploadedDocument = ref('')
const processing = ref(false)
const error = ref('')
const phase = ref('')

watch([patientId, file], () => {
  uploadedDocument.value = ''
})
watch([patientId, mode, transcript, file], () => {
  resetAttempt()
})

function resetAttempt() {
  submittedKey.value = ''
  error.value = ''
}

function selectFile(event: Event) {
  file.value = (event.target as HTMLInputElement).files?.[0] ?? null
}

function selectSample() {
  const sample = samples.find(item => item.name === selectedSample.value)
  if (sample) transcript.value = sample.text
}

async function submit() {
  if (processing.value || !patientId.value) return
  error.value = ''
  processing.value = true
  submittedKey.value ||= crypto.randomUUID()
  try {
    let source: { transcript: string } | { documentId: string }
    if (mode.value === 'upload') {
      if (!file.value) throw new Error('Choose a .txt file.')
      phase.value = 'Uploading and verifying source…'
      uploadedDocument.value ||= await uploadTranscript(patientId.value, file.value)
      source = { documentId: uploadedDocument.value }
    }
    else {
      if (!transcript.value.trim()) throw new Error('Enter a transcript or choose a sample.')
      source = { transcript: transcript.value }
    }
    phase.value = 'Generating draft…'
    const note = await clinicalRequest<ClinicalNote>('/api/clinical-notes/generate', {
      patientId: patientId.value, idempotencyKey: submittedKey.value, ...source,
    })
    await navigateTo(`/clinical-notes/${note.id}`)
  }
  catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Generation could not be completed.'
  }
  finally {
    processing.value = false
  }
}
</script>

<template>
  <section class="mx-auto max-w-3xl">
    <NuxtLink
      to="/clinical-notes"
      class="text-sm text-teal-800 underline"
    >
      Clinical notes
    </NuxtLink>
    <h1 class="mt-3 text-2xl font-bold">
      New clinical draft
    </h1>
    <p class="mt-2 text-sm text-slate-600">
      Use a fictional consultation transcript. The draft will require staff review.
    </p>
    <DemoFixtureForm
      v-if="profile?.demo"
      category="clinical"
    />
    <form
      v-else
      class="mt-5 space-y-5 rounded-lg border border-slate-200 bg-white p-4 sm:p-6"
      @submit.prevent="submit"
    >
      <fieldset
        :disabled="processing"
        class="space-y-5"
      >
        <ClinicalPatientSelect
          v-model="patientId"
          label="Patient"
          required
        />
        <fieldset class="flex flex-wrap gap-4 text-sm">
          <legend class="mb-2 font-semibold">
            Transcript source
          </legend>
          <label><input
            v-model="mode"
            type="radio"
            value="paste"
          > Paste text</label>
          <label><input
            v-model="mode"
            type="radio"
            value="upload"
          > Upload TXT</label>
        </fieldset>
        <div
          v-if="mode === 'paste'"
          class="space-y-3"
        >
          <label class="block text-sm font-medium">
            Fictional sample
            <select
              v-model="selectedSample"
              class="ml-2 rounded border border-slate-300 p-1"
              @change="selectSample"
            >
              <option value="">Choose a sample</option>
              <option
                v-for="sample in samples"
                :key="sample.name"
              >
                {{ sample.name }}
              </option>
            </select>
          </label>
          <label class="block text-sm font-medium">
            Transcript
            <textarea
              v-model="transcript"
              :maxlength="MAX_TRANSCRIPT_CHARACTERS"
              rows="9"
              required
              class="mt-1 block w-full rounded border border-slate-300 p-3"
            />
          </label>
          <p class="text-sm text-slate-600">
            {{ transcript.length.toLocaleString() }} / {{ MAX_TRANSCRIPT_CHARACTERS.toLocaleString() }}
          </p>
        </div>
        <label
          v-else
          class="block text-sm font-medium"
        >
          Transcript TXT file
          <input
            type="file"
            accept=".txt,text/plain"
            class="mt-2 block w-full"
            @change="selectFile"
          >
          <span class="mt-1 block text-slate-600">UTF-8, up to 1 MB and 20,000 characters.</span>
        </label>
      </fieldset>
      <CommonStatusMessage
        v-if="error"
        kind="error"
        title="Could not create a draft"
        :message="error"
      />
      <div class="flex flex-wrap gap-3">
        <button
          type="submit"
          :disabled="processing"
          class="rounded-md bg-teal-700 px-4 py-2 font-semibold text-white disabled:opacity-50"
        >
          Generate draft
        </button>
        <button
          v-if="error && submittedKey"
          type="button"
          class="rounded-md border border-slate-300 px-3 text-sm"
          @click="resetAttempt"
        >
          Start a new attempt
        </button>
      </div>
      <p
        v-if="processing"
        role="status"
        class="text-sm text-slate-700"
      >
        {{ phase }}
      </p>
    </form>
  </section>
</template>
