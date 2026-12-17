'use client'

// BackupPanel (blueprint Section 9 + Pro-tier sync manager): the ONLY place
// where the browser talks to the cloud - behind explicit buttons. Back up
// stores the whole snapshot under a 6-character code; Restore fetches it by
// code and - only after an explicit confirmation - writes it through the same
// storage wrapper guest mode uses. A failed or rejected request never mutates
// the local snapshot.
//
// The sync manager keeps a local history of your codes (localStorage, max 10,
// newest first) so you can: copy a code to the clipboard, re-back-up to an
// EXISTING code (last write wins), and remove entries you no longer want.
// Codes are capability tokens, not secrets: anyone with a code can restore
// that snapshot - the UI states this plainly.

import { useEffect, useState } from 'react'
import { useStudy } from './StudyProvider'
import {
  generateBackupCode,
  isValidBackupCode,
  normalizeBackupCode,
} from '@/lib/backup-code'
import type { StudyData } from '@/lib/types'
import { CloudIcon, ClipboardIcon } from './Icons'
import { useToast } from './Toast'

const HISTORY_KEY = 'studysprint.backups'
const MAX_HISTORY = 10

interface BackupHistoryEntry {
  code: string
  updatedAt: string
}

function loadHistory(): BackupHistoryEntry[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter(
        (e): e is BackupHistoryEntry =>
          typeof e === 'object' &&
          e !== null &&
          typeof (e as BackupHistoryEntry).code === 'string'
      )
      .slice(0, MAX_HISTORY)
  } catch {
    return []
  }
}

function saveHistory(entries: BackupHistoryEntry[]): void {
  try {
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(entries.slice(0, MAX_HISTORY)))
  } catch {
    // History is a convenience; ignore quota errors.
  }
}

function rememberCode(code: string, updatedAt: string): BackupHistoryEntry[] {
  const existing = loadHistory()
  const next = [
    { code, updatedAt },
    ...existing.filter((e) => e.code !== code),
  ]
  saveHistory(next)
  return next
}

type BackupState =
  | { kind: 'idle' }
  | { kind: 'saving' }
  | { kind: 'saved'; code: string; updatedAt: string }
  | { kind: 'error'; message: string }

type RestoreState =
  | { kind: 'idle' }
  | { kind: 'fetching' }
  | { kind: 'confirm'; payload: StudyData; updatedAt: string; code: string }
  | { kind: 'restored'; updatedAt: string }
  | { kind: 'error'; message: string }

export function BackupPanel() {
  const { data, replaceAll, hydrated } = useStudy()
  const { showToast } = useToast()
  const [backup, setBackup] = useState<BackupState>({ kind: 'idle' })
  const [restore, setRestore] = useState<RestoreState>({ kind: 'idle' })
  const [codeInput, setCodeInput] = useState('')
  const [history, setHistory] = useState<BackupHistoryEntry[]>([])

  useEffect(() => {
    // Deferred one tick: an async callback, not a synchronous effect write.
    const timer = setTimeout(() => setHistory(loadHistory()), 0)
    return () => clearTimeout(timer)
  }, [])

  async function handleBackup(existingCode?: string) {
    setBackup({ kind: 'saving' })
    try {
      const code = existingCode ?? generateBackupCode()
      const response = await fetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, payload: data }),
      })
      const body = await response.json()
      if (!response.ok || !body.ok) {
        throw new Error(body.error ?? 'Back up failed')
      }
      setBackup({ kind: 'saved', code: body.code, updatedAt: body.updatedAt })
      setHistory(rememberCode(body.code, body.updatedAt))
      showToast({
        message: existingCode
          ? `Snapshot re-backed-up to ${body.code}.`
          : 'Backup saved to the cloud.',
        tone: 'success',
      })
    } catch (error) {
      setBackup({
        kind: 'error',
        message:
          error instanceof Error && error.message !== 'Back up failed'
            ? error.message
            : 'Could not reach the backup service. Your local data is safe and untouched.',
      })
    }
  }

  async function copyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code)
      showToast({ message: `Code ${code} copied.`, tone: 'success' })
    } catch {
      showToast({ message: 'Copy failed - select the code and copy manually.', tone: 'error' })
    }
  }

  async function handleRestoreLookup() {
    const code = normalizeBackupCode(codeInput)
    setRestore({ kind: 'fetching' })
    try {
      const response = await fetch(`/api/sync/${encodeURIComponent(code)}`)
      const body = await response.json()
      if (!response.ok || !body.ok) {
        throw new Error(body.error ?? 'Restore failed')
      }
      setRestore({ kind: 'confirm', payload: body.payload, updatedAt: body.updatedAt, code })
    } catch (error) {
      setRestore({
        kind: 'error',
        message:
          error instanceof Error && error.message === 'no backup found for that code'
            ? 'No backup found for that code.'
            : 'Could not reach the backup service. Your local data is safe and untouched.',
      })
    }
  }

  function confirmRestore() {
    if (restore.kind !== 'confirm') return
    const previous = data
    replaceAll(restore.payload)
    setRestore({ kind: 'restored', updatedAt: restore.updatedAt })
    setHistory(rememberCode(restore.code, restore.updatedAt))
    setCodeInput('')
    showToast({
      message: 'Backup restored - every number recomputed from it.',
      tone: 'info',
      action: { label: 'Undo', run: () => replaceAll(previous) },
    })
  }

  return (
    <section className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5">
      <div className="mb-3 flex items-center gap-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
          <CloudIcon className="h-5 w-5" />
        </span>
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Cloud sync (optional)</h3>
          <p className="text-xs text-slate-500">
            Your data lives in this browser. Back it up under a 6-character code to move it to
            another device.
          </p>
        </div>
      </div>

      {/* ---------- Back up ---------- */}
      <div className="rounded-lg bg-slate-50 p-3">
        <h4 className="text-sm font-medium text-slate-800">Back up</h4>
        <p className="mt-1 text-xs leading-relaxed text-slate-500">
          Stores a snapshot of all sessions, cards, reviews and settings on the server. The newest
          backup for a code wins.
        </p>
        <button
          type="button"
          onClick={() => void handleBackup()}
          disabled={!hydrated || backup.kind === 'saving'}
          className="mt-2 min-h-11 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-60"
        >
          {backup.kind === 'saving' ? 'Backing up...' : 'Back up to cloud'}
        </button>

        {backup.kind === 'saved' && (
          <div className="mt-3 rounded-lg bg-white p-3 ring-1 ring-emerald-200" role="status">
            <p className="text-xs font-medium text-emerald-700">Backup saved. Your code:</p>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <p className="select-all font-mono text-xl font-bold tracking-[0.2em] text-slate-900">
                {backup.code}
              </p>
              <button
                type="button"
                onClick={() => void copyCode(backup.code)}
                className="flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                <ClipboardIcon className="h-3.5 w-3.5" />
                Copy
              </button>
            </div>
            <p className="mt-2 text-xs text-slate-500">
              Write it down. Anyone with this code can restore this backup.
            </p>
          </div>
        )}
        {backup.kind === 'error' && (
          <p className="mt-2 text-sm text-rose-600" role="alert">
            {backup.message}
          </p>
        )}

        {history.length > 0 && (
          <div className="mt-3">
            <p className="text-xs font-medium text-slate-500">
              Your codes ({history.length} kept locally)
            </p>
            <ul className="mt-1.5 space-y-1.5">
              {history.map((entry) => (
                <li
                  key={entry.code}
                  className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-white px-2.5 py-2 ring-1 ring-slate-200"
                >
                  <span className="font-mono text-sm font-semibold tracking-widest text-slate-900">
                    {entry.code}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {new Date(entry.updatedAt).toLocaleString()}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleBackup(entry.code)}
                    disabled={backup.kind === 'saving'}
                    className="ml-auto min-h-8 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 text-xs font-semibold text-indigo-700 transition-colors hover:bg-indigo-100 disabled:opacity-50"
                  >
                    Back up to this code
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next = history.filter((e) => e.code !== entry.code)
                      saveHistory(next)
                      setHistory(next)
                    }}
                    className="min-h-8 rounded-lg border border-slate-200 px-2 text-xs font-medium text-slate-500 hover:bg-slate-50"
                    aria-label={`Remove ${entry.code} from history`}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
            <p className="mt-1.5 text-[11px] text-slate-400">
              This list lives only in this browser - the codes are yours to write down.
            </p>
          </div>
        )}
      </div>

      {/* ---------- Restore ---------- */}
      <div className="mt-3 rounded-lg bg-slate-50 p-3">
        <h4 className="text-sm font-medium text-slate-800">Restore by code</h4>
        <p className="mt-1 text-xs leading-relaxed text-slate-500">
          Fetch a snapshot with its code. Nothing changes locally until you confirm the replace.
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={codeInput}
            onChange={(e) => {
              setCodeInput(e.target.value.toUpperCase().slice(0, 6))
              setRestore({ kind: 'idle' })
            }}
            placeholder="e.g. K7M2QX"
            aria-label="Backup code"
            className={`min-h-11 w-40 rounded-lg border px-3 font-mono text-base uppercase tracking-widest ${
              restore.kind === 'error' ? 'border-rose-400 bg-rose-50' : 'border-slate-300 bg-white'
            }`}
          />
          <button
            type="button"
            onClick={handleRestoreLookup}
            disabled={
              restore.kind === 'fetching' || !isValidBackupCode(normalizeBackupCode(codeInput))
            }
            className="min-h-11 rounded-lg border border-indigo-200 bg-indigo-50 px-4 text-sm font-semibold text-indigo-700 transition-colors hover:bg-indigo-100 disabled:opacity-50"
          >
            {restore.kind === 'fetching' ? 'Looking up...' : 'Find backup'}
          </button>
        </div>

        {restore.kind === 'confirm' && (
          <div className="mt-3 rounded-lg bg-white p-3 ring-1 ring-amber-200" role="alertdialog">
            <p className="text-sm font-medium text-slate-800">
              This will replace your current local data with the backup from{' '}
              {new Date(restore.updatedAt).toLocaleString()} ({restore.payload.records.length}{' '}
              {restore.payload.records.length === 1 ? 'session' : 'sessions'}).
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={confirmRestore}
                className="min-h-11 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                Replace my data
              </button>
              <button
                type="button"
                onClick={() => setRestore({ kind: 'idle' })}
                className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Keep my data
              </button>
            </div>
          </div>
        )}

        {restore.kind === 'restored' && (
          <p className="mt-2 text-sm font-medium text-emerald-600" role="status">
            Backup restored - dashboard, history and alerts now reflect it.
          </p>
        )}
        {restore.kind === 'error' && (
          <p className="mt-2 text-sm text-rose-600" role="alert">
            {restore.message}
          </p>
        )}
      </div>
    </section>
  )
}
