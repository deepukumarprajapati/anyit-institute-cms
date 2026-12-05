import { Router } from 'express';
import { Types } from 'mongoose';
import { authenticate, oid, requirePermission } from '../middleware/auth';
import { Conversation } from '../models/Conversation';
import { Message } from '../models/Message';
import { Role } from '../models/Role';
import { User } from '../models/User';
import { notDeleted } from '../models/base';
import { asyncHandler } from '../utils/asyncHandler';
import { AppError } from '../utils/errors';
import { ok } from '../utils/response';

export const chatRouter = Router();

chatRouter.use(authenticate, requirePermission('communication.view'));

type Contact = {
  id: string;
  name: string;
  role: string;
  subtitle: string;
  avatar: string;
  conversationId: string | null;
  lastMessage: string;
  time: Date | null;
  unread: number;
};

async function enrichWithConversations(
  contacts: Omit<Contact, 'conversationId' | 'lastMessage' | 'time' | 'unread'>[],
  userId: string,
  instituteId: string
): Promise<Contact[]> {
  return Promise.all(
    contacts.map(async (c) => {
      try {
        const conv = await Conversation.findOne({
          instituteId: oid(instituteId),
          'participants.userId': { $all: [oid(userId), oid(c.id)] },
        });
        if (conv) {
          const me = conv.participants.find((p) => String(p.userId) === userId);
          return {
            ...c,
            conversationId: String(conv._id),
            lastMessage: conv.lastMessage || '',
            time: conv.lastMessageAt || null,
            unread: me ? me.unread : 0,
          };
        }
      } catch {
        /* ignore enrichment errors per contact */
      }
      return { ...c, conversationId: null, lastMessage: '', time: null, unread: 0 };
    })
  );
}

/** GET /chat/contacts — other active users in the institute */
chatRouter.get(
  '/contacts',
  asyncHandler(async (req, res) => {
    const instituteId = req.user!.instituteId;
    const userId = req.user!.id;

    const users = await User.find({
      instituteId: oid(instituteId),
      _id: { $ne: oid(userId) },
      isActive: true,
      ...notDeleted(),
    })
      .select('name roleId')
      .lean();

    const roleIds = [...new Set(users.map((u) => String(u.roleId)))];
    const roles = await Role.find({ _id: { $in: roleIds.map(oid) }, ...notDeleted() })
      .select('key name')
      .lean();
    const roleMap = new Map(roles.map((r) => [String(r._id), r]));

    const baseContacts = users.map((u) => {
      const role = roleMap.get(String(u.roleId));
      return {
        id: String(u._id),
        name: u.name,
        role: role?.key || 'user',
        subtitle: role?.name || 'Staff',
        avatar: '',
      };
    });

    let contacts = await enrichWithConversations(baseContacts, userId, instituteId);
    contacts.sort((a, b) => {
      if (a.time && b.time) return new Date(b.time).getTime() - new Date(a.time).getTime();
      if (a.time) return -1;
      if (b.time) return 1;
      return a.name.localeCompare(b.name);
    });

    return ok(res, { contacts });
  })
);

/** POST /chat/conversations — get or create with another user */
chatRouter.post(
  '/conversations',
  asyncHandler(async (req, res) => {
    const { targetUserId, targetRole } = req.body as {
      targetUserId?: string;
      targetRole?: string;
    };
    if (!targetUserId || !targetRole) {
      throw new AppError(400, 'VALIDATION_ERROR', 'targetUserId and targetRole required');
    }

    const instituteId = req.user!.instituteId;
    const userId = req.user!.id;

    if (!Types.ObjectId.isValid(targetUserId)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid targetUserId');
    }

    const targetUser = await User.findOne({
      _id: oid(targetUserId),
      instituteId: oid(instituteId),
      isActive: true,
      ...notDeleted(),
    }).select('name roleId');
    if (!targetUser) throw new AppError(404, 'NOT_FOUND', 'Target user not found');

    let conversation = await Conversation.findOne({
      instituteId: oid(instituteId),
      'participants.userId': { $all: [oid(userId), oid(targetUserId)] },
    });

    if (!conversation) {
      const myRole = await Role.findOne({ _id: oid(req.user!.roleId), ...notDeleted() }).select('key');
      conversation = await Conversation.create({
        instituteId: oid(instituteId),
        participants: [
          {
            userId: oid(userId),
            role: myRole?.key || req.user!.roleId,
            name: req.user!.name,
            unread: 0,
          },
          {
            userId: oid(targetUserId),
            role: targetRole,
            name: targetUser.name,
            unread: 0,
          },
        ],
        lastMessage: '',
        lastMessageAt: new Date(),
      });
    }

    return ok(res, {
      conversationId: conversation._id,
      conversation,
    });
  })
);

/** GET /chat/conversations — list my threads */
chatRouter.get(
  '/conversations',
  asyncHandler(async (req, res) => {
    const instituteId = req.user!.instituteId;
    const userId = req.user!.id;

    const conversations = await Conversation.find({
      instituteId: oid(instituteId),
      'participants.userId': oid(userId),
    }).sort({ lastMessageAt: -1 });

    const result = conversations.map((conv) => {
      const me = conv.participants.find((p) => String(p.userId) === userId);
      const other = conv.participants.find((p) => String(p.userId) !== userId);
      return {
        id: conv._id,
        conversationId: conv._id,
        name: other?.name || 'Unknown',
        role: other?.role || '',
        lastMessage: conv.lastMessage,
        time: conv.lastMessageAt,
        unread: me ? me.unread : 0,
        targetUserId: other?.userId || null,
        targetRole: other?.role || null,
      };
    });

    return ok(res, { conversations: result });
  })
);

/** GET /chat/conversations/:conversationId/messages */
chatRouter.get(
  '/conversations/:conversationId/messages',
  asyncHandler(async (req, res) => {
    const userId = req.user!.id;
    const { conversationId } = req.params;
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));

    if (!Types.ObjectId.isValid(conversationId)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid conversationId');
    }

    const conversation = await Conversation.findOne({
      _id: oid(conversationId),
      instituteId: oid(req.user!.instituteId),
      'participants.userId': oid(userId),
    });
    if (!conversation) throw new AppError(404, 'NOT_FOUND', 'Conversation not found');

    const messages = await Message.find({ conversation: oid(conversationId) })
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit);

    await Message.updateMany(
      { conversation: oid(conversationId), sender: { $ne: oid(userId) }, read: false },
      { $set: { read: true, readAt: new Date() } }
    );

    await Conversation.updateOne(
      { _id: oid(conversationId), 'participants.userId': oid(userId) },
      { $set: { 'participants.$.unread': 0 } }
    );

    return ok(res, { messages: messages.reverse() });
  })
);

/** POST /chat/conversations/:conversationId/messages — REST fallback */
chatRouter.post(
  '/conversations/:conversationId/messages',
  asyncHandler(async (req, res) => {
    const userId = req.user!.id;
    const { conversationId } = req.params;
    const text = String((req.body as { text?: string }).text || '').trim();
    if (!text) throw new AppError(400, 'VALIDATION_ERROR', 'Message text required');

    if (!Types.ObjectId.isValid(conversationId)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid conversationId');
    }

    const conversation = await Conversation.findOne({
      _id: oid(conversationId),
      instituteId: oid(req.user!.instituteId),
      'participants.userId': oid(userId),
    });
    if (!conversation) throw new AppError(404, 'NOT_FOUND', 'Conversation not found');

    const myRole = await Role.findOne({ _id: oid(req.user!.roleId), ...notDeleted() }).select('key');
    const message = await Message.create({
      conversation: oid(conversationId),
      sender: oid(userId),
      senderRole: myRole?.key || 'user',
      senderName: req.user!.name,
      text,
      instituteId: oid(req.user!.instituteId),
    });

    const otherIndex = conversation.participants.findIndex((p) => String(p.userId) !== userId);
    await Conversation.updateOne(
      { _id: oid(conversationId) },
      {
        $set: {
          lastMessage: text,
          lastMessageAt: new Date(),
          lastSenderId: oid(userId),
        },
        ...(otherIndex >= 0 ? { $inc: { [`participants.${otherIndex}.unread`]: 1 } } : {}),
      }
    );

    return ok(res, { message }, undefined, 201);
  })
);

/** GET /chat/unread */
chatRouter.get(
  '/unread',
  asyncHandler(async (req, res) => {
    const userId = req.user!.id;
    const conversations = await Conversation.find({
      instituteId: oid(req.user!.instituteId),
      'participants.userId': oid(userId),
    });

    const unread: { conversationId: string; count: number }[] = [];
    for (const conv of conversations) {
      const me = conv.participants.find((p) => String(p.userId) === userId);
      if (me && me.unread > 0) {
        unread.push({ conversationId: String(conv._id), count: me.unread });
      }
    }

    return ok(res, { unread });
  })
);

/** DELETE /chat/messages/:messageId */
chatRouter.delete(
  '/messages/:messageId',
  asyncHandler(async (req, res) => {
    const { messageId } = req.params;
    if (!Types.ObjectId.isValid(messageId)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid messageId');
    }

    const msg = await Message.findOne({
      _id: oid(messageId),
      sender: oid(req.user!.id),
      instituteId: oid(req.user!.instituteId),
    });
    if (!msg) throw new AppError(404, 'NOT_FOUND', 'Message not found');

    await msg.deleteOne();
    return ok(res, { deleted: true });
  })
);
