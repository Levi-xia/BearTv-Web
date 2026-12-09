<template>
  <div class="bear-panel flex items-center justify-center gap-3 p-8 text-ui-muted">
    <span class="h-6 w-6 animate-spin rounded-full border border-white/15 border-t-ui-cyan" />
    <span class="text-sm font-semibold"><slot>加载中...</slot></span>
  </div>
</template>
