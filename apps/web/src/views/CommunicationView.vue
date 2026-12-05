<template>
  <div class="comm">
    <div class="page-header">
      <div>
        <h1>Communication</h1>
        <p>Chat with teachers, staff, and admins.</p>
      </div>
    </div>

    <div class="comm-grid">
      <!-- Conversation list -->
      <a-card class="list-card" :bordered="true">
        <a-input
          v-model:value="search"
          allow-clear
          placeholder="Search conversations..."
          style="margin-bottom: 12px"
        >
          <template #prefix>
            <SearchOutlined />
          </template>
        </a-input>

        <div class="list-scroll">
          <div v-if="loading" class="skeleton-wrap">
            <div v-for="i in 3" :key="i" class="skeleton-row">
              <a-skeleton-avatar active :size="40" />
              <a-skeleton active :paragraph="{ rows: 1 }" :title="{ width: '70%' }" />
            </div>
          </div>
          <a-empty v-else-if="filtered.length === 0" description="No conversations yet." />
          <button
            v-for="conv in filtered"
            :key="conv.id"
            type="button"
            class="conv-row"
            :class="{ active: activeId === conv.id }"
            @click="handleSelectConversation(conv.id)"
          >
            <a-avatar class="avatar" :style="{ backgroundColor: '#0f5c4c' }">
              {{ initials(conv.name) }}
            </a-avatar>
            <div class="conv-meta">
              <div class="conv-top">
                <span class="name">{{ conv.name }}</span>
                <span class="time">{{ conv.time }}</span>
              </div>
              <div class="conv-bottom">
                <span class="preview">{{ conv.lastMessage || conv.subtitle || roleLabel(conv.role) }}</span>
                <a-badge v-if="getUnread(conv) > 0" :count="getUnread(conv)" />
              </div>
            </div>
          </button>
        </div>
      </a-card>

      <!-- Chat pane -->
      <a-card class="chat-card" :bordered="true">
        <div v-if="!active" class="chat-empty">
          <MessageOutlined style="font-size: 40px; opacity: 0.3" />
          <p>Select a conversation to start messaging.</p>
        </div>
        <template v-else>
          <div class="chat-header">
            <a-avatar :style="{ backgroundColor: '#0f5c4c' }">{{ initials(active.name) }}</a-avatar>
            <div>
              <div class="chat-title">{{ active.name }}</div>
              <div class="chat-sub">{{ active.subtitle || roleLabel(active.role) }}</div>
            </div>
          </div>

          <div ref="messagesEl" class="messages">
            <div
              v-for="msg in active.messages"
              :key="msg.id"
              class="bubble-row"
              :class="msg.sender === 'me' ? 'mine' : 'theirs'"
            >
              <div class="bubble" :class="msg.sender === 'me' ? 'mine' : 'theirs'">
                <p>{{ msg.text }}</p>
                <div class="meta">
                  <span>{{ msg.time }}</span>
                  <CheckOutlined v-if="msg.sender === 'me' && !msg.read" class="tick" />
                  <CheckCircleOutlined v-else-if="msg.sender === 'me' && msg.read" class="tick" />
                </div>
              </div>
            </div>
            <div v-if="activeId && typingMap[activeId]" class="typing">
              {{ active.name.split(' ')[0] }} is typing…
            </div>
          </div>

          <div class="composer">
            <a-textarea
              :value="newMessage"
              :rows="1"
              :auto-size="{ minRows: 1, maxRows: 3 }"
              placeholder="Type a message..."
              @update:value="onComposerUpdate"
              @keydown="handleKeyDown"
            />
            <a-button type="primary" :disabled="!newMessage.trim()" @click="handleSend">
              <template #icon><SendOutlined /></template>
            </a-button>
          </div>
        </template>
      </a-card>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { message as antMessage } from 'ant-design-vue';
import {
  CheckCircleOutlined,
  CheckOutlined,
  MessageOutlined,
  SearchOutlined,
  SendOutlined,
} from '@ant-design/icons-vue';
import api from '@/lib/api';
import { useAuthStore } from '@/stores/auth';
import { useChat, type ChatMessage, type ChatNotification } from '@/composables/useChat';

type UiMessage = {
  id: string;
  text: string;
  sender: 'me' | 'them';
  time: string;
  read: boolean;
};

type Conversation = {
  id: string;
  name: string;
  role: string;
  subtitle: string;
  avatar: string;
  lastMessage: string;
  time: string;
  unread: number;
  messages: UiMessage[];
  targetUserId: string;
  targetRole: string;
};

const auth = useAuthStore();

const conversations = ref<Conversation[]>([]);
const activeId = ref<string | null>(null);
const search = ref('');
const newMessage = ref('');
const loading = ref(true);
const typingMap = ref<Record<string, boolean>>({});
const unreadMap = ref<Record<string, number>>({});
const messagesEl = ref<HTMLElement | null>(null);
let typingTimer: ReturnType<typeof setTimeout> | null = null;

const active = computed(() => conversations.value.find((c) => c.id === activeId.value) ?? null);
const filtered = computed(() =>
  conversations.value.filter((c) => c.name.toLowerCase().includes(search.value.toLowerCase()))
);

function formatTime(dateStr: string) {
  try {
    return new Date(dateStr).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return dateStr;
  }
}

function roleLabel(role: string) {
  if (!role) return '';
  return role
    .split('_')
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(' ');
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

function getUnread(conv: Conversation) {
  return unreadMap.value[conv.id] ?? conv.unread;
}

const { joinConversation, sendMessage, emitTyping, emitStopTyping, markRead } = useChat({
  onMessage: (msg: ChatMessage) => {
    conversations.value = conversations.value.map((conv) => {
      if (conv.id !== msg.conversationId) return conv;
      const isMe = msg.sender === auth.user?.id;
      if (isMe) {
        return { ...conv, lastMessage: msg.text, time: formatTime(msg.createdAt) };
      }
      if (conv.messages.some((m) => m.id === msg.id)) return conv;
      return {
        ...conv,
        messages: [
          ...conv.messages,
          {
            id: msg.id,
            text: msg.text,
            sender: 'them' as const,
            time: formatTime(msg.createdAt),
            read: msg.read,
          },
        ],
        lastMessage: msg.text,
        time: formatTime(msg.createdAt),
        unread: activeId.value !== conv.id ? (conv.unread || 0) + 1 : conv.unread,
      };
    });
  },
  onTyping: ({ conversationId }) => {
    typingMap.value = { ...typingMap.value, [conversationId]: true };
  },
  onStopTyping: ({ conversationId }) => {
    typingMap.value = { ...typingMap.value, [conversationId]: false };
  },
  onRead: ({ conversationId }) => {
    conversations.value = conversations.value.map((conv) =>
      conv.id === conversationId
        ? { ...conv, messages: conv.messages.map((m) => ({ ...m, read: true })) }
        : conv
    );
  },
  onNotification: ({ conversationId, fromUserId, text, time }: ChatNotification) => {
    if (activeId.value === conversationId) return;
    const preview = text || '';
    const previewTime = time ? formatTime(time) : '';

    conversations.value = (() => {
      const byConvId = conversations.value.findIndex((c) => c.id === conversationId);
      if (byConvId !== -1) {
        return conversations.value.map((c, i) =>
          i === byConvId
            ? {
                ...c,
                unread: (c.unread || 0) + 1,
                lastMessage: preview || c.lastMessage,
                time: previewTime || c.time,
              }
            : c
        );
      }
      if (fromUserId) {
        const byUserId = conversations.value.findIndex(
          (c) => c.targetUserId === fromUserId && c.id === c.targetUserId
        );
        if (byUserId !== -1) {
          return conversations.value.map((c, i) =>
            i === byUserId
              ? {
                  ...c,
                  id: conversationId,
                  unread: (c.unread || 0) + 1,
                  lastMessage: preview || c.lastMessage,
                  time: previewTime || c.time,
                }
              : c
          );
        }
      }
      return conversations.value;
    })();

    unreadMap.value = {
      ...unreadMap.value,
      [conversationId]: (unreadMap.value[conversationId] || 0) + 1,
    };
  },
});

async function scrollToBottom() {
  await nextTick();
  if (messagesEl.value) {
    messagesEl.value.scrollTop = messagesEl.value.scrollHeight;
  }
}

watch(
  () => active.value?.messages.length,
  () => {
    void scrollToBottom();
  }
);

async function loadMessages(convId: string) {
  try {
    const { data } = await api.get(`/chat/conversations/${convId}/messages`);
    const msgs: UiMessage[] = (data.data?.messages || []).map((m: Record<string, unknown>) => ({
      id: String(m._id || m.id),
      text: String(m.text || m.content || ''),
      sender: String(m.sender) === auth.user?.id ? ('me' as const) : ('them' as const),
      time: formatTime(String(m.createdAt || '')),
      read: (m.read as boolean) ?? true,
    }));
    conversations.value = conversations.value.map((c) =>
      c.id === convId ? { ...c, messages: msgs, unread: 0 } : c
    );
    joinConversation(convId);
    markRead(convId);
    unreadMap.value = { ...unreadMap.value, [convId]: 0 };
  } catch (err) {
    console.error('[Chat] loadMessages failed:', err);
  }
}

watch(activeId, async (id) => {
  if (!id) return;
  const conv = conversations.value.find((c) => c.id === id);
  if (!conv) return;

  const isRealConvId = conv.id !== conv.targetUserId;
  if (isRealConvId) {
    await loadMessages(conv.id);
    return;
  }

  try {
    const { data } = await api.post('/chat/conversations', {
      targetUserId: conv.targetUserId,
      targetRole: conv.targetRole,
    });
    const serverConvId = String(
      data.data?.conversationId || data.data?.conversation?._id || conv.id
    );
    if (serverConvId !== conv.id) {
      conversations.value = conversations.value.map((c) =>
        c.id === conv.id ? { ...c, id: serverConvId } : c
      );
      activeId.value = serverConvId;
      return;
    }
    await loadMessages(serverConvId);
  } catch {
    await loadMessages(conv.id);
  }
});

onMounted(async () => {
  try {
    const [{ data: contactsRes }, { data: unreadRes }] = await Promise.all([
      api.get('/chat/contacts'),
      api.get('/chat/unread').catch(() => ({ data: { data: { unread: [] } } })),
    ]);

    const contacts = contactsRes.data?.contacts || [];
    conversations.value = contacts.map((c: Record<string, unknown>) => {
      const userId = String(c.id || c._id);
      return {
        id: String(c.conversationId || userId),
        name: String(c.name || c.contactName || 'Unknown'),
        role: String(c.role || c.contactRole || ''),
        subtitle: String(c.subtitle || ''),
        avatar: String(c.avatar || ''),
        lastMessage: String(c.lastMessage || ''),
        time: c.time ? formatTime(String(c.time)) : '',
        unread: Number(c.unread || 0),
        messages: [],
        targetUserId: userId,
        targetRole: String(c.role || c.targetRole || ''),
      };
    });

    if (conversations.value.length > 0) {
      activeId.value = conversations.value[0].id;
    }

    const map: Record<string, number> = {};
    for (const u of unreadRes.data?.unread || []) {
      if (u.conversationId) map[String(u.conversationId)] = Number(u.count);
    }
    unreadMap.value = map;
  } catch {
    antMessage.error('Failed to load contacts.');
  } finally {
    loading.value = false;
  }
});

function handleSelectConversation(id: string) {
  activeId.value = id;
  unreadMap.value = { ...unreadMap.value, [id]: 0 };
  conversations.value = conversations.value.map((c) =>
    c.id === id ? { ...c, unread: 0 } : c
  );
}

function handleSend() {
  if (!newMessage.value.trim() || !activeId.value) return;
  const text = newMessage.value.trim();
  const convId = activeId.value;
  newMessage.value = '';

  const optimistic: UiMessage = {
    id: `opt-${Date.now()}`,
    text,
    sender: 'me',
    time: formatTime(new Date().toISOString()),
    read: false,
  };
  conversations.value = conversations.value.map((c) =>
    c.id === convId
      ? { ...c, messages: [...c.messages, optimistic], lastMessage: text }
      : c
  );

  sendMessage(convId, text, (ack) => {
    if (ack?.success && ack.message) {
      const confirmed: UiMessage = {
        id: ack.message.id,
        text: ack.message.text,
        sender: 'me',
        time: formatTime(String(ack.message.createdAt)),
        read: false,
      };
      conversations.value = conversations.value.map((c) => {
        if (c.id !== convId) return c;
        return {
          ...c,
          messages: c.messages.map((m) => (m.id === optimistic.id ? confirmed : m)),
        };
      });
    }
  });
}

function onComposerUpdate(val: string) {
  newMessage.value = val;
  if (!activeId.value) return;
  emitTyping(activeId.value);
  if (typingTimer) clearTimeout(typingTimer);
  typingTimer = setTimeout(() => {
    if (activeId.value) emitStopTyping(activeId.value);
  }, 1000);
}

function handleKeyDown(e: KeyboardEvent) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    handleSend();
  }
}
</script>

<style scoped>
.comm-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 16px;
  height: calc(100vh - 220px);
  min-height: 500px;
}
@media (min-width: 992px) {
  .comm-grid {
    grid-template-columns: 1fr 2fr;
  }
}
.list-card,
.chat-card {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  height: 100%;
}
.list-card :deep(.ant-card-body),
.chat-card :deep(.ant-card-body) {
  display: flex;
  flex-direction: column;
  height: 100%;
  padding: 16px;
}
.list-scroll {
  flex: 1;
  overflow: auto;
  margin: 0 -16px;
}
.skeleton-wrap {
  padding: 12px 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.skeleton-row {
  display: flex;
  gap: 12px;
  align-items: center;
}
.conv-row {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  border: none;
  border-bottom: 1px solid #f0f0f0;
  background: transparent;
  text-align: left;
  cursor: pointer;
  transition: background 0.15s;
}
.conv-row:hover {
  background: #fafafa;
}
.conv-row.active {
  background: #f0f7f5;
  border-left: 3px solid #0f5c4c;
}
.avatar {
  flex-shrink: 0;
}
.conv-meta {
  flex: 1;
  min-width: 0;
}
.conv-top,
.conv-bottom {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.name {
  font-size: 14px;
  font-weight: 600;
  color: #1f1f1f;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.time {
  font-size: 10px;
  color: #8c8c8c;
  flex-shrink: 0;
}
.preview {
  font-size: 12px;
  color: #8c8c8c;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.chat-empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  color: #8c8c8c;
  gap: 8px;
}
.chat-header {
  display: flex;
  align-items: center;
  gap: 12px;
  padding-bottom: 12px;
  border-bottom: 1px solid #f0f0f0;
  flex-shrink: 0;
}
.chat-title {
  font-weight: 600;
  font-size: 14px;
}
.chat-sub {
  font-size: 12px;
  color: #8c8c8c;
}
.messages {
  flex: 1;
  overflow: auto;
  padding: 16px 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.bubble-row {
  display: flex;
}
.bubble-row.mine {
  justify-content: flex-end;
}
.bubble-row.theirs {
  justify-content: flex-start;
}
.bubble {
  max-width: 75%;
  padding: 10px 14px;
  border-radius: 16px;
  font-size: 14px;
}
.bubble.mine {
  background: #0f5c4c;
  color: #fff;
  border-bottom-right-radius: 4px;
}
.bubble.theirs {
  background: #f5f5f5;
  color: #1f1f1f;
  border-bottom-left-radius: 4px;
}
.bubble p {
  margin: 0;
  white-space: pre-wrap;
  word-break: break-word;
}
.meta {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 4px;
  margin-top: 4px;
  font-size: 10px;
  opacity: 0.75;
}
.tick {
  font-size: 11px;
}
.typing {
  font-size: 12px;
  font-style: italic;
  color: #8c8c8c;
  padding: 4px 8px;
}
.composer {
  display: flex;
  align-items: flex-end;
  gap: 8px;
  padding-top: 12px;
  border-top: 1px solid #f0f0f0;
  flex-shrink: 0;
}
.composer :deep(textarea) {
  resize: none;
}
</style>
