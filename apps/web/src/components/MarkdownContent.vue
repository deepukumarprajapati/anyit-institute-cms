<template>
  <div class="md-content" :class="tone" v-html="html" />
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { marked } from 'marked';
import DOMPurify from 'dompurify';

const props = withDefaults(
  defineProps<{
    content: string;
    /** `ai` uses dark-friendly styles inside green bubbles; `default` for cards */
    tone?: 'default' | 'ai' | 'user';
  }>(),
  { tone: 'default' }
);

marked.setOptions({
  gfm: true,
  breaks: true,
});

const html = computed(() => {
  const raw = marked.parse(props.content || '', { async: false }) as string;
  return DOMPurify.sanitize(raw, {
    USE_PROFILES: { html: true },
  });
});
</script>

<style scoped>
.md-content {
  font-size: 14px;
  line-height: 1.55;
  word-break: break-word;
}
.md-content :deep(p) {
  margin: 0 0 0.65em;
}
.md-content :deep(p:last-child) {
  margin-bottom: 0;
}
.md-content :deep(ul),
.md-content :deep(ol) {
  margin: 0.4em 0 0.65em;
  padding-left: 1.35em;
}
.md-content :deep(li) {
  margin: 0.2em 0;
}
.md-content :deep(strong) {
  font-weight: 650;
}
.md-content :deep(h1),
.md-content :deep(h2),
.md-content :deep(h3),
.md-content :deep(h4) {
  margin: 0.85em 0 0.4em;
  line-height: 1.3;
  font-weight: 650;
}
.md-content :deep(h1) { font-size: 1.2em; }
.md-content :deep(h2) { font-size: 1.1em; }
.md-content :deep(h3),
.md-content :deep(h4) { font-size: 1em; }
.md-content :deep(blockquote) {
  margin: 0.5em 0;
  padding: 0.35em 0.75em;
  border-left: 3px solid #d9d9d9;
  color: #595959;
}
.md-content :deep(code) {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.9em;
  padding: 0.1em 0.35em;
  border-radius: 4px;
  background: rgba(0, 0, 0, 0.06);
}
.md-content :deep(pre) {
  margin: 0.5em 0;
  padding: 10px 12px;
  overflow: auto;
  border-radius: 8px;
  background: rgba(0, 0, 0, 0.06);
}
.md-content :deep(pre code) {
  padding: 0;
  background: transparent;
}
.md-content :deep(table) {
  width: 100%;
  border-collapse: collapse;
  margin: 0.65em 0;
  font-size: 12.5px;
  display: block;
  overflow-x: auto;
  max-width: 100%;
}
.md-content :deep(th),
.md-content :deep(td) {
  border: 1px solid #e8e8e8;
  padding: 6px 8px;
  text-align: left;
  vertical-align: top;
}
.md-content :deep(th) {
  background: #fafafa;
  font-weight: 650;
}
.md-content :deep(hr) {
  border: none;
  border-top: 1px solid #f0f0f0;
  margin: 0.85em 0;
}
.md-content :deep(a) {
  color: #0f5c4c;
}

/* Inside AI chat bubble (light gray) */
.md-content.ai :deep(code),
.md-content.ai :deep(pre) {
  background: rgba(0, 0, 0, 0.05);
}
.md-content.ai :deep(th) {
  background: #f0f0f0;
}
.md-content.ai :deep(th),
.md-content.ai :deep(td) {
  border-color: #ddd;
}

/* Inside user bubble (green) — rarely markdown, but keep readable */
.md-content.user,
.md-content.user :deep(a) {
  color: inherit;
}
.md-content.user :deep(code),
.md-content.user :deep(pre) {
  background: rgba(255, 255, 255, 0.15);
}
.md-content.user :deep(th),
.md-content.user :deep(td) {
  border-color: rgba(255, 255, 255, 0.35);
}
.md-content.user :deep(th) {
  background: rgba(255, 255, 255, 0.12);
}
</style>
