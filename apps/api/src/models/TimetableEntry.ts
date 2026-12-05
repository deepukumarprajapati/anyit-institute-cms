import { Schema, model, Types } from 'mongoose';

export interface ITimetableEntry {
  instituteId: Types.ObjectId;
  classId: Types.ObjectId;
  sectionId: Types.ObjectId;
  staffId?: Types.ObjectId | null;
  day: 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday';
  periodNumber: number;
  subject: string;
  startTime: string;
  endTime: string;
}

const timetableEntrySchema = new Schema<ITimetableEntry>(
  {
    instituteId: { type: Schema.Types.ObjectId, ref: 'Institute', required: true, index: true },
    classId: { type: Schema.Types.ObjectId, ref: 'SchoolClass', required: true },
    sectionId: { type: Schema.Types.ObjectId, ref: 'Section', required: true },
    staffId: { type: Schema.Types.ObjectId, ref: 'Staff', default: null },
    day: {
      type: String,
      enum: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
      required: true,
    },
    periodNumber: { type: Number, min: 1, required: true },
    subject: { type: String, required: true, trim: true },
    startTime: { type: String, default: '' },
    endTime: { type: String, default: '' },
  },
  { timestamps: true }
);

timetableEntrySchema.index(
  { instituteId: 1, sectionId: 1, day: 1, periodNumber: 1 },
  { unique: true }
);

export const TimetableEntry = model<ITimetableEntry>('TimetableEntry', timetableEntrySchema);
