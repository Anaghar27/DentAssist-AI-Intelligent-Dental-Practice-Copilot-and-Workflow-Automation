<script setup lang="ts">
definePageMeta({ layout: 'dashboard', middleware: 'auth' })
useHead({ title: 'Review queue | DentAssist AI' })
</script>

<template>
  <ReviewsWorkflowDirectory pending />
</template>
