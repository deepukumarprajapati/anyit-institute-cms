import { Router } from 'express';
import { z } from 'zod';
import { authenticate, oid, requirePermission } from '../middleware/auth';
import { AcademicSession } from '../models/AcademicSession';
import { SchoolClass, Section } from '../models/Academic';
import { StudentAttendance } from '../models/Attendance';
import { FeeInvoice, FeePayment } from '../models/Fee';
import { Staff } from '../models/Staff';
import { Enrollment, Student } from '../models/Student';
import { notDeleted } from '../models/base';
import { groqChat, type ChatMessage } from '../services/groq';
import { streamAiResultPdf } from '../services/aiResultPdf';
import { asyncHandler } from '../utils/asyncHandler';
import { ok } from '../utils/response';

export const aiRouter = Router();

aiRouter.use(authenticate, requirePermission('ai.view'));

const studySchema = z.object({
  question: z.string().min(1),
  subject: z.string().optional(),
  schoolContext: z.string().optional(),
  conversationHistory: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant', 'system']),
        content: z.string(),
      })
    )
    .optional(),
});

/** POST /ai/study-assistant */
aiRouter.post(
  '/study-assistant',
  asyncHandler(async (req, res) => {
    const body = studySchema.parse(req.body);
    const subject = body.subject || 'general';
    const isAdmin = subject === 'school management';

    const systemPrompt = isAdmin
      ? 'You are a helpful school management AI assistant for the institute admin. ' +
        'Respond naturally to greetings and general conversation. ' +
        'When asked about school data (students, fees, attendance, teachers, classes, results), ' +
        'answer directly and specifically using the live school data provided below. ' +
        'Always mention names, amounts, and specific details from the data. ' +
        'Never say data is unavailable if it is present in the school data section.\n\n' +
        (body.schoolContext || '')
      : 'You are a friendly and helpful school study assistant for students and staff in India. ' +
        'Answer questions clearly, use simple language, and give examples. ' +
        'Subject context: ' +
        subject;

    const messages: ChatMessage[] = [
      { role: 'system', content: systemPrompt },
      ...((body.conversationHistory || []) as ChatMessage[]),
      { role: 'user', content: body.question },
    ];

    const answer = await groqChat(messages, isAdmin ? 2000 : 800);
    return ok(res, { answer, subject });
  })
);

const quizSchema = z.object({
  subject: z.string().min(1),
  topic: z.string().min(1),
  class: z.string().optional(),
  count: z.coerce.number().int().min(1).max(20).optional(),
});

/** POST /ai/generate-quiz */
aiRouter.post(
  '/generate-quiz',
  asyncHandler(async (req, res) => {
    const body = quizSchema.parse(req.body);
    const count = body.count || 5;
    const prompt = `Generate ${count} multiple choice questions for:
- Subject: ${body.subject}, Topic: ${body.topic}, Class: ${body.class || 'general'}

Format as JSON array: [{"question":"...","options":["A)...","B)...","C)...","D)..."],"correct":"A","explanation":"..."}]
Return ONLY the JSON array, no extra text.`;

    const raw = await groqChat([{ role: 'user', content: prompt }], 1200);
    let questions: unknown = raw;
    try {
      questions = JSON.parse(raw.replace(/```json|```/g, '').trim());
    } catch {
      /* return raw string if parse fails — UI handles empty */
    }
    return ok(res, { questions });
  })
);

const noticeSchema = z.object({
  topic: z.string().min(1),
  details: z.string().optional(),
  category: z.string().optional(),
  schoolName: z.string().optional(),
});

/** POST /ai/generate-notice */
aiRouter.post(
  '/generate-notice',
  asyncHandler(async (req, res) => {
    const body = noticeSchema.parse(req.body);
    const prompt = `Write a formal school notice for:
- School: ${body.schoolName || 'Our Institute'}
- Topic: ${body.topic}
- Category: ${body.category || 'general'}
- Key details: ${body.details || ''}

Format: Title, Date, Body (2-3 paragraphs), Closing. Keep it professional and clear.`;

    const notice = await groqChat([{ role: 'user', content: prompt }], 500);
    return ok(res, { notice });
  })
);

/** GET /ai/school-context — live institute snapshot for Insights */
aiRouter.get(
  '/school-context',
  asyncHandler(async (req, res) => {
    const instituteId = oid(req.user!.instituteId);
    const now = new Date();
    const monthStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;

    const session = await AcademicSession.findOne({
      instituteId,
      isActive: true,
      ...notDeleted(),
    });

    const [students, staff, classes, sections, enrollments, invoices, payments, attendance] =
      await Promise.all([
        Student.find({ instituteId, status: 'active', ...notDeleted() })
          .select('firstName lastName admissionNo')
          .lean(),
        Staff.find({ instituteId, status: 'active', ...notDeleted() })
          .select('firstName lastName designation department')
          .lean(),
        SchoolClass.find({ instituteId, ...notDeleted() }).select('name code').lean(),
        Section.find({ instituteId, ...notDeleted() }).select('name classId').lean(),
        session
          ? Enrollment.find({
              instituteId,
              sessionId: session._id,
              status: 'active',
              ...notDeleted(),
            })
              .select('studentId classId sectionId rollNo')
              .lean()
          : Promise.resolve([]),
        FeeInvoice.find({
          instituteId,
          status: { $in: ['issued', 'partial', 'paid'] },
          ...notDeleted(),
        })
          .select('studentId totalAmount paidAmount status items billingMonth')
          .lean(),
        FeePayment.find({ instituteId, ...notDeleted() }).select('amount paidAt').lean(),
        StudentAttendance.find({
          instituteId,
          date: { $gte: monthStart },
          ...notDeleted(),
        })
          .select('studentId status classId sectionId')
          .lean(),
      ]);

    const classMap = new Map(classes.map((c) => [String(c._id), c]));
    const sectionMap = new Map(sections.map((s) => [String(s._id), s]));
    const studentMap = new Map(students.map((s) => [String(s._id), s]));

    type ClassBucket = {
      className: string;
      studentNames: string[];
      presentDays: number;
      totalAttendanceDays: number;
      pendingFees: number;
      pendingFeeNames: Set<string>;
    };

    const buckets = new Map<string, ClassBucket>();
    const enrollmentByStudent = new Map<
      string,
      { className: string; classId: string; sectionId: string }
    >();

    for (const en of enrollments) {
      const stu = studentMap.get(String(en.studentId));
      if (!stu) continue;
      const cls = classMap.get(String(en.classId));
      const sec = sectionMap.get(String(en.sectionId));
      const className = `${cls?.name || 'Unknown'}${sec?.name ? `-${sec.name}` : ''}`;
      enrollmentByStudent.set(String(en.studentId), {
        className,
        classId: String(en.classId),
        sectionId: String(en.sectionId),
      });
      if (!buckets.has(className)) {
        buckets.set(className, {
          className,
          studentNames: [],
          presentDays: 0,
          totalAttendanceDays: 0,
          pendingFees: 0,
          pendingFeeNames: new Set(),
        });
      }
      const name = [stu.firstName, stu.lastName].filter(Boolean).join(' ');
      buckets.get(className)!.studentNames.push(name);
    }

    const studentAttendMap: Record<
      string,
      { present: number; total: number; name: string; class: string }
    > = {};

    for (const a of attendance) {
      const sid = String(a.studentId);
      const meta = enrollmentByStudent.get(sid);
      const stu = studentMap.get(sid);
      if (!meta || !stu) continue;
      const bucket = buckets.get(meta.className);
      if (!bucket) continue;
      bucket.totalAttendanceDays++;
      if (a.status === 'present' || a.status === 'late') bucket.presentDays++;
      const name = [stu.firstName, stu.lastName].filter(Boolean).join(' ');
      if (!studentAttendMap[sid]) {
        studentAttendMap[sid] = { present: 0, total: 0, name, class: meta.className };
      }
      studentAttendMap[sid].total++;
      if (a.status === 'present' || a.status === 'late') studentAttendMap[sid].present++;
    }

    const pendingByStudent: Record<
      string,
      { name: string; class: string; section: string; amount: number; items: string[] }
    > = {};

    for (const inv of invoices) {
      const pending = Math.max(0, (inv.totalAmount || 0) - (inv.paidAmount || 0));
      if (pending <= 0) continue;
      const sid = String(inv.studentId);
      const stu = studentMap.get(sid);
      const meta = enrollmentByStudent.get(sid);
      if (!stu) continue;
      const name = [stu.firstName, stu.lastName].filter(Boolean).join(' ');
      const className = meta?.className || 'Unknown';
      const bucket = buckets.get(className);
      if (bucket) {
        bucket.pendingFees += pending;
        bucket.pendingFeeNames.add(name);
      }
      if (!pendingByStudent[sid]) {
        pendingByStudent[sid] = {
          name,
          class: className.split('-')[0] || className,
          section: className.includes('-') ? className.split('-').slice(1).join('-') : '',
          amount: 0,
          items: [],
        };
      }
      pendingByStudent[sid].amount += pending;
      const label = inv.billingMonth || inv.items?.[0]?.name || 'Fees';
      pendingByStudent[sid].items.push(`${label}: ₹${Math.round(pending)}`);
    }

    const classSummary = [...buckets.values()].map((c) => ({
      class: c.className,
      students: c.studentNames.length,
      studentNames: c.studentNames,
      attendancePct:
        c.totalAttendanceDays > 0
          ? Math.round((c.presentDays / c.totalAttendanceDays) * 100)
          : null,
      pendingFees: Math.round(c.pendingFees),
      pendingFeeCount: c.pendingFeeNames.size,
      pendingFeeStudentNames: [...c.pendingFeeNames],
      avgMarks: null as number | null,
    }));

    const pendingFeeStudents = Object.values(pendingByStudent)
      .sort((a, b) => b.amount - a.amount)
      .map((p) => ({ ...p, amount: Math.round(p.amount) }));

    const lowAttendanceStudents = Object.values(studentAttendMap)
      .filter((s) => s.total > 0 && Math.round((s.present / s.total) * 100) < 75)
      .map((s) => ({
        name: s.name,
        class: s.class,
        pct: Math.round((s.present / s.total) * 100),
      }))
      .sort((a, b) => a.pct - b.pct);

    const totalPending = pendingFeeStudents.reduce((s, p) => s + p.amount, 0);
    const totalCollected = payments.reduce((s, p) => s + (p.amount || 0), 0);

    return ok(res, {
      totalStudents: students.length,
      totalTeachers: staff.length,
      totalClasses: buckets.size || classes.length,
      totalPending: Math.round(totalPending),
      totalCollected: Math.round(totalCollected),
      currentMonth: now.toLocaleString('en', { month: 'long', year: 'numeric' }),
      allStudents: students.slice(0, 150).map((s) => {
        const meta = enrollmentByStudent.get(String(s._id));
        return {
          name: [s.firstName, s.lastName].filter(Boolean).join(' '),
          class: meta?.className || 'Unassigned',
          section: '',
          studentId: s.admissionNo || '',
        };
      }),
      allTeachers: staff.map((t) => ({
        name: [t.firstName, t.lastName].filter(Boolean).join(' '),
        designation: t.designation || t.department || 'Staff',
        subjects: [] as string[],
      })),
      classSummary,
      pendingFeeStudents,
      lowAttendanceStudents,
    });
  })
);

const exportPdfSchema = z.object({
  title: z.string().min(1).max(200),
  content: z.string().min(1).max(200_000),
  filename: z.string().max(120).optional(),
});

/** POST /ai/export.pdf — download AI result as PDF */
aiRouter.post(
  '/export.pdf',
  asyncHandler(async (req, res) => {
    const body = exportPdfSchema.parse(req.body);
    streamAiResultPdf(res, {
      title: body.title,
      content: body.content,
      filename: body.filename || 'ai-result.pdf',
    });
  })
);
