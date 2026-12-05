import { Schema, model, Types } from 'mongoose';

export interface IMessage {
  conversation: Types.ObjectId;
  sender: Types.ObjectId;
  senderRole: string;
  senderName: string;
  text: string;
  read: boolean;
  readAt?: Date | null;
  instituteId: Types.ObjectId;
}

const messageSchema = new Schema<IMessage>(
  {
    conversation: { type: Schema.Types.ObjectId, ref: 'Conversation', required: true },
    sender: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    senderRole: { type: String, required: true },
    senderName: { type: String, required: true },
    text: { type: String, required: true, trim: true, maxlength: 2000 },
    read: { type: Boolean, default: false },
    readAt: { type: Date, default: null },
    instituteId: { type: Schema.Types.ObjectId, ref: 'Institute', required: true },
  },
  { timestamps: true }
);

messageSchema.index({ conversation: 1, createdAt: 1 });
messageSchema.index({ instituteId: 1 });

export const Message = model<IMessage>('Message', messageSchema);
