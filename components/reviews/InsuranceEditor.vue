<script setup lang="ts">
import type { InsuranceValues } from '#shared/schemas/insurance'

const model = defineModel<InsuranceValues>({ required: true })
defineProps<{ readonly?: boolean }>()

const fields = [
  ['provider', 'Carrier'], ['planName', 'Plan'], ['memberName', 'Member name'],
  ['memberId', 'Member ID'], ['groupNumber', 'Group number'], ['otherPlanTypeLabel', 'Other plan label'],
  ['effectiveDate', 'Effective date'], ['currency', 'Currency code'], ['waitingPeriod', 'Waiting period'],
] as const
const periods = [{ key: 'start', label: 'Benefit start' }, { key: 'end', label: 'Benefit end' }] as const
const lists = [{ key: 'frequencyLimits', label: 'Frequency limits' }, { key: 'exclusions', label: 'Exclusions' }] as const
const tiers = [{ key: 'inNetwork', label: 'In-network' }, { key: 'outOfNetwork', label: 'Out-of-network' }] as const
const benefits = [
  { key: 'annualMaximumCents', label: 'Annual maximum (cents)' },
  { key: 'individualDeductibleCents', label: 'Individual deductible (cents)' },
  { key: 'familyDeductibleCents', label: 'Family deductible (cents)' },
  { key: 'preventivePct', label: 'Preventive (%)' }, { key: 'basicPct', label: 'Basic (%)' },
  { key: 'majorPct', label: 'Major (%)' }, { key: 'orthodonticPct', label: 'Orthodontic (%)' },
] as const
const input = (event: Event) => (event.target as HTMLInputElement).value
const inputClass = 'rounded border border-slate-300 p-2'
</script>

<template>
  <div class="space-y-4">
    <div class="grid gap-3 sm:grid-cols-2">
      <label
        v-for="[key, label] in fields"
        :key="key"
        class="grid gap-1 text-sm font-medium"
      >
        {{ label }}
        <output v-if="readonly">{{ model[key] ?? 'Not specified' }}</output>
        <input
          v-else
          :class="inputClass"
          :type="key === 'effectiveDate' ? 'date' : 'text'"
          :maxlength="key === 'currency' ? 3 : 300"
          :value="model[key] ?? ''"
          @input="model = { ...model, [key]: input($event) || null }"
        >
      </label>
      <label class="grid gap-1 text-sm font-medium">
        Plan type
        <output v-if="readonly">{{ model.planType ?? 'Not specified' }}</output>
        <select
          v-else
          :class="inputClass"
          :value="model.planType ?? ''"
          @change="model = { ...model, planType: (input($event) || null) as InsuranceValues['planType'] }"
        >
          <option value="">Not specified</option>
          <option
            v-for="type in ['PPO', 'HMO', 'EPO', 'indemnity', 'other']"
            :key="type"
          >{{ type }}</option>
        </select>
      </label>
      <label
        v-for="{ key, label } in periods"
        :key="key"
        class="grid gap-1 text-sm font-medium"
      >
        {{ label }}
        <output v-if="readonly">{{ model.benefitPeriod[key] ?? 'Not specified' }}</output>
        <input
          v-else
          :class="inputClass"
          type="date"
          :value="model.benefitPeriod[key] ?? ''"
          @input="model = { ...model, benefitPeriod: { ...model.benefitPeriod, [key]: input($event) || null } }"
        >
      </label>
    </div>
    <div class="grid gap-4 lg:grid-cols-2">
      <fieldset
        v-for="tier in tiers"
        :key="tier.key"
        class="min-w-0 space-y-2 rounded border border-slate-200 p-3"
      >
        <legend class="px-1 font-semibold">
          {{ tier.label }}
        </legend>
        <label
          v-for="{ key, label } in benefits"
          :key="key"
          class="grid gap-1 text-sm font-medium"
        >
          {{ label }}
          <output v-if="readonly">{{ model[tier.key][key] ?? 'Not specified' }}</output>
          <input
            v-else
            :class="inputClass"
            type="number"
            min="0"
            :max="key.endsWith('Pct') ? 100 : Number.MAX_SAFE_INTEGER"
            :step="key.endsWith('Pct') ? 'any' : 1"
            :value="model[tier.key][key] ?? ''"
            @input="model = { ...model, [tier.key]: { ...model[tier.key], [key]: ($event.target as HTMLInputElement).validity.badInput ? NaN : input($event) === '' ? null : Number(input($event)) } }"
          >
        </label>
      </fieldset>
    </div>
    <fieldset
      v-for="{ key, label } in lists"
      :key="key"
      class="space-y-2 text-sm"
    >
      <legend class="font-semibold">
        {{ label }}
      </legend>
      <p v-if="readonly">
        {{ model[key]?.join('; ') || (model[key] === null ? 'Not specified' : 'Explicitly none') }}
      </p>
      <template v-else>
        <label class="flex items-center gap-2">
          <input
            type="checkbox"
            :checked="model[key] === null"
            @change="model = { ...model, [key]: ($event.target as HTMLInputElement).checked ? null : [] }"
          >
          Not specified
        </label>
        <label
          v-if="model[key] !== null"
          class="grid gap-1"
        >
          {{ label }} (one item per line)
          <textarea
            :class="inputClass"
            :value="model[key].join('\n')"
            @change="model = { ...model, [key]: input($event).split('\n').map(line => line.trim()).filter(Boolean) }"
          />
        </label>
      </template>
    </fieldset>
  </div>
</template>
