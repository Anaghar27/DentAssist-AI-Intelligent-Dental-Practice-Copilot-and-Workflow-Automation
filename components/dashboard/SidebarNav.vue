<script setup lang="ts">
import type { NavItem } from '#shared/permissions'

defineProps<{ items: NavItem[] }>()
const emit = defineEmits<{ navigate: [] }>()
const route = useRoute()

function isActive(to: string) {
  return route.path === to || route.path.startsWith(`${to}/`)
}
</script>

<template>
  <nav aria-label="Staff navigation">
    <ul class="space-y-1">
      <li
        v-for="item in items"
        :key="item.label"
      >
        <NuxtLink
          v-if="item.to"
          :to="item.to"
          class="flex items-center rounded-md px-3 py-2 text-sm font-medium"
          :class="isActive(item.to) ? 'bg-teal-50 text-teal-800' : 'text-slate-700 hover:bg-slate-100'"
          :aria-current="isActive(item.to) ? 'page' : undefined"
          @click="emit('navigate')"
        >
          {{ item.label }}
        </NuxtLink>
        <span
          v-else
          class="flex cursor-not-allowed items-center justify-between rounded-md px-3 py-2 text-sm text-slate-400"
          aria-disabled="true"
        >
          {{ item.label }}
          <span class="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
            {{ item.milestone }}
          </span>
        </span>
      </li>
    </ul>
  </nav>
</template>
