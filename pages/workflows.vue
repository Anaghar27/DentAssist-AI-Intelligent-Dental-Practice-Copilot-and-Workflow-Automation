<script setup lang="ts">
definePageMeta({ layout: 'dashboard', middleware: 'auth' })
useHead({ title: 'Workflows | DentAssist AI' })
</script>

<template>
  <ReviewsWorkflowDirectory />
</template>
