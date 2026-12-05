import { Schema, model, Types } from 'mongoose';

export interface ISchoolPeriod {
  instituteId: Types.ObjectId;
  label: string;
  startTime: string;
  endTime: string;
  isBreak: boolean;
  periodNumber: number | null;
  order: number;
}

const schoolPeriodSchema = new Schema<ISchoolPeriod>(
  {
    instituteId: { type: Schema.Types.ObjectId, ref: 'Institute', required: true, index: true },
    label: { type: String, required: true, trim: true },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    isBreak: { type: Boolean, default: false },
    periodNumber: { type: Number, default: null },
    order: { type: Number, required: true },
  },
  { timestamps: true }
);

schoolPeriodSchema.index({ instituteId: 1, order: 1 });

export const SchoolPeriod = model<ISchoolPeriod>('SchoolPeriod', schoolPeriodSchema);
