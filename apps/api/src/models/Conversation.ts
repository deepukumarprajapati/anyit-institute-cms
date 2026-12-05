import { Schema, model, Types } from 'mongoose';

export interface IConversationParticipant {
  userId: Types.ObjectId;
  role: string;
  name: string;
  unread: number;
}

export interface IConversation {
  instituteId: Types.ObjectId;
  participants: IConversationParticipant[];
  lastMessage: string;
  lastMessageAt: Date;
  lastSenderId?: Types.ObjectId | null;
}

const participantSchema = new Schema<IConversationParticipant>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, required: true },
    name: { type: String, required: true },
    unread: { type: Number, default: 0 },
  },
  { _id: false }
);

const conversationSchema = new Schema<IConversation>(
  {
    instituteId: { type: Schema.Types.ObjectId, ref: 'Institute', required: true, index: true },
    participants: [participantSchema],
    lastMessage: { type: String, default: '' },
    lastMessageAt: { type: Date, default: Date.now },
    lastSenderId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

conversationSchema.index({ instituteId: 1, 'participants.userId': 1 });
conversationSchema.index({ instituteId: 1, lastMessageAt: -1 });

export const Conversation = model<IConversation>('Conversation', conversationSchema);
