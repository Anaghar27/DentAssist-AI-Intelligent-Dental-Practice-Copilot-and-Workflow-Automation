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
          class="flex items-center rounded-sm border-l-2 px-3 py-2 text-sm font-medium"
          :class="isActive(item.to) ? 'border-clay bg-white/[0.15] text-white' : 'border-transparent text-teal-100 hover:bg-white/10'"
          :aria-current="isActive(item.to) ? 'page' : undefined"
          @click="emit('navigate')"
        >
          {{ item.label }}
        </NuxtLink>
        <span
          v-else
          class="flex cursor-not-allowed items-center justify-between rounded-sm px-3 py-2 text-sm text-teal-300"
          aria-disabled="true"
        >
          {{ item.label }}
          <span class="rounded-sm bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-teal-100">
            {{ item.milestone }}
          </span>
        </span>
      </li>
    </ul>
  </nav>
</template>
