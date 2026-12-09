<template>
  <BearModal :open="open" :title="title" @close="$emit('close')">
    <div class="space-y-4">
      <p class="text-sm leading-6 text-brown-soft">
        BearTV 会在本地保存搜索历史、观看历史、播放进度、弹幕 Host、源设置等数据，全部仅在当前浏览器保存。
      </p>
      <div class="flex justify-end">
        <BearButton @click="$emit('close')">知道了</BearButton>
      </div>
    </div>
  </BearModal>
</template>

<script setup>
import BearModal from '@/components/common/BearModal.vue'
import BearButton from '@/components/common/BearButton.vue'

defineProps({
  open: { type: Boolean, default: false },
  title: { type: String, default: '免责声明' },
})

defineEmits(['close'])
</script>
