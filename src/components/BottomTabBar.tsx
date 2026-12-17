'use client'

// Fixed bottom tab bar - phones only (blueprint Section 8.3): the seven primary
// Pro destinations, 44px+ tap targets, always reachable by thumb. Settings
// lives in the header gear on every screen size, so all eight surfaces stay
// one tap away on a 375px phone.

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  BookIcon,
  CardsIcon,
  ChartIcon,
  ChatIcon,
  HomeIcon,
  ListIcon,
  TimerIcon,
} from './Icons'

const TABS = [
  { href: '/', label: 'Home', Icon: HomeIcon },
  { href: '/focus', label: 'Focus', Icon: TimerIcon },
  { href: '/cards', label: 'Cards', Icon: CardsIcon },
  { href: '/syllabus', label: 'Syllabus', Icon: BookIcon },
  { href: '/coach', label: 'Coach', Icon: ChatIcon },
  { href: '/insights', label: 'Insights', Icon: ChartIcon },
  { href: '/history', label: 'History', Icon: ListIcon },
] as const

export function BottomTabBar() {
  const pathname = usePathname()

  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur md:hidden print:hidden"
    >
      <ul className="mx-auto grid max-w-md grid-cols-7">
        {TABS.map(({ href, label, Icon }) => {
          const active = href === '/' ? pathname === '/' : pathname.startsWith(href)
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? 'page' : undefined}
                className={`flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-1 pb-1 pt-1.5 text-[10px] font-medium ${
                  active ? 'text-indigo-600' : 'text-slate-500'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span>{label}</span>
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
