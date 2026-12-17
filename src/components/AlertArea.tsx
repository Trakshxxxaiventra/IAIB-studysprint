'use client'

// AlertArea (blueprint F6 + 7.2): at least two live messages that demonstrably
// change when the underlying data changes; one of them is date-driven by
// construction. The area sits at the TOP of the dashboard so F6 is unmissable.
//
//   Neglect (date-based): "You haven't studied {subject} for {days} days.
//                          Time to revise it!"  - 3+ days, any subject ever studied
//   Target gap:           "You're {remaining} short of this week's target."
//   Target success:       "Weekly target reached - great work!"

import type { AlertItem } from '@/lib/engine'
import { BellIcon, TargetIcon } from './Icons'

const STYLES = {
  neglect: 'bg-amber-50 text-amber-800 ring-amber-200',
  gap: 'bg-indigo-50 text-indigo-800 ring-indigo-200',
  success: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
} as const

const ICONS = {
  neglect: BellIcon,
  gap: TargetIcon,
  success: TargetIcon,
} as const

export function AlertArea({ alerts }: { alerts: AlertItem[] }) {
  const visible = alerts.filter((a) => a.kind !== 'success' || alerts.length > 0)

  return (
    <section aria-label="Smart alerts" className="space-y-2">
      {visible.map((alert) => {
        const Icon = ICONS[alert.kind]
        return (
          <div
            key={alert.id}
            role="status"
            aria-live="polite"
            className={`flex items-start gap-3 rounded-xl p-3 ring-1 ${STYLES[alert.kind]}`}
          >
            <Icon className="mt-0.5 h-5 w-5 shrink-0" />
            <p className="text-sm font-medium leading-relaxed">{alert.text}</p>
          </div>
        )
      })}
    </section>
  )
}
