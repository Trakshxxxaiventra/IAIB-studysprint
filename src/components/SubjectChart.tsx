'use client'

// SubjectChart (blueprint Section 7.1): the app's ONE chart - a horizontal
// bar chart of minutes per subject across the rolling week, sorted by minutes
// descending (react-chartjs-2, indexAxis 'y'). Labels are never truncated:
// long names wrap to their own lines via chart.js's nested-array labels.

import { Bar } from 'react-chartjs-2'
import {
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  Tooltip,
  type ChartOptions,
} from 'chart.js'
import { useMemo } from 'react'
import type { SubjectStat } from '@/lib/engine'
import type { SubjectProfile } from '@/lib/types'
import { colorForSubject } from '@/lib/subjects'
import { formatMinutes } from '@/lib/format'
import { ChartIcon } from './Icons'
import { useStudy } from './StudyProvider'

ChartJS.register(CategoryScale, LinearScale, BarElement, Tooltip, Legend)

interface SubjectChartProps {
  stats: SubjectStat[]
  /** Per-subject customizations: a stored profile color wins, stable palette fallback otherwise. */
  profiles?: SubjectProfile[]
}

/** Wrap a long subject name into short lines instead of truncating it. */
function wrapLabel(label: string, maxChars = 14): string[] {
  const words = label.split(/\s+/)
  const lines: string[] = []
  let current = ''
  for (const word of words) {
    if (current && (current + ' ' + word).length > maxChars) {
      lines.push(current)
      current = word
    } else {
      current = current ? `${current} ${word}` : word
    }
  }
  if (current) lines.push(current)
  return lines
}

export function SubjectChart({ stats, profiles = [] }: SubjectChartProps) {
  const wrappedLabels = useMemo(() => stats.map((s) => wrapLabel(s.subject)), [stats])
  const minutes = useMemo(() => stats.map((s) => s.minutes), [stats])
  const dark = useStudy().data.settings.theme === 'dark'
  const tickColor = dark ? '#8494ad' : '#64748b'
  const labelColor = dark ? '#e2e8f0' : '#0f172a'
  const gridColor = dark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(148, 163, 184, 0.2)'

  const options: ChartOptions<'bar'> = useMemo(
    () => ({
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 250 },
      layout: { padding: { right: 8 } },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (ctx) => {
              const stat = stats[ctx.dataIndex]
              const average = stat ? ` · avg confidence ${stat.averageConfidence}/5` : ''
              return `${formatMinutes(Number(ctx.raw))} this week${average}`
            },
          },
        },
      },
      scales: {
        x: {
          beginAtZero: true,
          grid: { color: gridColor },
          border: { display: false },
          ticks: {
            callback: (value) => formatMinutes(Number(value)),
            font: { size: 11 },
            color: tickColor,
            autoSkip: true,
            maxTicksLimit: 6,
          },
        },
        y: {
          grid: { display: false },
          border: { display: false },
          ticks: {
            font: { size: 12 },
            color: labelColor,
          },
        },
      },
    }),
    [stats, tickColor, labelColor, gridColor]
  )

  const data = useMemo(
    () => ({
      // Nested arrays = multi-line labels: full subject names, never cut.
      labels: wrappedLabels,
      datasets: [
        {
          label: 'Minutes this week',
          data: minutes,
          // One bar per subject, colored by its profile (or the stable fallback).
          backgroundColor: stats.map((s) => colorForSubject(s.subject, profiles)),
          borderRadius: 6,
          maxBarThickness: 28,
        },
      ],
    }),
    [stats, profiles, wrappedLabels, minutes]
  )

  return (
    <section className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5">
      <div className="mb-3 flex items-center gap-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
          <ChartIcon className="h-5 w-5" />
        </span>
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Study time per subject</h3>
          <p className="text-xs text-slate-500">Last 7 days, including today</p>
        </div>
      </div>

      {stats.length === 0 ? (
        <p className="flex h-40 items-center justify-center px-4 text-center text-sm text-slate-500">
          No sessions in the last 7 days yet - log one and the chart appears here.
        </p>
      ) : (
        <div
          className="relative h-56 sm:h-64"
          role="img"
          aria-label={`Horizontal bar chart of minutes studied per subject in the last 7 days: ${stats
            .map((s) => `${s.subject} ${formatMinutes(s.minutes)}`)
            .join(', ')}`}
        >
          <Bar options={options} data={data} />
        </div>
      )}
    </section>
  )
}
