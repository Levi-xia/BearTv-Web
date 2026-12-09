<template>
  <div>
    <button
      class="inline-flex h-11 min-w-11 items-center justify-center gap-2 rounded-ui border border-white/[0.10] bg-white/[0.055] px-3 text-sm font-semibold text-ui-text transition hover:border-ui-accent/[0.35] hover:bg-white/[0.085] sm:px-4"
      type="button"
      aria-label="打开功能菜单"
      :aria-expanded="open"
      aria-controls="home-action-drawer"
      @click="open = true"
    >
      <AppIcon name="menu" :size="19" />
      <span class="hidden sm:inline">菜单</span>
    </button>

    <Teleport to="body">
      <div v-if="open" class="fixed inset-0 z-[85]" @keydown.esc="close">
        <button
          class="absolute inset-0 h-full w-full cursor-default bg-black/65 backdrop-blur-[2px]"
          type="button"
          aria-label="关闭功能菜单"
          tabindex="-1"
          @click="close"
        />

        <aside
          id="home-action-drawer"
          ref="drawerRef"
          class="bear-panel bear-scrollbar absolute right-2 top-2 flex max-h-[calc(100vh-1rem)] w-[calc(100vw-1rem)] max-w-[23rem] flex-col overflow-hidden p-0 sm:right-4 sm:top-4 sm:max-h-[calc(100vh-2rem)]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="home-action-drawer-title"
          tabindex="-1"
        >
          <header class="flex items-center justify-between border-b border-white/[0.08] px-4 py-3.5">
            <div>
              <p class="text-[11px] font-semibold tracking-[0.16em] text-ui-muted">TOOLS</p>
              <h2 id="home-action-drawer-title" class="mt-0.5 text-lg font-extrabold text-ui-text">功能菜单</h2>
            </div>
            <button
              class="flex h-9 w-9 items-center justify-center rounded-full text-ui-muted transition hover:bg-white/[0.075] hover:text-ui-text"
              type="button"
              aria-label="关闭功能菜单"
              @click="close"
            >
              <AppIcon name="close" :size="19" />
            </button>
          </header>

          <div class="space-y-2.5 overflow-auto p-3.5">
            <button
              v-for="action in actions"
              :key="action.id"
              class="group flex w-full items-center gap-3 rounded-card border border-white/[0.08] bg-white/[0.035] p-3 text-left transition hover:border-ui-accent/25 hover:bg-white/[0.07]"
              type="button"
              @click="selectAction(action.id)"
            >
              <span class="flex h-11 w-11 shrink-0 items-center justify-center rounded-ui bg-ui-accent/[0.12] text-sm font-extrabold uppercase text-ui-accent" aria-hidden="true">
                <span v-if="action.avatarText">{{ action.avatarText }}</span>
                <AppIcon v-else :name="action.icon" :size="20" />
              </span>
              <span class="min-w-0 flex-1">
                <span class="flex items-center gap-2 text-sm font-bold text-ui-text">
                  {{ action.label }}
                  <span v-if="action.badge" class="rounded-full bg-ui-accent/[0.14] px-2 py-0.5 text-[10px] font-semibold text-ui-accent">
                    {{ action.badge }}
                  </span>
                </span>
                <span class="mt-1 block text-xs font-medium leading-relaxed text-ui-muted">
                  {{ action.description }}
                </span>
              </span>
              <AppIcon name="chevron-right" :size="18" class="text-ui-muted transition group-hover:translate-x-0.5 group-hover:text-ui-text" />
            </button>
          </div>
        </aside>
      </div>
    </Teleport>
  </div>
</template>

<script setup>
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import AppIcon from '@/components/common/AppIcon.vue'
import { useAccountStore } from '@/stores/accountStore'

const props = defineProps({
  historyCount: { type: Number, default: 0 },
})

const emit = defineEmits(['settings', 'history', 'account', 'join-room'])

const accountStore = useAccountStore()

const open = ref(false)
const drawerRef = ref(null)
let previousBodyOverflow = ''

const accountAction = computed(() => {
  if (accountStore.isAuthed) {
    return {
      id: 'account',
      icon: 'user',
      avatarText: (accountStore.displayName || '?').slice(0, 1).toUpperCase(),
      label: accountStore.displayName,
      description: '已登录 · 观看记录与播放进度同步到云端',
      badge: accountStore.isAdmin ? '管理员' : '已登录',
    }
  }
  return {
    id: 'account',
    icon: 'user',
    avatarText: '',
    label: '登录',
    // 不可用时也保留入口，点开能看到具体原因
    description: !accountStore.backendChecked
      ? '正在检测云端账号服务...'
      : accountStore.accountReady
        ? '登录后可跨设备同步观看记录与播放进度'
        : '云端账号暂不可用，点击查看原因',
    badge: '',
  }
})

const actions = computed(() => [
  ...(accountAction.value ? [accountAction.value] : []),
  {
    id: 'history',
    icon: 'history',
    label: '观看历史',
    description: '继续上次播放的影片和剧集',
    badge: props.historyCount ? String(props.historyCount) : '',
  },
  {
    id: 'join-room',
    icon: 'link',
    label: '加入房间',
    description: '输入房间链接或令牌，加入一起观看',
    badge: '',
  },
  {
    id: 'settings',
    icon: 'settings',
    label: '设置',
    description: '管理数据源、自定义 API 和弹幕 Host',
  },
])

watch(open, async value => {
  if (value) {
    previousBodyOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    await nextTick()
    drawerRef.value?.focus()
    return
  }
  document.body.style.overflow = previousBodyOverflow
})

onUnmounted(() => {
  if (open.value) {
    document.body.style.overflow = previousBodyOverflow
  }
})

function close() {
  open.value = false
}

function selectAction(id) {
  close()
  emit(id)
}
</script>
