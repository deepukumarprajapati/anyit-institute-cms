<template>
  <div class="ai-page">
    <div class="page-header">
      <div>
        <h1>
          AI Assistant
          <ThunderboltOutlined style="color: #0f5c4c; margin-left: 6px" />
        </h1>
        <p>
          {{
            isAdmin
              ? 'AI-powered tools built for institute administrators.'
              : 'Supercharge your institute workflow with AI-powered tools.'
          }}
        </p>
      </div>
    </div>

    <a-row :gutter="16">
      <a-col :xs="24" :lg="7">
        <p class="tools-label">AI Tools</p>
        <button
          v-for="tool in visibleTools"
          :key="tool.id"
          type="button"
          class="tool-btn"
          :class="{ active: activeTool === tool.id }"
          @click="activeTool = tool.id"
        >
          <span class="tool-icon" :class="{ active: activeTool === tool.id }">
            <component :is="tool.icon" />
          </span>
          <span>{{ tool.label }}</span>
        </button>
      </a-col>

      <a-col :xs="24" :lg="17">
        <!-- Tutor -->
        <a-card v-if="activeTool === 'tutor'" class="panel chat-panel">
          <template #title>
            <div class="panel-title">
              <span class="panel-icon"><RobotOutlined /></span>
              <div>
                <div>AI Tutor Chat</div>
                <small>Ask any academic question</small>
              </div>
              <a-select v-model:value="tutorSubject" style="width: 120px; margin-left: auto" size="small">
                <a-select-option
                  v-for="s in tutorSubjects"
                  :key="s"
                  :value="s"
                >{{ s }}</a-select-option>
              </a-select>
            </div>
          </template>
          <div class="messages">
            <a-empty v-if="tutorMessages.length === 0" description="Ask me anything about studies!" />
            <div
              v-for="(msg, i) in tutorMessages"
              :key="i"
              class="bubble-row"
              :class="msg.role"
            >
              <div class="bubble-stack" :class="msg.role">
                <div class="bubble" :class="msg.role">
                  <MarkdownContent
                    v-if="msg.role === 'ai'"
                    :content="msg.text"
                    tone="ai"
                  />
                  <template v-else>{{ msg.text }}</template>
                </div>
                <AiResultActions
                  v-if="msg.role === 'ai'"
                  compact
                  :content="msg.text"
                  title="AI Tutor Answer"
                  filename="ai-tutor-answer.pdf"
                />
              </div>
            </div>
            <div v-if="loading && activeTool === 'tutor'" class="bubble-row ai">
              <div class="bubble ai muted"><LoadingOutlined /> Thinking…</div>
            </div>
          </div>
          <div class="composer">
            <a-input
              v-model:value="tutorInput"
              placeholder="Ask a question…"
              :disabled="loading"
              @pressEnter="handleTutorSend"
            />
            <a-button type="primary" :disabled="loading || !tutorInput.trim()" @click="handleTutorSend">
              <SendOutlined />
            </a-button>
          </div>
        </a-card>

        <!-- Quiz -->
        <a-card v-else-if="activeTool === 'quiz'" class="panel">
          <template #title>
            <div class="panel-title">
              <span class="panel-icon"><FormOutlined /></span>
              <div>
                <div>Quiz Generator</div>
                <small>Generate topic-specific quizzes instantly</small>
              </div>
            </div>
          </template>
          <a-row :gutter="12">
            <a-col :span="8">
              <a-form-item label="Subject">
                <a-input v-model:value="quizSubject" placeholder="e.g. Science" />
              </a-form-item>
            </a-col>
            <a-col :span="8">
              <a-form-item label="Topic">
                <a-input v-model:value="quizTopic" placeholder="e.g. Photosynthesis" />
              </a-form-item>
            </a-col>
            <a-col :span="8">
              <a-form-item label="Questions">
                <a-select v-model:value="quizCount" style="width: 100%">
                  <a-select-option v-for="n in ['3', '5', '10', '15']" :key="n" :value="n">{{ n }}</a-select-option>
                </a-select>
              </a-form-item>
            </a-col>
          </a-row>
          <a-button type="primary" :loading="loading" @click="handleGenerateQuiz">Generate Quiz</a-button>
          <div v-if="quizResult.length" class="quiz-list">
            <div class="result-head quiz-actions">
              <span class="result-label">Generated Quiz</span>
              <AiResultActions
                :content="quizMarkdown"
                title="Generated Quiz"
                :filename="`quiz-${(quizSubject || 'general').toLowerCase().replace(/\s+/g, '-')}.pdf`"
              />
            </div>
            <a-card v-for="(q, i) in quizResult" :key="i" size="small" class="quiz-card">
              <p class="q-title">Q{{ i + 1 }}. {{ q.question }}</p>
              <a-radio-group
                :value="quizAnswers[i]"
                @update:value="(v: string) => (quizAnswers[i] = v)"
              >
                <a-radio
                  v-for="(opt, j) in q.options"
                  :key="j"
                  :value="opt"
                  :style="{ display: 'flex', marginBottom: '6px' }"
                >
                  <span :class="answerClass(q, i, opt)">{{ opt }}</span>
                </a-radio>
              </a-radio-group>
              <p v-if="quizAnswers[i]" class="correct-hint">
                Correct:
                <strong>{{ q.correct || q.answer }}</strong>
                <em v-if="q.explanation"> — {{ q.explanation }}</em>
              </p>
            </a-card>
          </div>
        </a-card>

        <!-- Homework -->
        <a-card v-else-if="activeTool === 'homework'" class="panel">
          <template #title>
            <div class="panel-title">
              <span class="panel-icon"><ReadOutlined /></span>
              <div>
                <div>Homework Helper</div>
                <small>Get step-by-step explanations</small>
              </div>
            </div>
          </template>
          <a-form-item label="Subject (optional)">
            <a-input v-model:value="hwSubject" placeholder="e.g. Mathematics" />
          </a-form-item>
          <a-form-item label="Your Question">
            <a-textarea v-model:value="hwQuestion" :rows="4" placeholder="Describe the problem…" />
          </a-form-item>
          <a-button type="primary" :loading="loading" @click="handleHomeworkHelp">Get Help</a-button>
          <a-card v-if="hwSolution" size="small" class="result-card">
            <div class="result-head">
              <span class="result-label">Solution</span>
              <AiResultActions
                :content="hwSolution"
                title="Homework Solution"
                filename="homework-solution.pdf"
              />
            </div>
            <MarkdownContent :content="hwSolution" />
          </a-card>
        </a-card>

        <!-- Insights -->
        <a-card v-else-if="activeTool === 'insights'" class="panel chat-panel tall">
          <template #title>
            <div class="panel-title">
              <span class="panel-icon"><RiseOutlined /></span>
              <div>
                <div>School Insights Chat</div>
                <small>AI powered by your live institute data</small>
              </div>
            </div>
          </template>
          <div class="stats-strip">
            <template v-if="statsLoading">
              <LoadingOutlined /> Loading institute data…
            </template>
            <template v-else-if="schoolStats">
              <a-tag v-for="s in insightStats" :key="s.label" color="green">
                {{ s.label }}: {{ s.val }}
              </a-tag>
            </template>
            <span v-else class="muted">Institute data unavailable — AI will answer generally.</span>
          </div>
          <div class="messages">
            <div v-if="insightMessages.length === 0" class="prompts">
              <a-empty description="Ask anything about your institute" />
              <a-space wrap>
                <a-button
                  v-for="q in insightPrompts"
                  :key="q"
                  size="small"
                  :disabled="loading"
                  @click="handleInsightSend(q)"
                >{{ q }}</a-button>
              </a-space>
            </div>
            <div
              v-for="(msg, i) in insightMessages"
              :key="i"
              class="bubble-row"
              :class="msg.role"
            >
              <div class="bubble-stack" :class="[msg.role, msg.role === 'ai' && 'wide']">
                <div class="bubble" :class="[msg.role, msg.role === 'ai' && 'wide']">
                  <MarkdownContent
                    v-if="msg.role === 'ai'"
                    :content="msg.text"
                    tone="ai"
                  />
                  <template v-else>{{ msg.text }}</template>
                </div>
                <AiResultActions
                  v-if="msg.role === 'ai'"
                  compact
                  :content="msg.text"
                  title="School Insights"
                  filename="school-insights.pdf"
                />
              </div>
            </div>
            <div v-if="loading && activeTool === 'insights'" class="bubble-row ai">
              <div class="bubble ai muted"><LoadingOutlined /> Analysing data…</div>
            </div>
          </div>
          <div class="composer">
            <a-input
              v-model:value="insightInput"
              placeholder="Ask about attendance, fees, students, staff…"
              :disabled="loading"
              @pressEnter="() => handleInsightSend()"
            />
            <a-button
              type="primary"
              :disabled="loading || !insightInput.trim()"
              @click="() => handleInsightSend()"
            >
              <SendOutlined />
            </a-button>
          </div>
        </a-card>

        <!-- Report card -->
        <a-card v-else-if="activeTool === 'reportcard'" class="panel">
          <template #title>
            <div class="panel-title">
              <span class="panel-icon"><FileTextOutlined /></span>
              <div>
                <div>Report Card Comments</div>
                <small>Generate personalized comments from marks & attendance</small>
              </div>
            </div>
          </template>
          <a-row :gutter="12">
            <a-col :span="12">
              <a-form-item label="Student Name" required>
                <a-input v-model:value="rcStudent" placeholder="e.g. Ayesha Khan" />
              </a-form-item>
            </a-col>
            <a-col :span="12">
              <a-form-item label="Class">
                <a-input v-model:value="rcClass" placeholder="e.g. Class 10-A" />
              </a-form-item>
            </a-col>
            <a-col :span="12">
              <a-form-item label="Term / Exam">
                <a-input v-model:value="rcTerm" placeholder="e.g. Mid-Term 2026" />
              </a-form-item>
            </a-col>
            <a-col :span="12">
              <a-form-item label="Attendance %">
                <a-input-number v-model:value="rcAttendance" :min="0" :max="100" style="width: 100%" />
              </a-form-item>
            </a-col>
          </a-row>
          <a-form-item label="Student Conduct">
            <a-select v-model:value="rcBehavior" style="width: 100%">
              <a-select-option value="excellent">Excellent</a-select-option>
              <a-select-option value="good">Good</a-select-option>
              <a-select-option value="average">Average</a-select-option>
              <a-select-option value="needsImprovement">Needs Improvement</a-select-option>
            </a-select>
          </a-form-item>
          <div class="subj-head">
            <span>Subject Marks *</span>
            <a-button type="link" size="small" @click="addRcSubject">+ Add Subject</a-button>
          </div>
          <div v-for="s in rcSubjects" :key="s.id" class="subj-row">
            <a-input v-model:value="s.name" placeholder="Subject" />
            <a-input-number v-model:value="s.marks" :min="0" placeholder="Marks" style="width: 100%" />
            <a-input-number v-model:value="s.total" :min="1" placeholder="Total" style="width: 100%" />
            <a-button
              danger
              type="text"
              :disabled="rcSubjects.length === 1"
              @click="removeRcSubject(s.id)"
            >
              <DeleteOutlined />
            </a-button>
          </div>
          <a-button type="primary" block :loading="loading" style="margin-top: 12px" @click="handleReportCard">
            Generate Report Card Comment
          </a-button>
          <a-card v-if="rcComment" size="small" class="result-card">
            <div class="result-head">
              <span class="result-label">Generated Comment</span>
              <AiResultActions
                :content="rcComment"
                title="Report Card Comment"
                filename="report-card-comment.pdf"
              />
            </div>
            <MarkdownContent :content="rcComment" />
          </a-card>
        </a-card>

        <!-- Fee letter -->
        <a-card v-else-if="activeTool === 'feeletter'" class="panel">
          <template #title>
            <div class="panel-title">
              <span class="panel-icon"><DollarOutlined /></span>
              <div>
                <div>Fee Reminder Letter</div>
                <small>Generate professional fee reminder letters</small>
              </div>
            </div>
          </template>
          <a-row :gutter="12">
            <a-col :span="12">
              <a-form-item label="Parent Name" required>
                <a-input v-model:value="flParent" />
              </a-form-item>
            </a-col>
            <a-col :span="12">
              <a-form-item label="Student Name" required>
                <a-input v-model:value="flStudent" />
              </a-form-item>
            </a-col>
            <a-col :span="12">
              <a-form-item label="Class">
                <a-input v-model:value="flClass" />
              </a-form-item>
            </a-col>
            <a-col :span="12">
              <a-form-item label="Fee Type">
                <a-input v-model:value="flFeeType" placeholder="Monthly Tuition" />
              </a-form-item>
            </a-col>
            <a-col :span="12">
              <a-form-item label="Amount Due (₹)" required>
                <a-input-number v-model:value="flAmount" :min="0" style="width: 100%" />
              </a-form-item>
            </a-col>
            <a-col :span="12">
              <a-form-item label="Due Date">
                <a-date-picker v-model:value="flDueDate" style="width: 100%" />
              </a-form-item>
            </a-col>
          </a-row>
          <a-form-item label="Letter Tone">
            <a-radio-group v-model:value="flTone" button-style="solid">
              <a-radio-button value="polite">Polite</a-radio-button>
              <a-radio-button value="firm">Firm</a-radio-button>
              <a-radio-button value="final">Final Notice</a-radio-button>
            </a-radio-group>
          </a-form-item>
          <a-button type="primary" block :loading="loading" @click="handleFeeLetter">
            Generate Fee Reminder Letter
          </a-button>
          <a-card v-if="flLetter" size="small" class="result-card">
            <div class="result-head">
              <span class="result-label">Generated Letter</span>
              <AiResultActions
                :content="flLetter"
                title="Fee Reminder Letter"
                filename="fee-reminder-letter.pdf"
              />
            </div>
            <MarkdownContent :content="flLetter" />
          </a-card>
        </a-card>

        <!-- Event planner -->
        <a-card v-else-if="activeTool === 'eventplanner'" class="panel">
          <template #title>
            <div class="panel-title">
              <span class="panel-icon"><CalendarOutlined /></span>
              <div>
                <div>Event Planner</div>
                <small>Get a complete AI-generated event plan</small>
              </div>
            </div>
          </template>
          <a-row :gutter="12">
            <a-col :span="12">
              <a-form-item label="Event Name" required>
                <a-input v-model:value="epName" placeholder="Annual Sports Day" />
              </a-form-item>
            </a-col>
            <a-col :span="12">
              <a-form-item label="Event Type" required>
                <a-select v-model:value="epType" style="width: 100%" placeholder="Select type…">
                  <a-select-option
                    v-for="t in eventTypes"
                    :key="t"
                    :value="t"
                  >{{ t }}</a-select-option>
                </a-select>
              </a-form-item>
            </a-col>
            <a-col :span="12">
              <a-form-item label="Event Date">
                <a-date-picker v-model:value="epDate" style="width: 100%" />
              </a-form-item>
            </a-col>
            <a-col :span="12">
              <a-form-item label="Expected Participants">
                <a-input v-model:value="epParticipants" placeholder="e.g. 500 students" />
              </a-form-item>
            </a-col>
            <a-col :span="24">
              <a-form-item label="Estimated Budget (₹)">
                <a-input-number v-model:value="epBudget" :min="0" style="width: 100%" />
              </a-form-item>
            </a-col>
          </a-row>
          <a-button type="primary" block :loading="loading" @click="handleEventPlan">
            Generate Event Plan
          </a-button>
          <a-card v-if="epPlan" size="small" class="result-card">
            <div class="result-head">
              <span class="result-label">Event Plan</span>
              <AiResultActions
                :content="epPlan"
                title="Event Plan"
                filename="event-plan.pdf"
              />
            </div>
            <MarkdownContent :content="epPlan" />
          </a-card>
        </a-card>

        <!-- Notice -->
        <a-card v-else-if="activeTool === 'notice'" class="panel">
          <template #title>
            <div class="panel-title">
              <span class="panel-icon"><NotificationOutlined /></span>
              <div>
                <div>Notice Generator</div>
                <small>Generate professional school announcements</small>
              </div>
            </div>
          </template>
          <a-form-item label="Notice Type">
            <a-input v-model:value="noticeType" placeholder="e.g. exam, holiday, meeting" />
          </a-form-item>
          <a-form-item label="Details">
            <a-textarea v-model:value="noticeDetails" :rows="4" placeholder="Key details…" />
          </a-form-item>
          <a-button type="primary" :loading="loading" @click="handleGenerateNotice">Generate Notice</a-button>
          <a-card v-if="noticeResult" size="small" class="result-card">
            <div class="result-head">
              <span class="result-label">Generated Notice</span>
              <AiResultActions
                :content="noticeResult"
                title="School Notice"
                filename="school-notice.pdf"
              />
            </div>
            <MarkdownContent :content="noticeResult" />
          </a-card>
        </a-card>
      </a-col>
    </a-row>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import type { Dayjs } from 'dayjs';
import { message } from 'ant-design-vue';
import {
  CalendarOutlined,
  DeleteOutlined,
  DollarOutlined,
  FileTextOutlined,
  FormOutlined,
  LoadingOutlined,
  NotificationOutlined,
  ReadOutlined,
  RiseOutlined,
  RobotOutlined,
  SendOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons-vue';
import api from '@/lib/api';
import { useAuthStore } from '@/stores/auth';
import MarkdownContent from '@/components/MarkdownContent.vue';
import AiResultActions from '@/components/AiResultActions.vue';
import { quizToMarkdown } from '@/lib/aiExport';

type Tool =
  | 'tutor'
  | 'quiz'
  | 'homework'
  | 'notice'
  | 'eventplanner'
  | 'insights'
  | 'reportcard'
  | 'feeletter';

type ChatMsg = { role: 'user' | 'ai'; text: string };
type QuizQuestion = {
  question: string;
  options: string[];
  answer?: string;
  correct?: string;
  explanation?: string;
};
type RcSubject = { id: string; name: string; marks: number | null; total: number | null };

const auth = useAuthStore();
const roleKey = computed(() => auth.user?.role.key || '');

const ADMIN_ROLES = new Set(['super_admin', 'admin', 'principal']);
const isAdmin = computed(() => ADMIN_ROLES.has(roleKey.value));

const TOOLS: { id: Tool; label: string; icon: unknown; roles: string[] }[] = [
  { id: 'tutor', label: 'AI Tutor', icon: RobotOutlined, roles: ['teacher'] },
  { id: 'quiz', label: 'Quiz Generator', icon: FormOutlined, roles: ['teacher', 'super_admin', 'admin', 'principal'] },
  { id: 'homework', label: 'Homework Helper', icon: ReadOutlined, roles: ['teacher', 'super_admin', 'admin', 'principal'] },
  { id: 'insights', label: 'School Insights', icon: RiseOutlined, roles: ['super_admin', 'admin', 'principal', 'accountant'] },
  { id: 'reportcard', label: 'Report Card Comments', icon: FileTextOutlined, roles: ['super_admin', 'admin', 'principal'] },
  { id: 'feeletter', label: 'Fee Reminder Letter', icon: DollarOutlined, roles: ['super_admin', 'admin', 'principal', 'accountant'] },
  { id: 'eventplanner', label: 'Event Planner', icon: CalendarOutlined, roles: ['super_admin', 'admin', 'principal', 'teacher', 'receptionist'] },
  { id: 'notice', label: 'Notice Generator', icon: NotificationOutlined, roles: ['super_admin', 'admin', 'principal', 'teacher', 'receptionist'] },
];

const visibleTools = computed(() => {
  const key = roleKey.value;
  const list = TOOLS.filter((t) => t.roles.includes(key) || key === 'super_admin');
  return list.length ? list : TOOLS.filter((t) => ['insights', 'notice', 'eventplanner'].includes(t.id));
});

const activeTool = ref<Tool>('insights');
const loading = ref(false);

watch(
  roleKey,
  (key) => {
    if (ADMIN_ROLES.has(key) || key === 'accountant') activeTool.value = 'insights';
    else if (key === 'teacher') activeTool.value = 'quiz';
    else activeTool.value = visibleTools.value[0]?.id || 'notice';
  },
  { immediate: true }
);

const tutorSubjects = ['general', 'math', 'science', 'english', 'history', 'physics', 'chemistry', 'biology'];
const tutorMessages = ref<ChatMsg[]>([]);
const tutorInput = ref('');
const tutorSubject = ref('general');

const quizSubject = ref('');
const quizTopic = ref('');
const quizCount = ref('5');
const quizResult = ref<QuizQuestion[]>([]);
const quizMarkdown = computed(() => quizToMarkdown(quizResult.value));
const quizAnswers = reactive<Record<number, string>>({});

const hwQuestion = ref('');
const hwSubject = ref('');
const hwSolution = ref('');

const noticeType = ref('');
const noticeDetails = ref('');
const noticeResult = ref('');

const insightMessages = ref<ChatMsg[]>([]);
const insightInput = ref('');
const schoolStats = ref<Record<string, unknown> | null>(null);
const statsLoading = ref(false);
const insightPrompts = [
  'How is overall student performance this term?',
  'Which areas need immediate attention?',
  'Give me a quick school health summary.',
  'How can I improve fee collection?',
  'Suggest ways to improve attendance.',
];

const insightStats = computed(() => {
  const s = schoolStats.value;
  if (!s) return [];
  return [
    { label: 'Students', val: String(s.totalStudents ?? '—') },
    { label: 'Staff', val: String(s.totalTeachers ?? '—') },
    { label: 'Classes', val: String(s.totalClasses ?? '—') },
    { label: 'Collected', val: `₹${Number(s.totalCollected || 0).toLocaleString()}` },
    { label: 'Pending', val: `₹${Number(s.totalPending || 0).toLocaleString()}` },
  ];
});

const rcStudent = ref('');
const rcClass = ref('');
const rcTerm = ref('');
const rcAttendance = ref<number | null>(null);
const rcBehavior = ref('good');
const rcSubjects = ref<RcSubject[]>([{ id: '1', name: '', marks: null, total: 100 }]);
const rcComment = ref('');

const flParent = ref('');
const flStudent = ref('');
const flClass = ref('');
const flFeeType = ref('');
const flAmount = ref<number | null>(null);
const flDueDate = ref<Dayjs | null>(null);
const flTone = ref('polite');
const flLetter = ref('');

const epName = ref('');
const epType = ref<string | undefined>(undefined);
const epDate = ref<Dayjs | null>(null);
const epParticipants = ref('');
const epBudget = ref<number | null>(null);
const epPlan = ref('');
const eventTypes = [
  'Sports Day',
  'Annual Day / Cultural Event',
  'Science Exhibition',
  'Parent-Teacher Meeting',
  'Prize Distribution',
  'Republic / Independence Day',
  'Farewell Party',
  'Field Trip',
  'Seminar / Workshop',
  'Other',
];

async function loadSchoolStats() {
  if (statsLoading.value || schoolStats.value !== null) return;
  statsLoading.value = true;
  try {
    const { data } = await api.get('/ai/school-context');
    schoolStats.value = data?.data ?? null;
  } catch {
    schoolStats.value = null;
  } finally {
    statsLoading.value = false;
  }
}

watch(activeTool, (tool) => {
  if (tool === 'insights') void loadSchoolStats();
});

onMounted(() => {
  if (activeTool.value === 'insights') void loadSchoolStats();
});

function insightContext(stats: Record<string, any> | null) {
  if (!stats) return '';
  let ctx = `=== LIVE SCHOOL DATABASE — ${stats.currentMonth ?? 'This Month'} ===\n\n`;
  ctx += `OVERVIEW:\n`;
  ctx += `• Total Students: ${stats.totalStudents ?? 0}\n`;
  ctx += `• Total Teachers: ${stats.totalTeachers ?? 0}\n`;
  ctx += `• Total Classes: ${stats.totalClasses ?? 0}\n`;
  ctx += `• Total Fee Collected: ₹${Number(stats.totalCollected ?? 0).toLocaleString()}\n`;
  ctx += `• Total Fee Pending: ₹${Number(stats.totalPending ?? 0).toLocaleString()}\n\n`;

  if (stats.allStudents?.length) {
    ctx += `ALL STUDENTS IN SCHOOL:\n`;
    for (const s of stats.allStudents) {
      ctx += `• ${s.name} — Class: ${s.class}`;
      if (s.studentId) ctx += ` (ID: ${s.studentId})`;
      ctx += '\n';
    }
    ctx += '\n';
  }
  if (stats.allTeachers?.length) {
    ctx += `ALL TEACHERS:\n`;
    for (const t of stats.allTeachers) {
      ctx += `• ${t.name} — ${t.designation}\n`;
    }
    ctx += '\n';
  }
  if (stats.classSummary?.length) {
    ctx += `CLASS-WISE DETAILS:\n`;
    for (const c of stats.classSummary) {
      ctx += `Class ${c.class} (${c.students} students: ${(c.studentNames || []).join(', ')})\n`;
      if (c.attendancePct !== null) ctx += `  → Attendance this month: ${c.attendancePct}%\n`;
      if (c.pendingFees > 0) {
        ctx += `  → Pending Fees: ₹${Number(c.pendingFees).toLocaleString()} — Students with dues: ${(c.pendingFeeStudentNames || []).join(', ')}\n`;
      } else {
        ctx += `  → Pending Fees: None (all paid)\n`;
      }
    }
    ctx += '\n';
  }
  if (stats.pendingFeeStudents?.length) {
    ctx += `FEE PENDING — STUDENT-WISE:\n`;
    for (const p of stats.pendingFeeStudents) {
      ctx += `• ${p.name} (Class ${p.class}${p.section ? '-' + p.section : ''}): ₹${Number(p.amount).toLocaleString()} pending`;
      if (p.items?.length) ctx += ` [${p.items.join(', ')}]`;
      ctx += '\n';
    }
    ctx += '\n';
  } else {
    ctx += `FEE PENDING: No pending fees found.\n\n`;
  }
  if (stats.lowAttendanceStudents?.length) {
    ctx += `LOW ATTENDANCE STUDENTS (below 75%):\n`;
    for (const s of stats.lowAttendanceStudents) {
      ctx += `• ${s.name} (Class ${s.class}): ${s.pct}% attendance\n`;
    }
    ctx += '\n';
  }
  ctx += `=== END OF SCHOOL DATA ===\n\n`;
  ctx +=
    'Using the exact data above, answer the following question. If the data contains the answer, state it directly with names and amounts. Do not say data is unavailable if it is listed above.\n\nQuestion: ';
  return ctx;
}

async function aiPost(question: string, subject = 'general', extra?: Record<string, unknown>) {
  const { data } = await api.post('/ai/study-assistant', { question, subject, ...extra });
  return data.data?.answer || data.answer || '';
}

async function handleTutorSend() {
  if (!tutorInput.value.trim()) return;
  const msg = tutorInput.value.trim();
  tutorInput.value = '';
  tutorMessages.value.push({ role: 'user', text: msg });
  loading.value = true;
  try {
    const reply = await aiPost(msg, tutorSubject.value);
    tutorMessages.value.push({ role: 'ai', text: reply || "I'm here to help!" });
  } catch (err: unknown) {
    message.error(aiErrorMessage(err, 'AI Tutor failed. Please try again.'));
  } finally {
    loading.value = false;
  }
}

async function handleGenerateQuiz() {
  if (!quizSubject.value.trim() || !quizTopic.value.trim()) {
    message.error('Fill in subject and topic.');
    return;
  }
  loading.value = true;
  quizResult.value = [];
  Object.keys(quizAnswers).forEach((k) => delete quizAnswers[Number(k)]);
  try {
    const { data } = await api.post('/ai/generate-quiz', {
      subject: quizSubject.value,
      topic: quizTopic.value,
      count: parseInt(quizCount.value, 10),
    });
    const qs = data.data?.questions;
    quizResult.value = Array.isArray(qs) ? qs : [];
    if (!quizResult.value.length) message.warning('No questions returned. Try again.');
  } catch (err: unknown) {
    message.error(aiErrorMessage(err, 'Failed to generate quiz.'));
  } finally {
    loading.value = false;
  }
}

function answerClass(q: QuizQuestion, i: number, opt: string) {
  if (!quizAnswers[i] || quizAnswers[i] !== opt) return '';
  const correctKey = q.correct || q.answer || '';
  const isCorrect =
    opt === correctKey || opt.startsWith(correctKey + ')') || opt.startsWith(correctKey + '.');
  return isCorrect ? 'ok' : 'bad';
}

async function handleHomeworkHelp() {
  if (!hwQuestion.value.trim()) {
    message.error('Enter your question.');
    return;
  }
  loading.value = true;
  hwSolution.value = '';
  try {
    hwSolution.value = await aiPost(hwQuestion.value, hwSubject.value || 'general');
  } catch (err: unknown) {
    message.error(aiErrorMessage(err, 'Failed to get homework help.'));
  } finally {
    loading.value = false;
  }
}

async function handleGenerateNotice() {
  if (!noticeType.value.trim() || !noticeDetails.value.trim()) {
    message.error('Fill in type and details.');
    return;
  }
  loading.value = true;
  noticeResult.value = '';
  try {
    const { data } = await api.post('/ai/generate-notice', {
      topic: noticeType.value,
      details: noticeDetails.value,
    });
    noticeResult.value = data.data?.notice || '';
  } catch (err: unknown) {
    message.error(aiErrorMessage(err, 'Failed to generate notice.'));
  } finally {
    loading.value = false;
  }
}

async function handleInsightSend(question?: string) {
  const msg = (question ?? insightInput.value).trim();
  if (!msg) return;
  insightInput.value = '';
  insightMessages.value.push({ role: 'user', text: msg });
  loading.value = true;
  try {
    const history = insightMessages.value.slice(0, -1).map((m) => ({
      role: m.role === 'ai' ? 'assistant' : 'user',
      content: m.text,
    }));
    const reply = await aiPost(msg, 'school management', {
      schoolContext: insightContext(schoolStats.value),
      conversationHistory: history,
    });
    insightMessages.value.push({ role: 'ai', text: reply || 'How can I help you?' });
  } catch (err: unknown) {
    message.error(aiErrorMessage(err, 'AI failed to respond.'));
  } finally {
    loading.value = false;
  }
}

function addRcSubject() {
  rcSubjects.value.push({ id: String(Date.now()), name: '', marks: null, total: 100 });
}
function removeRcSubject(id: string) {
  rcSubjects.value = rcSubjects.value.filter((s) => s.id !== id);
}

async function handleReportCard() {
  if (!rcStudent.value.trim()) {
    message.error('Enter student name.');
    return;
  }
  const filled = rcSubjects.value.filter((s) => s.name.trim() && s.marks != null);
  if (!filled.length) {
    message.error('Add at least one subject with marks.');
    return;
  }
  loading.value = true;
  rcComment.value = '';
  try {
    const subjectLine = filled.map((s) => `${s.name}: ${s.marks}/${s.total}`).join(', ');
    const behaviorLabels: Record<string, string> = {
      excellent: 'excellent behavior and discipline',
      good: 'good conduct and attitude',
      average: 'satisfactory conduct',
      needsImprovement: 'behavior that needs improvement',
    };
    const prompt = `Write a professional report card comment for a school student.

Student: ${rcStudent.value}
Class: ${rcClass.value || 'Not specified'}
Term: ${rcTerm.value || 'This term'}
Attendance: ${rcAttendance.value != null ? rcAttendance.value + '%' : 'Not specified'}
Conduct: ${behaviorLabels[rcBehavior.value] || 'good'}
Subject Performance: ${subjectLine}

Write a warm, professional 3–4 sentence comment that:
1. Summarises overall academic performance
2. Highlights specific strengths (reference subjects where appropriate)
3. Notes areas for improvement constructively
4. Ends with encouragement

Reply with only the comment text — no heading, no formatting marks.`;
    rcComment.value = await aiPost(prompt, 'education');
  } catch (err: unknown) {
    message.error(aiErrorMessage(err, 'Failed to generate comment.'));
  } finally {
    loading.value = false;
  }
}

async function handleFeeLetter() {
  if (!flParent.value.trim() || !flStudent.value.trim() || flAmount.value == null) {
    message.error('Enter parent name, student name and amount.');
    return;
  }
  loading.value = true;
  flLetter.value = '';
  try {
    const toneMap: Record<string, string> = {
      polite: 'polite and understanding',
      firm: 'firm and assertive',
      final: 'urgent — this is a final notice before escalation',
    };
    const due = flDueDate.value ? flDueDate.value.format('DD MMM YYYY') : 'at the earliest';
    const prompt = `Draft a professional school fee reminder letter.

Parent Name: ${flParent.value}
Student Name: ${flStudent.value}
Class: ${flClass.value || 'Not specified'}
Fee Type: ${flFeeType.value || 'School Fees'}
Amount Due: ₹${flAmount.value}
Due Date: ${due}
Tone: ${toneMap[flTone.value] || 'polite'}

The letter must:
• Be from the School Administration
• Be formal and professional
• Clearly state the outstanding amount and due date
• Include a request for prompt payment
• For firm/final tone — mention consequences (late fee, admission hold)
• End with [School Name], [Principal Name], [Contact] as placeholders

Write only the complete letter — no extra commentary.`;
    flLetter.value = await aiPost(prompt, 'school administration');
  } catch (err: unknown) {
    message.error(aiErrorMessage(err, 'Failed to generate letter.'));
  } finally {
    loading.value = false;
  }
}

async function handleEventPlan() {
  if (!epName.value.trim() || !epType.value) {
    message.error('Enter event name and type.');
    return;
  }
  loading.value = true;
  epPlan.value = '';
  try {
    const dateStr = epDate.value ? epDate.value.format('DD MMM YYYY') : 'To be confirmed';
    const prompt = `Create a detailed school event plan.

Event Name: ${epName.value}
Event Type: ${epType.value}
Date: ${dateStr}
Expected Participants: ${epParticipants.value || 'Not specified'}
Estimated Budget: ${epBudget.value != null ? '₹' + epBudget.value : 'Not specified'}

Provide a structured plan with:
1. Event Objectives
2. Full Day Timeline (hour-by-hour schedule)
3. Resources & Materials Required
4. Roles & Responsibilities (Principal, Teachers, Students, Support Staff)
5. Budget Breakdown (if budget provided)
6. Pre-Event Checklist
7. Post-Event Actions

Format with clear headings and bullet points.`;
    epPlan.value = await aiPost(prompt, 'event planning');
  } catch (err: unknown) {
    message.error(aiErrorMessage(err, 'Failed to generate event plan.'));
  } finally {
    loading.value = false;
  }
}

function aiErrorMessage(err: unknown, fallback: string) {
  const ax = err as { response?: { data?: { error?: { message?: string } } } };
  return ax.response?.data?.error?.message || fallback;
}
</script>

<style scoped>
.tools-label {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #8c8c8c;
  margin-bottom: 8px;
}
.tool-btn {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  margin-bottom: 8px;
  border: 1px solid #f0f0f0;
  border-radius: 12px;
  background: #fff;
  cursor: pointer;
  text-align: left;
  transition: all 0.15s;
}
.tool-btn:hover {
  border-color: #0f5c4c55;
  background: #f6fbf9;
}
.tool-btn.active {
  border-color: #0f5c4c;
  background: #f0f7f5;
}
.tool-icon {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  display: grid;
  place-items: center;
  background: #e8f3ef;
  color: #0f5c4c;
}
.tool-icon.active {
  background: #0f5c4c;
  color: #fff;
}
.panel-title {
  display: flex;
  align-items: center;
  gap: 12px;
}
.panel-title small {
  display: block;
  font-weight: 400;
  color: #8c8c8c;
  font-size: 12px;
}
.panel-icon {
  width: 36px;
  height: 36px;
  border-radius: 8px;
  background: #0f5c4c;
  color: #fff;
  display: grid;
  place-items: center;
  flex-shrink: 0;
}
.chat-panel :deep(.ant-card-body) {
  display: flex;
  flex-direction: column;
  height: 560px;
  padding: 0;
}
.chat-panel.tall :deep(.ant-card-body) {
  height: 620px;
}
.stats-strip {
  padding: 10px 16px;
  border-bottom: 1px solid #f0f0f0;
  background: #fafafa;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  font-size: 12px;
}
.messages {
  flex: 1;
  overflow: auto;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.prompts {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  margin: auto;
}
.bubble-row {
  display: flex;
}
.bubble-row.user {
  justify-content: flex-end;
}
.bubble-row.ai {
  justify-content: flex-start;
}
.bubble-stack {
  display: flex;
  flex-direction: column;
  max-width: 82%;
  gap: 2px;
}
.bubble-stack.wide {
  max-width: 96%;
}
.bubble-stack.user {
  align-items: flex-end;
}
.bubble-stack.ai {
  align-items: flex-start;
}
.bubble-stack .bubble {
  max-width: 100%;
}
.bubble {
  max-width: 82%;
  padding: 10px 14px;
  border-radius: 16px;
  font-size: 14px;
  word-break: break-word;
}
.bubble.user {
  background: #0f5c4c;
  color: #fff;
  border-bottom-right-radius: 4px;
  white-space: pre-wrap;
}
.bubble.ai {
  background: #f5f5f5;
  color: #1f1f1f;
  border-bottom-left-radius: 4px;
}
.bubble.ai.wide {
  max-width: 96%;
}
.bubble.muted {
  color: #8c8c8c;
}
.composer {
  display: flex;
  gap: 8px;
  padding: 12px 16px;
  border-top: 1px solid #f0f0f0;
}
.quiz-list {
  margin-top: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.q-title {
  font-weight: 600;
  margin-bottom: 8px;
}
.correct-hint {
  margin-top: 8px;
  font-size: 12px;
  color: #8c8c8c;
}
.ok {
  color: #389e0d;
  font-weight: 600;
}
.bad {
  color: #cf1322;
  font-weight: 600;
}
.result-card {
  margin-top: 16px;
}
.result-label {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: #8c8c8c;
}
.result-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}
.quiz-actions {
  margin-bottom: 4px;
}
.subj-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
  font-size: 13px;
}
.subj-row {
  display: grid;
  grid-template-columns: 1fr 90px 90px auto;
  gap: 8px;
  margin-bottom: 8px;
  align-items: center;
}
.muted {
  color: #8c8c8c;
}
</style>
