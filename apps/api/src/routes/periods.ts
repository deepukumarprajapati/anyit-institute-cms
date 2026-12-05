import { Router } from 'express';
import { z } from 'zod';
import { authenticate, oid, requirePermission } from '../middleware/auth';
import { SchoolPeriod } from '../models/SchoolPeriod';
import { asyncHandler } from '../utils/asyncHandler';
import { AppError } from '../utils/errors';
import { ok } from '../utils/response';

export const periodsRouter = Router();

periodsRouter.use(authenticate);

async function recomputePeriodNumbers(instituteId: string) {
  const all = await SchoolPeriod.find({ instituteId: oid(instituteId) }).sort({ order: 1 });
  let num = 1;
  for (const p of all) {
    p.periodNumber = p.isBreak ? null : num++;
    await p.save();
  }
}

periodsRouter.get(
  '/',
  requirePermission('timetable.view', 'timetable.manage'),
  asyncHandler(async (req, res) => {
    const periods = await SchoolPeriod.find({ instituteId: oid(req.user!.instituteId) }).sort({
      order: 1,
    });
    return ok(res, periods);
  })
);

periodsRouter.post(
  '/',
  requirePermission('timetable.manage'),
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        label: z.string().min(1),
        startTime: z.string().min(1),
        endTime: z.string().min(1),
        isBreak: z.boolean().optional(),
      })
      .parse(req.body);

    const instituteId = req.user!.instituteId;
    const last = await SchoolPeriod.findOne({ instituteId: oid(instituteId) }).sort({ order: -1 });
    const order = last ? last.order + 1 : 1;

    const period = await SchoolPeriod.create({
      instituteId: oid(instituteId),
      label: body.label.trim(),
      startTime: body.startTime,
      endTime: body.endTime,
      isBreak: !!body.isBreak,
      order,
    });

    await recomputePeriodNumbers(instituteId);
    const updated = await SchoolPeriod.findById(period._id);
    return ok(res, updated, undefined, 201);
  })
);

periodsRouter.patch(
  '/:id',
  requirePermission('timetable.manage'),
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        label: z.string().min(1).optional(),
        startTime: z.string().min(1).optional(),
        endTime: z.string().min(1).optional(),
        isBreak: z.boolean().optional(),
        order: z.number().optional(),
      })
      .parse(req.body);

    const period = await SchoolPeriod.findOne({
      _id: req.params.id,
      instituteId: oid(req.user!.instituteId),
    });
    if (!period) throw new AppError(404, 'NOT_FOUND', 'Period not found');

    if (body.label !== undefined) period.label = body.label.trim();
    if (body.startTime !== undefined) period.startTime = body.startTime;
    if (body.endTime !== undefined) period.endTime = body.endTime;
    if (body.isBreak !== undefined) period.isBreak = body.isBreak;
    if (body.order !== undefined) period.order = body.order;

    await period.save();
    await recomputePeriodNumbers(req.user!.instituteId);
    const updated = await SchoolPeriod.findById(period._id);
    return ok(res, updated);
  })
);

periodsRouter.delete(
  '/:id',
  requirePermission('timetable.manage'),
  asyncHandler(async (req, res) => {
    const period = await SchoolPeriod.findOne({
      _id: req.params.id,
      instituteId: oid(req.user!.instituteId),
    });
    if (!period) throw new AppError(404, 'NOT_FOUND', 'Period not found');

    await period.deleteOne();
    await recomputePeriodNumbers(req.user!.instituteId);
    return ok(res, { deleted: true });
  })
);
