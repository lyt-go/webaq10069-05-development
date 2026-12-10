import type { DrillEvent, WithdrawalVerification } from './types'

const DRILL_STORAGE_KEY = 'chunk-station:withdrawal-drill'
const VERIFY_STORAGE_KEY = 'chunk-station:withdrawal-verifications'

function readJSON<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined' || !window.localStorage) return fallback
  const raw = window.localStorage.getItem(key)
  if (!raw) return fallback
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

function writeJSON(key: string, value: unknown): void {
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(key, JSON.stringify(value))
  }
}

export function loadEvents(): DrillEvent[] {
  return readJSON<DrillEvent[]>(DRILL_STORAGE_KEY, [])
}

export function saveEvents(events: DrillEvent[]): void {
  writeJSON(DRILL_STORAGE_KEY, events)
}

export function clearEvents(): void {
  writeJSON(DRILL_STORAGE_KEY, [])
}

export function loadVerifications(): WithdrawalVerification[] {
  return readJSON<WithdrawalVerification[]>(VERIFY_STORAGE_KEY, [])
}

export function saveVerifications(rows: WithdrawalVerification[]): void {
  writeJSON(VERIFY_STORAGE_KEY, rows)
}
