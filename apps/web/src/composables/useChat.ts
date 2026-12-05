import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import { io, type Socket } from 'socket.io-client';
import { useAuthStore } from '@/stores/auth';

export type ChatMessage = {
  id: string;
  conversationId: string;
  sender: string;
  senderName: string;
  senderRole: string;
  text: string;
  read: boolean;
  createdAt: string;
};

export type ChatNotification = {
  conversationId: string;
  fromUserId?: string;
  from?: string;
  fromRole?: string;
  text?: string;
  time?: string;
};

type UseChatOptions = {
  onMessage: (msg: ChatMessage) => void;
  onTyping: (data: { conversationId: string; userId: string; name: string }) => void;
  onStopTyping: (data: { conversationId: string; userId: string }) => void;
  onRead: (data: { conversationId: string; readBy: string }) => void;
  onUserOnline?: (data: { userId: string }) => void;
  onUserOffline?: (data: { userId: string }) => void;
  onNotification: (data: ChatNotification) => void;
};

function resolveSocketUrl() {
  const configured = import.meta.env.VITE_SOCKET_URL as string | undefined;
  if (configured) return configured;
  // Same origin — Vite proxies /socket.io to the API in dev
  return window.location.origin;
}

export function useChat(options: UseChatOptions) {
  const auth = useAuthStore();
  const socketRef = shallowRef<Socket | null>(null);
  const connected = ref(false);
  const optionsRef = shallowRef(options);
  optionsRef.value = options;

  function connect() {
    const token = auth.accessToken || localStorage.getItem('accessToken');
    if (!token) return;

    const socket = io(resolveSocketUrl(), {
      auth: { token },
      transports: ['websocket', 'polling'],
      path: '/socket.io',
    });
    socketRef.value = socket;

    socket.on('connect', () => {
      connected.value = true;
    });
    socket.on('disconnect', () => {
      connected.value = false;
    });

    socket.on('chat:message', (msg: ChatMessage) => optionsRef.value.onMessage(msg));
    socket.on('chat:typing', (data: { conversationId: string; userId: string; name: string }) =>
      optionsRef.value.onTyping(data)
    );
    socket.on('chat:stopTyping', (data: { conversationId: string; userId: string }) =>
      optionsRef.value.onStopTyping(data)
    );
    socket.on('chat:read', (data: { conversationId: string; readBy: string }) =>
      optionsRef.value.onRead(data)
    );
    socket.on('user:online', (data: { userId: string }) => optionsRef.value.onUserOnline?.(data));
    socket.on('user:offline', (data: { userId: string }) => optionsRef.value.onUserOffline?.(data));
    socket.on('chat:notification', (data: ChatNotification) =>
      optionsRef.value.onNotification(data)
    );
  }

  onMounted(connect);

  onBeforeUnmount(() => {
    socketRef.value?.disconnect();
    socketRef.value = null;
    connected.value = false;
  });

  function joinConversation(conversationId: string) {
    socketRef.value?.emit('chat:join', { conversationId });
  }

  function sendMessage(
    conversationId: string,
    text: string,
    ack?: (result: { success?: boolean; message?: ChatMessage; error?: string }) => void
  ) {
    socketRef.value?.emit('chat:send', { conversationId, text }, ack);
  }

  function emitTyping(conversationId: string) {
    socketRef.value?.emit('chat:typing', { conversationId });
  }

  function emitStopTyping(conversationId: string) {
    socketRef.value?.emit('chat:stopTyping', { conversationId });
  }

  function markRead(conversationId: string) {
    socketRef.value?.emit('chat:markRead', { conversationId });
  }

  return {
    connected,
    joinConversation,
    sendMessage,
    emitTyping,
    emitStopTyping,
    markRead,
  };
}
