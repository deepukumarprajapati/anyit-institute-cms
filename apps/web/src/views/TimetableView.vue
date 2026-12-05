<template>
  <div class="tt-page">
    <div class="page-header">
      <div>
        <h1>Weekly Timetable</h1>
        <p>
          {{
            canManage
              ? 'View and manage class schedules'
              : 'Class schedule for the week'
          }}
        </p>
      </div>
      <a-space wrap>
        <a-select
          v-model:value="selectedSectionId"
          style="min-width: 180px"
          placeholder="Select class section"
          :options="sectionOptions"
          show-search
          option-filter-prop="label"
          @change="onSectionChange"
        />
        <a-button v-if="canManage" @click="manageOpen = true">
          <SettingOutlined /> Manage Periods
        </a-button>
      </a-space>
    </div>

    <div v-if="uniqueSubjects.length" class="chips">
      <a-checkable-tag
        v-for="subj in uniqueSubjects"
        :key="subj"
        :checked="filterSubject === subj"
        :style="chipStyle(subj, filterSubject === subj)"
        @change="(c: boolean) => (filterSubject = c ? subj : null)"
      >
        {{ subj }}
      </a-checkable-tag>
    </div>

    <a-card :bordered="true" class="grid-card">
      <div class="table-wrap">
        <table class="tt-table">
          <thead>
            <tr>
              <th class="time-col">
                <ClockCircleOutlined /> Time
              </th>
              <th
                v-for="day in DAYS"
                :key="day"
                :class="{ today: day === today }"
              >
                {{ day }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="periodsLoading || loading">
              <td :colspan="7" class="empty">Loading timetable…</td>
            </tr>
            <tr v-else-if="!periods.length">
              <td :colspan="7" class="empty">
                {{
                  canManage
                    ? 'No periods configured. Click “Manage Periods” to add periods.'
                    : 'No periods configured yet.'
                }}
              </td>
            </tr>
            <tr
              v-for="period in periods"
              :key="period._id"
              :class="{ break: period.isBreak }"
            >
              <td class="time-col">
                <div class="p-label">{{ period.label }}</div>
                <div class="p-time">{{ period.startTime }} – {{ period.endTime }}</div>
              </td>
              <td
                v-for="day in DAYS"
                :key="day"
                :class="{ 'today-col': day === today }"
              >
                <template v-if="period.isBreak">
                  <span class="break-label">{{ period.label }}</span>
                </template>
                <template v-else>
                  <div
                    v-if="cell(day, period.periodNumber!)"
                    class="cell"
                    :class="{
                      clickable: canManage,
                      dimmed:
                        filterSubject !== null &&
                        cell(day, period.periodNumber!)!.subject !== filterSubject,
                      current:
                        day === today && period.periodNumber === currentPeriod,
                    }"
                    :style="
                      filterSubject !== null &&
                      cell(day, period.periodNumber!)!.subject !== filterSubject
                        ? undefined
                        : subjectStyle(cell(day, period.periodNumber!)!.subject)
                    "
                    @click="openEdit(day, period.periodNumber!)"
                  >
                    <p class="subj">{{ cell(day, period.periodNumber!)!.subject }}</p>
                    <p v-if="staffName(cell(day, period.periodNumber!)!)" class="meta">
                      {{ staffName(cell(day, period.periodNumber!)!) }}
                    </p>
                    <a-tag
                      v-if="day === today && period.periodNumber === currentPeriod"
                      color="green"
                      class="now-tag"
                    >NOW</a-tag>
                  </div>
                  <div
                    v-else
                    class="cell empty-cell"
                    :class="{ clickable: canManage }"
                    @click="openEdit(day, period.periodNumber!)"
                  >
                    —
                  </div>
                </template>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </a-card>

    <a-row :gutter="12" class="stats">
      <a-col :xs="12" :sm="6" v-for="s in summaryStats" :key="s.label">
        <a-card size="small">
          <div class="stat">
            <div class="stat-icon"><CalendarOutlined /></div>
            <div>
              <div class="stat-val">{{ s.value }}</div>
              <div class="stat-label">{{ s.label }}</div>
            </div>
          </div>
        </a-card>
      </a-col>
    </a-row>

    <!-- Edit cell -->
    <a-modal
      v-model:open="editOpen"
      :title="editTitle"
      :confirm-loading="saving"
      ok-text="Save"
      :ok-button-props="{ disabled: !editSubject.trim() }"
      @ok="handleSave"
    >
      <a-form layout="vertical">
        <a-form-item label="Subject" required>
          <a-select
            v-if="subjects.length"
            v-model:value="editSubject"
            show-search
            placeholder="Select subject…"
            :options="subjects.map((s) => ({ value: s.name, label: `${s.name} (${s.code})` }))"
          />
          <a-input
            v-else
            v-model:value="editSubject"
            placeholder="e.g. Mathematics"
            :maxlength="80"
          />
        </a-form-item>
        <a-form-item label="Teacher (optional)">
          <a-select
            v-model:value="editStaffId"
            allow-clear
            show-search
            placeholder="Select teacher"
            option-filter-prop="label"
            :options="staffOptions"
          />
        </a-form-item>
      </a-form>
      <template #footer>
        <div class="modal-footer">
          <a-button
            v-if="editCell?.entry"
            danger
            :loading="saving"
            @click="handleDeleteEntry"
          >
            <DeleteOutlined /> Clear
          </a-button>
          <div class="spacer" />
          <a-button @click="editOpen = false">Cancel</a-button>
          <a-button type="primary" :loading="saving" :disabled="!editSubject.trim()" @click="handleSave">
            Save
          </a-button>
        </div>
      </template>
    </a-modal>

    <!-- Manage periods -->
    <a-modal v-model:open="manageOpen" title="Manage Periods" :footer="null" width="560px">
      <div class="period-list">
        <a-empty v-if="!periods.length" description="No periods yet. Add your first period below." />
        <div
          v-for="p in periods"
          :key="p._id"
          class="period-row"
          :class="{ 'is-break': p.isBreak }"
        >
          <div class="period-num">{{ p.isBreak ? '—' : p.periodNumber }}</div>
          <div class="period-info">
            <div class="p-label">{{ p.label }}</div>
            <div class="p-time">
              {{ p.startTime }} – {{ p.endTime }}
              <span v-if="p.isBreak" class="break-hint">break</span>
            </div>
          </div>
          <a-button type="text" danger @click="handleDeletePeriod(p._id)">
            <DeleteOutlined />
          </a-button>
        </div>
      </div>

      <a-divider />
      <p class="add-title">Add New Row</p>
      <a-form layout="vertical">
        <a-form-item label="Label">
          <a-input v-model:value="newLabel" placeholder="e.g. Period 8, Lunch, Assembly" :maxlength="40" />
        </a-form-item>
        <a-row :gutter="12">
          <a-col :span="12">
            <a-form-item label="Start Time">
              <a-input v-model:value="newStart" type="time" />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="End Time">
              <a-input v-model:value="newEnd" type="time" />
            </a-form-item>
          </a-col>
        </a-row>
        <a-checkbox v-model:checked="newIsBreak">
          This is a break / lunch (not editable in timetable)
        </a-checkbox>
        <a-button
          type="primary"
          block
          style="margin-top: 12px"
          :loading="addingPeriod"
          :disabled="!newLabel.trim() || !newStart || !newEnd"
          @click="handleAddPeriod"
        >
          <PlusOutlined /> Add Period
        </a-button>
      </a-form>
    </a-modal>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { message } from 'ant-design-vue';
import {
  CalendarOutlined,
  ClockCircleOutlined,
  DeleteOutlined,
  PlusOutlined,
  SettingOutlined,
} from '@ant-design/icons-vue';
import api from '@/lib/api';
import { useAuthStore } from '@/stores/auth';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

type SchoolPeriod = {
  _id: string;
  label: string;
  startTime: string;
  endTime: string;
  isBreak: boolean;
  periodNumber: number | null;
  order: number;
};

type TTEntry = {
  _id: string;
  day: string;
  periodNumber: number;
  subject: string;
  staffId?: { _id: string; firstName: string; lastName?: string } | null;
  classId?: { _id: string; name: string } | null;
  sectionId?: { _id: string; name: string } | null;
};

type SectionOpt = {
  _id: string;
  name: string;
  classId?: { _id: string; name: string } | string;
};

const SUBJECT_COLORS: Record<string, { bg: string; color: string; border: string }> = {
  Mathematics: { bg: '#e8f3ef', color: '#0f5c4c', border: '#b7d9ce' },
  English: { bg: '#e6f4ff', color: '#0958d9', border: '#91caff' },
  Science: { bg: '#f6ffed', color: '#389e0d', border: '#b7eb8f' },
  History: { bg: '#fff7e6', color: '#d46b08', border: '#ffd591' },
  Geography: { bg: '#e6fffb', color: '#08979c', border: '#87e8de' },
  Computer: { bg: '#f0f5ff', color: '#2f54eb', border: '#adc6ff' },
  Art: { bg: '#f9f0ff', color: '#722ed1', border: '#d3adf7' },
  Music: { bg: '#fffbe6', color: '#d48806', border: '#ffe58f' },
  Library: { bg: '#e6fffb', color: '#13c2c2', border: '#87e8de' },
};

const FALLBACK = [
  { bg: '#e6f4ff', color: '#1677ff', border: '#91caff' },
  { bg: '#f9f0ff', color: '#722ed1', border: '#d3adf7' },
  { bg: '#fff0f6', color: '#c41d7f', border: '#ffadd2' },
  { bg: '#f6ffed', color: '#52c41a', border: '#b7eb8f' },
  { bg: '#fff7e6', color: '#fa8c16', border: '#ffd591' },
];

const auth = useAuthStore();
const canManage = computed(() => auth.can('timetable.manage'));

const today = new Date().toLocaleDateString('en-US', { weekday: 'long' });

const periods = ref<SchoolPeriod[]>([]);
const periodsLoading = ref(true);
const sections = ref<SectionOpt[]>([]);
const selectedSectionId = ref<string | undefined>(undefined);
const staffList = ref<{ _id: string; firstName: string; lastName?: string }[]>([]);
const subjects = ref<{ _id: string; name: string; code: string }[]>([]);
const entries = ref<TTEntry[]>([]);
const loading = ref(false);
const filterSubject = ref<string | null>(null);

const editOpen = ref(false);
const editCell = ref<{ day: string; periodNumber: number; entry?: TTEntry } | null>(null);
const editSubject = ref('');
const editStaffId = ref<string | undefined>(undefined);
const saving = ref(false);

const manageOpen = ref(false);
const newLabel = ref('');
const newStart = ref('');
const newEnd = ref('');
const newIsBreak = ref(false);
const addingPeriod = ref(false);

const sectionOptions = computed(() =>
  sections.value.map((s) => {
    const cls =
      typeof s.classId === 'object' && s.classId
        ? s.classId.name
        : '';
    return {
      value: s._id,
      label: cls ? `${cls} – ${s.name}` : s.name,
    };
  })
);

const staffOptions = computed(() =>
  staffList.value.map((t) => ({
    value: t._id,
    label: [t.firstName, t.lastName].filter(Boolean).join(' '),
  }))
);

const grid = computed(() => {
  const g: Record<string, Record<number, TTEntry>> = {};
  for (const e of entries.value) {
    if (!g[e.day]) g[e.day] = {};
    g[e.day][e.periodNumber] = e;
  }
  return g;
});

function cell(day: string, periodNumber: number) {
  return grid.value[day]?.[periodNumber];
}

const uniqueSubjects = computed(() =>
  [...new Set(entries.value.map((e) => e.subject))].sort()
);

const uniqueStaffCount = computed(
  () => new Set(entries.value.filter((e) => e.staffId).map((e) => e.staffId!._id)).size
);

const summaryStats = computed(() => [
  { label: 'Total Periods', value: String(entries.value.length) },
  { label: 'Subjects', value: String(uniqueSubjects.value.length) },
  { label: 'Teachers', value: String(uniqueStaffCount.value) },
  { label: 'Period Rows', value: String(periods.value.filter((p) => !p.isBreak).length) },
]);

function timeToMins(t: string) {
  const [h, m] = t.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

const currentPeriod = computed(() => {
  const now = new Date().getHours() * 60 + new Date().getMinutes();
  for (const p of periods.value) {
    if (!p.isBreak && p.periodNumber != null) {
      const s = timeToMins(p.startTime);
      const e = timeToMins(p.endTime);
      if (now >= s && now < e) return p.periodNumber;
    }
  }
  return null;
});

function subjectPalette(subject: string) {
  if (SUBJECT_COLORS[subject]) return SUBJECT_COLORS[subject];
  const idx = Math.max(0, uniqueSubjects.value.indexOf(subject)) % FALLBACK.length;
  return FALLBACK[idx];
}

function subjectStyle(subject: string) {
  const c = subjectPalette(subject);
  return {
    background: c.bg,
    color: c.color,
    borderColor: c.border,
  };
}

function chipStyle(subject: string, active: boolean) {
  const c = subjectPalette(subject);
  return {
    background: c.bg,
    color: c.color,
    border: `1px solid ${c.border}`,
    outline: active ? `2px solid ${c.color}` : undefined,
  };
}

function staffName(entry: TTEntry) {
  if (!entry.staffId) return '';
  return [entry.staffId.firstName, entry.staffId.lastName].filter(Boolean).join(' ');
}

const editTitle = computed(() => {
  if (!editCell.value) return '';
  return `${editCell.value.entry ? 'Edit' : 'Add'} Entry — ${editCell.value.day} · Period ${editCell.value.periodNumber}`;
});

async function loadPeriods() {
  periodsLoading.value = true;
  try {
    const { data } = await api.get('/periods');
    periods.value = data.data || [];
  } catch {
    periods.value = [];
  } finally {
    periodsLoading.value = false;
  }
}

async function loadTimetable() {
  if (!selectedSectionId.value) {
    entries.value = [];
    return;
  }
  loading.value = true;
  try {
    const { data } = await api.get(`/timetable/section/${selectedSectionId.value}`);
    entries.value = data.data || [];
  } catch {
    entries.value = [];
  } finally {
    loading.value = false;
  }
}

function onSectionChange() {
  filterSubject.value = null;
  void loadTimetable();
}

function openEdit(day: string, periodNumber: number) {
  if (!canManage.value) return;
  const entry = cell(day, periodNumber);
  editCell.value = { day, periodNumber, entry };
  editSubject.value = entry?.subject ?? '';
  editStaffId.value = entry?.staffId?._id;
  editOpen.value = true;
}

async function handleSave() {
  if (!editCell.value || !editSubject.value.trim() || !selectedSectionId.value) return;
  saving.value = true;
  try {
    await api.post('/timetable', {
      sectionId: selectedSectionId.value,
      staffId: editStaffId.value || null,
      day: editCell.value.day,
      periodNumber: editCell.value.periodNumber,
      subject: editSubject.value.trim(),
    });
    await loadTimetable();
    editOpen.value = false;
    message.success('Timetable saved.');
  } catch {
    message.error('Failed to save.');
  } finally {
    saving.value = false;
  }
}

async function handleDeleteEntry() {
  if (!editCell.value?.entry) return;
  saving.value = true;
  try {
    await api.delete(`/timetable/${editCell.value.entry._id}`);
    entries.value = entries.value.filter((e) => e._id !== editCell.value!.entry!._id);
    editOpen.value = false;
    message.success('Entry removed.');
  } catch {
    message.error('Failed to delete.');
  } finally {
    saving.value = false;
  }
}

async function handleAddPeriod() {
  if (!newLabel.value.trim() || !newStart.value || !newEnd.value) {
    message.error('Label, start time and end time are required.');
    return;
  }
  addingPeriod.value = true;
  try {
    await api.post('/periods', {
      label: newLabel.value.trim(),
      startTime: newStart.value,
      endTime: newEnd.value,
      isBreak: newIsBreak.value,
    });
    newLabel.value = '';
    newStart.value = '';
    newEnd.value = '';
    newIsBreak.value = false;
    await loadPeriods();
    message.success('Period added.');
  } catch {
    message.error('Failed to add period.');
  } finally {
    addingPeriod.value = false;
  }
}

async function handleDeletePeriod(id: string) {
  try {
    await api.delete(`/periods/${id}`);
    await loadPeriods();
    message.success('Period removed.');
  } catch {
    message.error('Failed to remove period.');
  }
}

onMounted(async () => {
  await loadPeriods();

  try {
    const { data } = await api.get('/sections');
    sections.value = data.data || [];
    if (sections.value.length && !selectedSectionId.value) {
      selectedSectionId.value = sections.value[0]._id;
    }
  } catch {
    sections.value = [];
  }

  if (canManage.value) {
    try {
      const [{ data: staffRes }, { data: subRes }] = await Promise.all([
        api.get('/staff', { params: { limit: 100 } }),
        api.get('/subjects'),
      ]);
      staffList.value = staffRes.data || [];
      subjects.value = subRes.data || [];
    } catch {
      /* optional */
    }
  }

  await loadTimetable();
});

watch(selectedSectionId, () => {
  void loadTimetable();
});
</script>

<style scoped>
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}
.grid-card :deep(.ant-card-body) {
  padding: 0;
}
.table-wrap {
  overflow-x: auto;
}
.tt-table {
  width: 100%;
  min-width: 900px;
  border-collapse: collapse;
}
.tt-table th {
  padding: 12px;
  text-align: center;
  font-size: 11px;
  font-weight: 650;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: #8c8c8c;
  background: #fafafa;
  border-bottom: 1px solid #f0f0f0;
}
.tt-table th.today {
  color: #0f5c4c;
  background: #f0f7f5;
}
.tt-table th.time-col,
.tt-table td.time-col {
  text-align: left;
  width: 140px;
  padding: 12px;
}
.tt-table td {
  padding: 6px;
  border-bottom: 1px solid #f0f0f0;
  vertical-align: top;
}
.tt-table td.today-col {
  background: rgba(15, 92, 76, 0.02);
}
.tt-table tr.break {
  background: #fafafa;
}
.p-label {
  font-size: 12px;
  font-weight: 650;
}
.p-time {
  font-size: 11px;
  color: #8c8c8c;
}
.break-label {
  display: block;
  text-align: center;
  font-size: 12px;
  font-style: italic;
  color: #8c8c8c;
  padding: 12px 0;
}
.cell {
  border: 1px solid #f0f0f0;
  border-radius: 12px;
  padding: 10px;
  text-align: center;
  min-height: 48px;
  transition: transform 0.15s, box-shadow 0.15s;
}
.cell.clickable {
  cursor: pointer;
}
.cell.clickable:hover {
  transform: scale(1.02);
}
.cell.dimmed {
  opacity: 0.35;
  background: #f5f5f5 !important;
  color: #8c8c8c !important;
}
.cell.current {
  box-shadow: 0 0 0 2px #0f5c4c;
}
.cell.empty-cell {
  display: flex;
  align-items: center;
  justify-content: center;
  color: #d9d9d9;
  border-style: dashed;
}
.cell.empty-cell.clickable:hover {
  background: #f0f7f5;
}
.subj {
  margin: 0;
  font-size: 12px;
  font-weight: 650;
  line-height: 1.3;
}
.meta {
  margin: 2px 0 0;
  font-size: 10px;
  opacity: 0.75;
}
.now-tag {
  margin-top: 4px;
  font-size: 10px;
  line-height: 16px;
}
.empty {
  text-align: center;
  padding: 32px;
  color: #8c8c8c;
}
.stats {
  margin-top: 12px;
}
.stat {
  display: flex;
  align-items: center;
  gap: 12px;
}
.stat-icon {
  width: 36px;
  height: 36px;
  border-radius: 8px;
  background: #e8f3ef;
  color: #0f5c4c;
  display: grid;
  place-items: center;
}
.stat-val {
  font-size: 18px;
  font-weight: 700;
}
.stat-label {
  font-size: 12px;
  color: #8c8c8c;
}
.modal-footer {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
}
.spacer {
  flex: 1;
}
.period-list {
  max-height: 260px;
  overflow: auto;
}
.period-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 10px;
  border: 1px solid #f0f0f0;
  border-radius: 8px;
  margin-bottom: 8px;
}
.period-row.is-break {
  background: #fafafa;
}
.period-num {
  width: 24px;
  text-align: center;
  font-family: ui-monospace, monospace;
  font-size: 12px;
  color: #8c8c8c;
}
.period-info {
  flex: 1;
  min-width: 0;
}
.break-hint {
  margin-left: 8px;
  color: #d46b08;
  font-style: italic;
}
.add-title {
  font-weight: 650;
  margin-bottom: 8px;
}
</style>
