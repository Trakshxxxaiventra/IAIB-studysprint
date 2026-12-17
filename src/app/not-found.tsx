// 404 page: one calm sentence and a way home (matches the app's card idiom).

import Link from 'next/link'
import { BoltIcon } from '@/components/Icons'

export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
        <BoltIcon className="h-7 w-7" />
      </span>
      <h1 className="text-xl font-semibold text-slate-900">No such page</h1>
      <p className="max-w-md text-sm text-slate-500">
        That link is not part of StudySprint - the dashboard, Focus, Cards, Coach, Insights,
        History and Settings are all one tap away.
      </p>
      <Link
        href="/"
        className="mt-1 min-h-11 rounded-lg bg-indigo-600 px-5 text-sm font-semibold leading-11 text-white transition-colors hover:bg-indigo-700"
      >
        Back to the dashboard
      </Link>
    </div>
  )
}
