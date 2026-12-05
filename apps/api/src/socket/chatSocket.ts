import jwt from 'jsonwebtoken';
import { Server, Socket } from 'socket.io';
import { env } from '../config/env';
import { Conversation } from '../models/Conversation';
import { Message } from '../models/Message';
import { Role } from '../models/Role';
import { User } from '../models/User';
import { notDeleted } from '../models/base';

type AccessPayload = {
  sub: string;
  instituteId: string;
  roleId: string;
  type: 'access';
};

type AuthedSocket = Socket & {
  userId: string;
  instituteId: string;
  roleId: string;
  userName: string;
  roleKey: string;
};

/** userId → set of socket ids */
const onlineUsers = new Map<string, Set<string>>();

export function registerChatSocket(io: Server) {
  io.use(async (socket, next) => {
    try {
      const token =
        (socket.handshake.auth as { token?: string })?.token ||
        (socket.handshake.query?.token as string | undefined);
      if (!token) return next(new Error('Authentication required'));

      const payload = jwt.verify(token, env.jwtAccessSecret) as AccessPayload;
      if (payload.type !== 'access') return next(new Error('Invalid token type'));

      const user = await User.findOne({
        _id: payload.sub,
        instituteId: payload.instituteId,
        isActive: true,
        ...notDeleted(),
      }).select('name roleId instituteId');
      if (!user) return next(new Error('User not found or inactive'));

      const role = await Role.findOne({ _id: user.roleId, ...notDeleted() }).select('key permissions');
      if (!role) return next(new Error('Role missing'));

      const perms = role.permissions as string[];
      if (!perms.includes('*') && !perms.includes('communication.view')) {
        return next(new Error('Insufficient permissions'));
      }

      const s = socket as AuthedSocket;
      s.userId = String(user._id);
      s.instituteId = String(user.instituteId);
      s.roleId = String(user.roleId);
      s.userName = user.name;
      s.roleKey = role.key;
      next();
    } catch {
      next(new Error('Invalid token'));
    }
  });

  io.on('connection', (rawSocket) => {
    const socket = rawSocket as AuthedSocket;
    const userId = socket.userId;
    const instituteId = socket.instituteId;

    console.log(`[Chat] Connected: ${socket.userName} — socket ${socket.id}`);

    if (!onlineUsers.has(userId)) onlineUsers.set(userId, new Set());
    onlineUsers.get(userId)!.add(socket.id);

    socket.join(`institute:${instituteId}`);
    socket.join(`user:${userId}`);
    io.to(`institute:${instituteId}`).emit('user:online', { userId });

    socket.on('chat:join', async ({ conversationId }: { conversationId: string }) => {
      try {
        const conv = await Conversation.findOne({
          _id: conversationId,
          instituteId,
          'participants.userId': userId,
        });
        if (!conv) {
          socket.emit('error', { message: 'Conversation not found' });
          return;
        }
        socket.join(`conv:${conversationId}`);
        socket.emit('chat:joined', { conversationId });
      } catch (err) {
        socket.emit('error', { message: err instanceof Error ? err.message : 'Join failed' });
      }
    });

    socket.on('chat:leave', ({ conversationId }: { conversationId: string }) => {
      socket.leave(`conv:${conversationId}`);
    });

    socket.on(
      'chat:send',
      async (
        { conversationId, text }: { conversationId: string; text: string },
        ack?: (result: { success: boolean; message?: unknown; error?: string }) => void
      ) => {
        try {
          const trimmed = (text || '').trim();
          if (!trimmed) {
            ack?.({ success: false, error: 'Empty message' });
            return;
          }

          const conversation = await Conversation.findOne({
            _id: conversationId,
            instituteId,
            'participants.userId': userId,
          });
          if (!conversation) {
            ack?.({ success: false, error: 'Conversation not found' });
            return;
          }

          const message = await Message.create({
            conversation: conversationId,
            sender: userId,
            senderRole: socket.roleKey,
            senderName: socket.userName,
            text: trimmed,
            instituteId,
          });

          const otherParticipant = conversation.participants.find(
            (p) => String(p.userId) !== userId
          );
          const otherIndex = conversation.participants.findIndex(
            (p) => String(p.userId) !== userId
          );

          const updateQuery: Record<string, unknown> = {
            $set: {
              lastMessage: trimmed,
              lastMessageAt: new Date(),
              lastSenderId: userId,
            },
          };

          const otherIsOnline =
            otherParticipant && onlineUsers.has(String(otherParticipant.userId));
          if (otherParticipant && !otherIsOnline && otherIndex >= 0) {
            updateQuery.$inc = { [`participants.${otherIndex}.unread`]: 1 };
          }

          await Conversation.updateOne({ _id: conversationId }, updateQuery);

          const createdAt =
            (message as { createdAt?: Date }).createdAt ?? new Date();
          const payload = {
            id: String(message._id),
            conversationId,
            sender: userId,
            senderRole: socket.roleKey,
            senderName: socket.userName,
            text: trimmed,
            read: false,
            createdAt,
          };

          io.to(`conv:${conversationId}`).emit('chat:message', payload);

          if (otherParticipant) {
            io.to(`user:${String(otherParticipant.userId)}`).emit('chat:notification', {
              conversationId,
              fromUserId: userId,
              from: socket.userName,
              fromRole: socket.roleKey,
              text: trimmed,
              time: createdAt,
            });
          }

          ack?.({ success: true, message: payload });
        } catch (err) {
          console.error('[Chat] send error:', err instanceof Error ? err.message : err);
          ack?.({ success: false, error: err instanceof Error ? err.message : 'Send failed' });
        }
      }
    );

    socket.on('chat:typing', ({ conversationId }: { conversationId: string }) => {
      socket.to(`conv:${conversationId}`).emit('chat:typing', {
        conversationId,
        userId,
        name: socket.userName,
      });
    });

    socket.on('chat:stopTyping', ({ conversationId }: { conversationId: string }) => {
      socket.to(`conv:${conversationId}`).emit('chat:stopTyping', {
        conversationId,
        userId,
      });
    });

    socket.on('chat:markRead', async ({ conversationId }: { conversationId: string }) => {
      try {
        await Message.updateMany(
          { conversation: conversationId, sender: { $ne: userId }, read: false },
          { $set: { read: true, readAt: new Date() } }
        );
        await Conversation.updateOne(
          { _id: conversationId, 'participants.userId': userId },
          { $set: { 'participants.$.unread': 0 } }
        );
        io.to(`conv:${conversationId}`).emit('chat:read', { conversationId, readBy: userId });
      } catch (err) {
        console.error('[Chat] markRead error:', err instanceof Error ? err.message : err);
      }
    });

    socket.on('disconnect', () => {
      const sockets = onlineUsers.get(userId);
      if (sockets) {
        sockets.delete(socket.id);
        if (sockets.size === 0) {
          onlineUsers.delete(userId);
          io.to(`institute:${instituteId}`).emit('user:offline', { userId });
        }
      }
      console.log(`[Chat] Disconnected: ${socket.userName} — socket ${socket.id}`);
    });
  });
}
