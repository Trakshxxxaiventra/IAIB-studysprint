// Study plan (Pro tier): the AI-generated day-by-day plan from the Coach tab,
// persisted under its own localStorage key - a plan is disposable coaching
// material, NOT study data, so it never rides inside the StudyData snapshot or
// the cloud backup. Pure helpers live here (normalizePlan / togglePlanTask) so
// they can be unit-tested without a browser; the thin localStorage read/write
// wrappers are separate.

export const PLAN_STORAGE_KEY = 'studysprint.plan'

export interface PlanTask {
  /** What to do, one line, at most ~140 chars (server-clamped). */
  text: string
  /** Optional suggested minutes for this task, null when free-form. */
  minutes: number | null
  done: boolean
}

export interface PlanDay {
  /** Day label, e.g. "Today (Mon 9 Dec)" or "Day 3 - Wed 11 Dec". */
  label: string
  /** The one focus of that day, e.g. "Science - weak topic repair". */
  focus: string
  tasks: PlanTask[]
}

export interface StudyPlan {
  createdAt: string
  /** Short plan title from the model, e.g. "7-day exam sprint". */
  title: string
  days: PlanDay[]
}

const MAX_DAYS = 14
const MAX_TASKS_PER_DAY = 5

function normalizeTask(raw: unknown): PlanTask | null {
  if (typeof raw !== 'object' || raw === null) return null
  const t = raw as Record<string, unknown>
  if (typeof t.text !== 'string' || !t.text.trim()) return null
  const minutes =
    typeof t.minutes === 'number' && Number.isFinite(t.minutes) && t.minutes > 0
      ? Math.min(600, Math.round(t.minutes))
      : null
  return {
    text: t.text.trim().slice(0, 300),
    minutes,
    done: t.done === true,
  }
}

function normalizeDay(raw: unknown): PlanDay | null {
  if (typeof raw !== 'object' || raw === null) return null
  const d = raw as Record<string, unknown>
  if (typeof d.label !== 'string' || !d.label.trim()) return null
  const focus = typeof d.focus === 'string' ? d.focus.trim().slice(0, 200) : ''
  const tasks = Array.isArray(d.tasks)
    ? d.tasks.map(normalizeTask).filter((t): t is PlanTask => t !== null).slice(0, MAX_TASKS_PER_DAY)
    : []
  if (tasks.length === 0) return null
  return { label: d.label.trim().slice(0, 120), focus, tasks }
}

/**
 * Defensively normalize anything the server (or an old localStorage entry)
 * produced into a valid StudyPlan, or null when there is nothing usable.
 * Corrupt days/tasks are dropped - a single bad day never bricks the plan.
 */
export function normalizePlan(raw: unknown): StudyPlan | null {
  if (typeof raw !== 'object' || raw === null) return null
  const p = raw as Record<string, unknown>
  const days = Array.isArray(p.days)
    ? p.days.map(normalizeDay).filter((d): d is PlanDay => d !== null).slice(0, MAX_DAYS)
    : []
  if (days.length === 0) return null
  const title =
    typeof p.title === 'string' && p.title.trim() ? p.title.trim().slice(0, 120) : 'Study plan'
  return {
    createdAt: typeof p.createdAt === 'string' ? p.createdAt : new Date().toISOString(),
    title,
    days,
  }
}

/** Pure toggle: flip one task's done flag (plan, dayIndex, taskIndex). */
export function togglePlanTask(plan: StudyPlan, dayIndex: number, taskIndex: number): StudyPlan {
  return {
    ...plan,
    days: plan.days.map((day, di) =>
      di !== dayIndex
        ? day
        : {
            ...day,
            tasks: day.tasks.map((task, ti) =>
              ti !== taskIndex ? task : { ...task, done: !task.done }
            ),
          }
    ),
  }
}

/** Fraction of all tasks done, 0-100 (for the plan progress bar). */
export function planPercent(plan: StudyPlan): number {
  const all = plan.days.flatMap((d) => d.tasks)
  if (all.length === 0) return 0
  const done = all.filter((t) => t.done).length
  return Math.round((done / all.length) * 100)
}

// ---- thin localStorage wrappers (browser only) ----

export function loadPlan(): StudyPlan | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(PLAN_STORAGE_KEY)
    if (!raw) return null
    return normalizePlan(JSON.parse(raw))
  } catch {
    return null
  }
}

export function savePlan(plan: StudyPlan): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(PLAN_STORAGE_KEY, JSON.stringify(plan))
  } catch {
    // Plan persistence is best-effort, like the coach chat.
  }
}

export function clearPlan(): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.removeItem(PLAN_STORAGE_KEY)
  } catch {
    // Best-effort.
  }
}
