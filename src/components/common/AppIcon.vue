<template>
  <svg
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.9"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <g v-if="name === 'menu'">
      <path d="M4 7h16M4 12h16M4 17h16" />
    </g>
    <g v-else-if="name === 'user'">
      <circle cx="12" cy="8" r="3.2" />
      <path d="M5.5 19c.8-3.1 3.1-4.8 6.5-4.8s5.7 1.7 6.5 4.8" />
    </g>
    <g v-else-if="name === 'history'">
      <path d="M4.8 8.2A8 8 0 1 1 4 12" />
      <path d="M4 5v4h4M12 8v4l2.8 1.7" />
    </g>
    <g v-else-if="name === 'link'">
      <path d="m9.4 14.6 5.2-5.2" />
      <path d="M7.2 17.1 5.5 18.8a3.5 3.5 0 0 1-5-5l3-3a3.5 3.5 0 0 1 5 0" transform="translate(2 -1)" />
      <path d="m14.8 7.9 1.7-1.7a3.5 3.5 0 0 1 5 5l-3 3a3.5 3.5 0 0 1-5 0" transform="translate(-2 1)" />
    </g>
    <g v-else-if="name === 'settings'">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2h-4V21a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L4.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9A1.7 1.7 0 0 0 3 14H2.8v-4H3a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L4.2 7 7 4.2l.1.1A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.6v-.2h4V3a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2v4H21a1.7 1.7 0 0 0-1.6 1Z" />
    </g>
    <g v-else-if="name === 'search'">
      <circle cx="10.8" cy="10.8" r="6.3" />
      <path d="m15.5 15.5 4.3 4.3" />
    </g>
    <g v-else-if="name === 'chevron-right'">
      <path d="m9 6 6 6-6 6" />
    </g>
    <g v-else-if="name === 'close'">
      <path d="m6 6 12 12M18 6 6 18" />
    </g>
    <g v-else-if="name === 'play'">
      <path d="m9 6 9 6-9 6Z" fill="currentColor" stroke="none" />
    </g>
    <g v-else-if="name === 'film'">
      <rect x="3" y="5" width="18" height="14" rx="3" />
      <path d="M8 5v14M16 5v14M3 9h5M16 9h5M3 15h5M16 15h5" />
    </g>
    <g v-else-if="name === 'cloud'">
      <path d="M7.5 18h10a3.5 3.5 0 0 0 .5-6.96A5.8 5.8 0 0 0 6.8 9.7 4.2 4.2 0 0 0 7.5 18Z" />
    </g>
    <g v-else-if="name === 'upload'">
      <path d="M12 16V4M7.5 8.5 12 4l4.5 4.5M5 14v5h14v-5" />
    </g>
    <g v-else-if="name === 'trash'">
      <path d="M4 7h16M10 11v6M14 11v6M5 7l1 13h12l1-13M9 7V4h6v3" />
    </g>
  </svg>
</template>

<script setup>
defineProps({
  name: { type: String, required: true },
  size: { type: [Number, String], default: 20 },
})
</script>
