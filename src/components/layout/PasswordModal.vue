<template>
  <BearModal :open="open" title="输入密码" :closeable="!required" @close="$emit('close')">
    <div class="space-y-4">
      <p class="text-sm leading-6 text-brown-soft">
        当前站点已启用密码保护。请输入部署时设置的密码以继续使用搜索与代理能力。
      </p>
      <p v-if="required" class="text-sm font-bold text-[#c47d2c]">
        🐻 密码验证通过前，无法关闭此窗口或使用搜索/播放功能。
      </p>
      <input
        v-model="value"
        type="password"
        class="h-12 w-full rounded-full border-4 border-[#c47d2c] bg-white/85 px-5 text-base font-bold text-brown outline-none"
        placeholder="请输入密码"
        @keyup.enter="submit"
      />
      <p v-if="error" class="text-sm font-bold text-[#b84f4f]">{{ error }}</p>
      <div class="flex justify-end gap-3">
        <BearButton v-if="!required" variant="soft" @click="$emit('close')">关闭</BearButton>
        <BearButton @click="submit">验证</BearButton>
      </div>
    </div>
  </BearModal>
</template>

<script setup>
import { ref } from 'vue'
import BearModal from '@/components/common/BearModal.vue'
import BearButton from '@/components/common/BearButton.vue'

const value = ref('')

const props = defineProps({
  open: { type: Boolean, default: false },
  error: { type: String, default: '' },
  // 强门禁模式：验证通过前不允许关闭弹窗（点击关闭按钮/背景/ESC 均无效）
  required: { type: Boolean, default: false },
})

const emit = defineEmits(['close', 'submit'])

function submit() {
  emit('submit', value.value)
}
</script>
