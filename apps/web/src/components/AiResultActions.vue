<template>
  <div class="ai-actions" :class="{ compact }">
    <a-button size="small" type="link" :disabled="!hasContent" @click="onCopy">
      <CopyOutlined />
      Copy
    </a-button>
    <a-button
      size="small"
      type="link"
      :disabled="!hasContent"
      :loading="pdfLoading"
      @click="onPdf"
    >
      <DownloadOutlined />
      Download PDF
    </a-button>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { message } from 'ant-design-vue';
import { CopyOutlined, DownloadOutlined } from '@ant-design/icons-vue';
import { copyAiText, downloadAiPdf } from '@/lib/aiExport';

const props = withDefaults(
  defineProps<{
    content: string;
    title?: string;
    filename?: string;
    compact?: boolean;
  }>(),
  {
    title: 'AI Result',
    filename: 'ai-result.pdf',
    compact: false,
  }
);

const pdfLoading = ref(false);
const hasContent = computed(() => Boolean((props.content || '').trim()));

async function onCopy() {
  if (!hasContent.value) return;
  try {
    await copyAiText(props.content);
    message.success('Copied');
  } catch {
    message.error('Could not copy');
  }
}

async function onPdf() {
  if (!hasContent.value || pdfLoading.value) return;
  pdfLoading.value = true;
  try {
    await downloadAiPdf({
      title: props.title,
      markdown: props.content,
      filename: props.filename,
    });
    message.success('PDF downloaded');
  } catch {
    message.error('Could not download PDF');
  } finally {
    pdfLoading.value = false;
  }
}
</script>

<style scoped>
.ai-actions {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
}
.ai-actions.compact :deep(.ant-btn) {
  padding-inline: 6px;
  font-size: 12px;
}
</style>
