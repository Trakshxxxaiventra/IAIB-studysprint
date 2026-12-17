'use client'

// Insights (Pro tier): the long-range analytics the rolling-week dashboard
// cannot show - a 15-week heatmap, a 30-day trend, when in the day you
// actually study, whether confidence is drifting, and the all-time subject
// mix. Plus the two things a student (or a parent-teacher meeting) actually
// needs: a CSV export and a printable report.
//
// Every number comes from the pure functions in lib/insights.ts, recomputed
// from ALL records on every render - nothing is cached or stored.

import { useMemo, useState } from 'react'
import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  DoughnutController,
  Legend,
  LineController,
  LineElement,
  LinearScale,
  PointElement,
  Tooltip,
  type ChartOptions,
} from 'chart.js'
import { Bar, Doughnut, Line } from 'react-chartjs-2'
import { useStudy } from '@/components/StudyProvider'
import { StudyHeatmap } from '@/components/StudyHeatmap'
import { StatCard } from '@/components/StatCard'
import { BadgeGrid } from '@/components/Gamification'
import { WeeklyReview } from '@/components/WeeklyReview'
import {
  buildDailyMinutes,
  buildHeatmap,
  buildHourHistogram,
  buildSubjectShare,
  buildWeeklyConfidence,
  computeLifetimeStats,
  peakHourLabel,
  toCsv,
} from '@/lib/insights'
import { formatMinutes } from '@/lib/format'
import { computePersonalBests } from '@/lib/records'
import { colorForSubject } from '@/lib/subjects'
import { parseDateStr } from '@/lib/week'
import { ChartIcon, DownloadIcon, PrinterIcon, TimerIcon, TrophyIcon } from '@/components/Icons'

ChartJS.register(
  ArcElement,
  CategoryScale,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  BarElement,
  DoughnutController,
  Legend,
  Tooltip
)

// Record dates reuse the heatmap's own formatting approach (parseDateStr +
// toLocaleDateString): a fixed 'YYYY-MM-DD' parsed into a local Date is fully
// deterministic - no current-time dependency - so it is safe to call during
// render under cacheComponents. Renders as 'Dec 4'.
function prettyDay(dateStr: string): string {
  return parseDateStr(dateStr).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

// Range selector (Pro tier): drives the heatmap + daily-trend windows.
const RANGES = [
  { days: 7, weeks: 2, label: '7 days' },
  { days: 30, weeks: 5, label: '30 days' },
  { days: 90, weeks: 13, label: '90 days' },
  { days: 365, weeks: 26, label: 'All' },
] as const

type RangeValue = (typeof RANGES)[number]['days']

export default function InsightsPage() {
  const { hydrated, data, today, dashboard, levelInfo, badges } = useStudy()
  const [csvFlash, setCsvFlash] = useState<string | null>(null)
  const [range, setRange] = useState<RangeValue>(30)

  const activeRange = RANGES.find((r) => r.days === range) ?? RANGES[1]

  const dark = data.settings.theme === 'dark'
  const tickColor = dark ? '#8494ad' : '#64748b'
  const gridColor = dark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(148, 163, 184, 0.2)'

  const heat = useMemo(
    () => buildHeatmap(data.records, today, activeRange.weeks),
    [data.records, today, activeRange.weeks]
  )
  const daily = useMemo(
    () => buildDailyMinutes(data.records, today, activeRange.days),
    [data.records, today, activeRange.days]
  )
  const hours = useMemo(() => buildHourHistogram(data.records), [data.records])
  const confidence = useMemo(() => buildWeeklyConfidence(data.records, today, 8), [data.records, today])
  const share = useMemo(() => buildSubjectShare(data.records), [data.records])
  const lifetime = useMemo(
    () => computeLifetimeStats(data.records, data.reviews, data.flashcards, today),
    [data.records, data.reviews, data.flashcards, today]
  )
  const bests = useMemo(() => computePersonalBests(data), [data])

  function downloadCsv() {
    if (data.records.length === 0) return
    const csv = toCsv(data.records)
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `studysprint-sessions-${today}.csv`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
    setCsvFlash(`${data.records.length} sessions exported.`)
    setTimeout(() => setCsvFlash(null), 3000)
  }

  // ---- chart data / options ----

  const dailyOptions: ChartOptions<'line'> = {
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: 250 },
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          title: (items) => items[0]?.label ?? '',
          label: (item) => `${formatMinutes(Number(item.raw))} studied`,
        },
      },
    },
    scales: {
      x: {
        grid: { display: false },
        border: { display: false },
        ticks: {
          color: tickColor,
          font: { size: 10 },
          maxTicksLimit: 10,
          callback: (value, index) => {
            const point = daily[index]
            return point ? point.date.slice(5) : ''
          },
        },
      },
      y: {
        beginAtZero: true,
        grid: { color: gridColor },
        border: { display: false },
        ticks: {
          color: tickColor,
          font: { size: 10 },
          callback: (value) => formatMinutes(Number(value)),
        },
      },
    },
  }

  const hourOptions: ChartOptions<'bar'> = {
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: 250 },
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          title: (items) => {
            const h = Number(items[0]?.label)
            const fmt = (x: number) => `${((x + 11) % 12) + 1}${x < 12 ? 'am' : 'pm'}`
            return `${fmt(h)}-${fmt(h + 1)}`
          },
          label: (item) => `${item.raw} ${Number(item.raw) === 1 ? 'session' : 'sessions'} logged`,
        },
      },
    },
    scales: {
      x: {
        grid: { display: false },
        border: { display: false },
        ticks: {
          color: tickColor,
          font: { size: 10 },
          autoSkip: true,
          maxTicksLimit: 8,
          callback: (value, index) => {
            const h = Number(index)
            const fmt = (x: number) => `${((x + 11) % 12) + 1}${x < 12 ? 'am' : 'pm'}`
            return h % 3 === 0 ? fmt(h) : ''
          },
        },
      },
      y: {
        beginAtZero: true,
        grid: { color: gridColor },
        border: { display: false },
        ticks: { color: tickColor, font: { size: 10 }, precision: 0 },
      },
    },
  }

  const confidenceOptions: ChartOptions<'line'> = {
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: 250 },
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          title: (items) => `week ending ${items[0]?.label}`,
          label: (item) =>
            item.raw === null ? 'no sessions that week' : `average confidence ${item.raw}/5`,
        },
      },
    },
    scales: {
      x: {
        grid: { display: false },
        border: { display: false },
        ticks: {
          color: tickColor,
          font: { size: 10 },
          maxTicksLimit: 8,
          callback: (value, index) => confidence[index]?.date.slice(5) ?? '',
        },
      },
      y: {
        min: 0,
        max: 5,
        grid: { color: gridColor },
        border: { display: false },
        ticks: { color: tickColor, font: { size: 10 }, stepSize: 1 },
      },
    },
  }

  const donutOptions: ChartOptions<'doughnut'> = {
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: 250 },
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          label: (item) => {
            const s = share[item.dataIndex]
            return s ? `${s.subject}: ${formatMinutes(s.minutes)} (${s.percent}%)` : ''
          },
        },
      },
    },
    cutout: '62%',
  }

  if (!hydrated) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <p className="text-sm text-slate-500">Crunching your history...</p>
      </div>
    )
  }

  const hasData = data.records.length > 0

  // The seven all-time records for the Personal records section. Every value
  // comes straight from computePersonalBests; date sub-lines share the short
  // 'Dec 4' format the heatmap labels already use.
  const recordCards = [
    {
      label: 'Longest streak',
      value: `${bests.longestStreakDays} ${bests.longestStreakDays === 1 ? 'day' : 'days'}`,
      sub: bests.longestStreakEnd
        ? `ended ${prettyDay(bests.longestStreakEnd)}`
        : 'log a session to start one',
    },
    {
      label: 'Best study day',
      value: formatMinutes(bests.bestDayMinutes),
      sub: bests.bestDayDate ? prettyDay(bests.bestDayDate) : 'no sessions logged yet',
    },
    {
      label: 'Biggest week',
      value: formatMinutes(bests.biggest7DaysMinutes),
      sub: bests.biggest7DaysEnd
        ? `7 days ending ${prettyDay(bests.biggest7DaysEnd)}`
        : 'no study window yet',
    },
    {
      label: 'Longest session',
      value: formatMinutes(bests.biggestSessionMinutes),
      sub:
        bests.biggestSessionSubject && bests.biggestSessionDate
          ? `${bests.biggestSessionSubject} on ${prettyDay(bests.biggestSessionDate)}`
          : 'no sessions logged yet',
    },
    {
      label: 'Most reviews in a day',
      value: String(bests.mostReviewsInDay),
      sub: 'cards reviewed',
    },
    {
      label: 'Focus blocks finished',
      value: String(bests.timerBlocks),
      sub: 'auto-logged by the timer',
    },
    {
      label: 'Average session',
      value: formatMinutes(bests.averageSessionMinutes),
      sub: `across ${bests.totalSessions} ${bests.totalSessions === 1 ? 'session' : 'sessions'}`,
    },
  ]

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="hidden md:block">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Insights</h1>
          <p className="mt-1 text-sm text-slate-500">
            The long view: consistency, momentum, best hours, confidence drift - all recomputed
            live from every session you have ever logged.
          </p>
        </div>
        <div className="flex gap-2 print:hidden">
          <button
            type="button"
            onClick={downloadCsv}
            disabled={!hasData}
            className="flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <DownloadIcon className="h-4 w-4" />
            CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            disabled={!hasData}
            className="flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <PrinterIcon className="h-4 w-4" />
            Print report
          </button>
        </div>
      </div>

      {csvFlash && (
        <p role="status" className="w-fit rounded-full bg-emerald-50 px-3 py-1 text-sm font-medium text-emerald-700 print:hidden">
          {csvFlash}
        </p>
      )}

      {!hasData ? (
        <section className="rounded-xl bg-white p-8 text-center shadow-sm ring-1 ring-slate-200">
          <p className="text-sm text-slate-500">
            No sessions yet - the heatmap, trends and report appear once you log (or focus-timer)
            your first study session.
          </p>
        </section>
      ) : (
        <>
          {/* lifetime stat row */}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            <StatCard
              icon={<ChartIcon className="h-5 w-5" />}
              label="Lifetime total"
              value={formatMinutes(lifetime.totalMinutes)}
              sub={`${lifetime.totalSessions} sessions`}
            />
            <StatCard
              icon={<TimerIcon className="h-5 w-5" />}
              label="Active days"
              value={String(lifetime.activeDays)}
              sub={`avg session ${lifetime.avgSessionMinutes}m`}
            />
            <StatCard
              icon={<ChartIcon className="h-5 w-5" />}
              label="Avg confidence"
              value={lifetime.avgConfidence !== null ? `${lifetime.avgConfidence}/5` : '—'}
              sub="all sessions, all time"
            />
            <StatCard
              icon={<ChartIcon className="h-5 w-5" />}
              label="Best day"
              value={lifetime.bestDay ? formatMinutes(lifetime.bestDay.minutes) : '—'}
              sub={lifetime.bestDay ? lifetime.bestDay.date : 'no data'}
            />
            <StatCard
              icon={<TimerIcon className="h-5 w-5" />}
              label="Cards reviewed"
              value={String(lifetime.totalReviews)}
              sub={`${lifetime.dueCount} due now`}
            />
            <StatCard
              icon={<ChartIcon className="h-5 w-5" />}
              label="Level"
              value={`${levelInfo.level} · ${levelInfo.name}`}
              sub={`${levelInfo.xp} XP total`}
            />
          </div>

          {/* range selector + heatmap */}
          <section className="overflow-x-auto rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                  <ChartIcon className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Consistency heatmap</h3>
                  <p className="text-xs text-slate-500">
                    Last {activeRange.weeks} weeks of study minutes (today ringed in amber)
                  </p>
                </div>
              </div>
              <div
                className="flex rounded-lg bg-slate-100 p-1 print:hidden"
                role="group"
                aria-label="Time range"
              >
                {RANGES.map((r) => (
                  <button
                    key={r.days}
                    type="button"
                    onClick={() => setRange(r.days)}
                    aria-pressed={range === r.days}
                    className={`min-h-8 rounded-md px-3 text-xs font-medium transition-colors ${
                      range === r.days ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="min-w-[560px]">
              <StudyHeatmap days={heat} today={today} />
            </div>
          </section>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* daily trend */}
            <section className="chart-box rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5">
              <h3 className="text-sm font-semibold text-slate-900">
                {range === 365 ? 'All time' : `Last ${activeRange.days} days`}
              </h3>
              <p className="mb-3 text-xs text-slate-500">Minutes studied per day</p>
              <div className="h-52">
                <Line
                  options={dailyOptions}
                  data={{
                    labels: daily.map((d) => d.date),
                    datasets: [
                      {
                        data: daily.map((d) => d.minutes),
                        borderColor: '#4f46e5',
                        backgroundColor: 'rgba(79, 70, 229, 0.12)',
                        fill: true,
                        tension: 0.3,
                        pointRadius: 2,
                        pointHoverRadius: 5,
                      },
                    ],
                  }}
                />
              </div>
            </section>

            {/* hour of day */}
            <section className="chart-box rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5">
              <h3 className="text-sm font-semibold text-slate-900">When you study</h3>
              <p className="mb-3 text-xs text-slate-500">
                Sessions logged per hour of day - your peak is {peakHourLabel(hours)}
              </p>
              <div className="h-52">
                <Bar
                  options={hourOptions}
                  data={{
                    labels: hours.map((_, i) => String(i)),
                    datasets: [
                      {
                        data: hours,
                        backgroundColor: '#0ea5e9',
                        borderRadius: 4,
                        maxBarThickness: 18,
                      },
                    ],
                  }}
                />
              </div>
            </section>

            {/* confidence trend */}
            <section className="chart-box rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5">
              <h3 className="text-sm font-semibold text-slate-900">Confidence trend</h3>
              <p className="mb-3 text-xs text-slate-500">
                Average confidence (1-5) per rolling week, last 8 weeks
              </p>
              <div className="h-52">
                <Line
                  options={confidenceOptions}
                  data={{
                    labels: confidence.map((c) => c.date),
                    datasets: [
                      {
                        data: confidence.map((c) => c.average),
                        borderColor: '#10b981',
                        backgroundColor: 'rgba(16, 185, 129, 0.12)',
                        fill: false,
                        tension: 0.3,
                        spanGaps: true,
                        pointRadius: 3,
                        pointHoverRadius: 5,
                      },
                    ],
                  }}
                />
              </div>
            </section>

            {/* subject share */}
            <section className="chart-box rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5">
              <h3 className="text-sm font-semibold text-slate-900">All-time subject mix</h3>
              <p className="mb-3 text-xs text-slate-500">
                Where every minute has gone, across the whole history
              </p>
              <div className="flex flex-col items-center gap-3 sm:flex-row">
                <div className="h-44 w-44 shrink-0">
                  <Doughnut
                    options={donutOptions}
                    data={{
                      labels: share.map((s) => s.subject),
                      datasets: [
                        {
                          data: share.map((s) => s.minutes),
                          backgroundColor: share.map((s) =>
                            colorForSubject(s.subject, data.subjects)
                          ),
                          borderWidth: 0,
                        },
                      ],
                    }}
                  />
                </div>
                <ul className="w-full space-y-1.5">
                  {share.map((s) => (
                    <li key={s.subject} className="flex items-center justify-between gap-2 text-sm">
                      <span className="flex min-w-0 items-center gap-2">
                        <span
                          className="h-3 w-3 shrink-0 rounded-full"
                          style={{ backgroundColor: colorForSubject(s.subject, data.subjects) }}
                        />
                        <span className="truncate text-slate-700">{s.subject}</span>
                      </span>
                      <span className="shrink-0 text-slate-500">
                        {formatMinutes(s.minutes)} · {s.percent}%
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          </div>

          {/* personal records (Wave 2): all-time superlatives from lib/records.ts,
              recomputed like everything else on this page - nothing is stored */}
          <section className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                <TrophyIcon className="h-5 w-5" />
              </span>
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Personal records</h3>
                <p className="text-xs text-slate-500">
                  All-time bests, computed from every session and review you have logged.
                </p>
              </div>
            </div>
            {bests.totalSessions === 0 ? (
              <p className="mt-3 text-sm text-slate-500">
                No records yet - log your first session to start collecting bests.
              </p>
            ) : (
              <dl className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {recordCards.map((r) => (
                  <div key={r.label} className="rounded-lg border border-slate-200 p-4">
                    <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                      {r.label}
                    </dt>
                    <dd className="mt-1.5 text-xl font-semibold tracking-tight text-slate-900 tabular-nums">
                      {r.value}
                    </dd>
                    <dd className="mt-1 text-xs text-slate-500">{r.sub}</dd>
                  </div>
                ))}
              </dl>
            )}
          </section>

          {/* weekly review (Wave 3): the AI coach's short, data-grounded summary
              of the week, with the rule table as the offline fallback */}
          <WeeklyReview />

          {/* full badge collection (the dashboard strip links here) */}
          <BadgeGrid badges={badges} />

          {/* print-only summary block */}
          <section className="hidden print:block">
            <h2 className="text-lg font-semibold">StudySprint progress report</h2>
            <p className="text-sm">
              Generated {new Date().toLocaleDateString()} - {lifetime.totalSessions} sessions,
              {' '}{formatMinutes(lifetime.totalMinutes)} total, level {levelInfo.level} ({levelInfo.name}),{' '}
              {levelInfo.xp} XP. This week: {formatMinutes(dashboard.weekTotalMinutes)} of{' '}
              {dashboard.goalHours}h goal, {dashboard.streakDays}-day streak.
            </p>
          </section>
        </>
      )}
    </div>
  )
}
