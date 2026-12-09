<template>
  <AppShell @join-room="joinRoomOpen = true">
    <router-view />
  </AppShell>
  <ToastHost />
  <JoinRoomModal :open="joinRoomOpen" @close="joinRoomOpen = false" />
</template>

<script setup>
import { ref } from 'vue'
import AppShell from '@/components/layout/AppShell.vue'
import ToastHost from '@/components/common/ToastHost.vue'
import JoinRoomModal from '@/components/player/JoinRoomModal.vue'

const joinRoomOpen = ref(false)
</script>
