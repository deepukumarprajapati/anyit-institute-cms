import { Router } from 'express';
import { z } from 'zod';
import { authenticate, oid, requirePermission } from '../middleware/auth';
import { Section } from '../models/Academic';
import { SchoolPeriod } from '../models/SchoolPeriod';
import { Staff } from '../models/Staff';
import { TimetableEntry } from '../models/TimetableEntry';
import { notDeleted } from '../models/base';
import { asyncHandler } from '../utils/asyncHandler';
import { AppError } from '../utils/errors';
import { ok } from '../utils/response';

export const timetableRouter = Router();

timetableRouter.use(authenticate);

const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

/** POST /timetable — upsert one cell */
timetableRouter.post(
  '/',
  requirePermission('timetable.manage'),
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        sectionId: z.string().min(1),
        staffId: z.string().optional().nullable(),
        day: z.enum(days),
        periodNumber: z.coerce.number().int().min(1),
        subject: z.string().min(1),
        startTime: z.string().optional(),
        endTime: z.string().optional(),
      })
      .parse(req.body);

    const instituteId = oid(req.user!.instituteId);
    const section = await Section.findOne({
      _id: oid(body.sectionId),
      instituteId,
      ...notDeleted(),
    });
    if (!section) throw new AppError(404, 'NOT_FOUND', 'Section not found');

    if (body.staffId) {
      const staff = await Staff.findOne({
        _id: oid(body.staffId),
        instituteId,
        ...notDeleted(),
      });
      if (!staff) throw new AppError(400, 'INVALID_STAFF', 'Staff not found');
    }

    const schoolPeriod = await SchoolPeriod.findOne({
      instituteId,
      periodNumber: body.periodNumber,
      isBreak: false,
    });

    const entry = await TimetableEntry.findOneAndUpdate(
      {
        instituteId,
        sectionId: section._id,
        day: body.day,
        periodNumber: body.periodNumber,
      },
      {
        $set: {
          instituteId,
          classId: section.classId,
          sectionId: section._id,
          day: body.day,
          periodNumber: body.periodNumber,
          staffId: body.staffId ? oid(body.staffId) : null,
          subject: body.subject.trim(),
          startTime: body.startTime || schoolPeriod?.startTime || '',
          endTime: body.endTime || schoolPeriod?.endTime || '',
        },
      },
      { upsert: true, new: true }
    )
      .populate('staffId', 'firstName lastName designation')
      .populate('classId', 'name code')
      .populate('sectionId', 'name');

    return ok(res, entry);
  })
);

/** GET /timetable/section/:sectionId */
timetableRouter.get(
  '/section/:sectionId',
  requirePermission('timetable.view', 'timetable.manage'),
  asyncHandler(async (req, res) => {
    const entries = await TimetableEntry.find({
      instituteId: oid(req.user!.instituteId),
      sectionId: oid(req.params.sectionId),
    })
      .populate('staffId', 'firstName lastName designation')
      .populate('classId', 'name code')
      .populate('sectionId', 'name')
      .sort({ day: 1, periodNumber: 1 });
    return ok(res, entries);
  })
);

/** GET /timetable/staff/:staffId — teacher schedule */
timetableRouter.get(
  '/staff/:staffId',
  requirePermission('timetable.view', 'timetable.manage', 'staff.view'),
  asyncHandler(async (req, res) => {
    const entries = await TimetableEntry.find({
      instituteId: oid(req.user!.instituteId),
      staffId: oid(req.params.staffId),
    })
      .populate('staffId', 'firstName lastName designation')
      .populate('classId', 'name code')
      .populate('sectionId', 'name')
      .sort({ day: 1, periodNumber: 1 });
    return ok(res, entries);
  })
);

/** GET /timetable/mine — schedule for logged-in user's linked staff record */
timetableRouter.get(
  '/mine',
  requirePermission('timetable.view', 'timetable.manage'),
  asyncHandler(async (req, res) => {
    const staff = await Staff.findOne({
      instituteId: oid(req.user!.instituteId),
      userId: oid(req.user!.id),
      ...notDeleted(),
    });
    if (!staff) return ok(res, []);

    const entries = await TimetableEntry.find({
      instituteId: oid(req.user!.instituteId),
      staffId: staff._id,
    })
      .populate('staffId', 'firstName lastName designation')
      .populate('classId', 'name code')
      .populate('sectionId', 'name')
      .sort({ day: 1, periodNumber: 1 });
    return ok(res, entries);
  })
);

/** DELETE /timetable/:id */
timetableRouter.delete(
  '/:id',
  requirePermission('timetable.manage'),
  asyncHandler(async (req, res) => {
    const entry = await TimetableEntry.findOne({
      _id: req.params.id,
      instituteId: oid(req.user!.instituteId),
    });
    if (!entry) throw new AppError(404, 'NOT_FOUND', 'Entry not found');
    await entry.deleteOne();
    return ok(res, { deleted: true });
  })
);
