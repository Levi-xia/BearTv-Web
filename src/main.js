import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'
import { useAccountStore } from '@/stores/accountStore'
import './styles/tailwind.css'

const app = createApp(App)
const pinia = createPinia()

app.use(pinia)
app.use(router)

// 上次登录过的话，挂载前先尝试恢复云端会话（最多等 3 秒），
// 避免先用游客记录渲染一帧再切换；游客模式不阻塞首屏。
useAccountStore(pinia)
  .init()
  .catch(error => console.warn('[account] 初始化失败:', error))
  .finally(() => app.mount('#app'))
