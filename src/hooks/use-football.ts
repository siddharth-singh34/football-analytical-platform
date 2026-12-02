import { useEffect, useState } from 'react'

type Page<T> = { data: T[]; hasMore: boolean }
type Result<T> = { key: string; data?: Page<T>; error?: string }

export function useFootball<T>(resource: string, filters: Record<string, string | number | undefined> = {}, enabled = true) {
  const [result, setResult] = useState<Result<T>>()
  const [attempt, setAttempt] = useState(0)
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== '') params.set(key, String(value))
  }
  const path = `/api/v1/${resource}?${params}`
  const key = `${path}#${attempt}`
  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    // Small debounce limits directory queries while typing.
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(path, { signal: controller.signal, headers: { Accept: 'application/json' } })
        if (!response.ok) throw new Error()
        const page = await response.json() as Page<T>
        if (!Array.isArray(page.data) || typeof page.hasMore !== 'boolean') throw new Error()
        if (!controller.signal.aborted) setResult({ key, data: page })
      } catch {
        if (!controller.signal.aborted) setResult({ key, error: 'Football data is temporarily unavailable.' })
      }
    }, 220)
    return () => { clearTimeout(timer); controller.abort() }
  }, [enabled, key, path])

  const latest = enabled && result?.key === key ? result : undefined
  return {
    rows: latest?.data?.data ?? [],
    hasMore: latest?.data?.hasMore ?? false,
    loading: enabled && !latest,
    error: latest?.error,
    retry: () => setAttempt((value) => value + 1),
  }
}

export type FootballRow = Record<string, string | number | null>
export type Fixture = {
  id: number
  home: string
  away: string
  home_goals: number | null
  away_goals: number | null
  kickoff_at: string | null
  match_date?: string | null
  source: string
}
