import { ArrowUpRight, Search } from 'lucide-react'
import { Dialog } from 'radix-ui'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Button } from '@/components/ui/button'
import { useDialogNavigationFocus } from '@/hooks/use-dialog-navigation-focus'
import { pages } from '@/lib/navigation'

export function GlobalSearch() {
  const navigate = useNavigate()
  const { markNavigation, handleCloseAutoFocus } = useDialogNavigationFocus()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const normalized = query.trim().toLowerCase()
  const pageResults = pages.filter(({ label }) => label.toLowerCase().includes(normalized))
  const [recordResult, setRecordResult] = useState<{ query: string; records: { id: number; name: string; type: 'player' | 'team' | 'league' }[]; error: boolean }>()
  const records = recordResult?.query === normalized ? recordResult.records : []
  const recordError = recordResult?.query === normalized && recordResult.error

  useEffect(() => {
    if (!open || normalized.length < 2) {
      return
    }
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ q: query.trim(), limit: '8' })
        const response = await fetch(`/api/v1/search?${params}`, { signal: controller.signal, headers: { Accept: 'application/json' } })
        if (!response.ok) throw new Error('Search failed')
        const result = await response.json() as { data?: unknown }
        if (!Array.isArray(result.data)) throw new Error('Invalid search response')
        const accepted = result.data.filter((row): row is { id: number; name: string; type: 'player' | 'team' | 'league' } =>
          typeof row === 'object' && row !== null && 'id' in row && typeof row.id === 'number' &&
          'name' in row && typeof row.name === 'string' && 'type' in row &&
          (row.type === 'player' || row.type === 'team' || row.type === 'league'))
        if (!controller.signal.aborted) setRecordResult({ query: normalized, records: accepted, error: false })
      } catch {
        if (!controller.signal.aborted) setRecordResult({ query: normalized, records: [], error: true })
      }
    }, 220)
    return () => { clearTimeout(timer); controller.abort() }
  }, [open, query, normalized])

  function changeOpen(nextOpen: boolean) {
    setOpen(nextOpen)
    if (!nextOpen) setQuery('')
  }

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && !event.repeat && !document.querySelector('[role=dialog]')) {
        event.preventDefault()
        setOpen(true)
      }
    }

    window.addEventListener('keydown', handleShortcut)
    return () => window.removeEventListener('keydown', handleShortcut)
  }, [])

  return (
    <Dialog.Root open={open} onOpenChange={changeOpen}>
      <div className="relative">
        <Dialog.Trigger asChild>
          <Button variant="outline" aria-keyshortcuts="Control+K Meta+K" className="h-11 w-full justify-start gap-2.5 bg-background/60 px-3 text-muted-foreground sm:pr-28">
            <Search aria-hidden="true" className="size-4" />
          <span className="min-w-0 flex-1 truncate text-left">Search players, teams, leagues</span>
          </Button>
        </Dialog.Trigger>
        <kbd aria-hidden="true" className="pointer-events-none absolute top-1/2 right-3 hidden -translate-y-1/2 rounded border bg-muted px-1.5 py-0.5 font-sans text-[10px] sm:inline">Ctrl / Cmd K</kbd>
      </div>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/45 backdrop-blur-sm" />
        <Dialog.Content onCloseAutoFocus={handleCloseAutoFocus} className="fixed top-[min(12vh,5rem)] left-1/2 z-50 flex max-h-[80dvh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 flex-col overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-lg">
          <Dialog.Title className="sr-only">Search pages</Dialog.Title>
        <Dialog.Description className="sr-only">Search football records and platform pages.</Dialog.Description>
          <div className="flex items-center gap-3 border-b p-3">
            <Search aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
            <input
              aria-label="Find a page"
              type="search"
              placeholder="Find a player, team, league or page..."
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || event.nativeEvent.isComposing || !normalized || pageResults.length !== 1 || records.length > 0) return
                markNavigation()
                changeOpen(false)
                void navigate(pageResults[0].path)
              }}
              className="h-9 min-w-0 flex-1 rounded-md bg-transparent px-1 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <Dialog.Close asChild><Button variant="ghost">Close</Button></Dialog.Close>
          </div>
          <ul aria-label="Matching pages" className="min-h-0 overflow-y-auto p-2">
            {records.map((record) => {
              const path = `/${record.type === 'league' ? 'leagues' : record.type === 'player' ? 'players' : 'teams'}/${record.id}`
              const Icon = pages.find(({ path: pagePath }) => pagePath === `/${record.type === 'league' ? 'leagues' : record.type === 'player' ? 'players' : 'teams'}`)?.icon
              return <li key={`${record.type}-${record.id}`}>
                <Link to={path} onClick={() => { markNavigation(); changeOpen(false) }} className="flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-2 focus-visible:outline-ring">
                  <span className="flex-1">{record.name}</span>
                  <span className="text-xs capitalize text-muted-foreground">{record.type}</span>
                  {Icon && <Icon aria-hidden="true" className="size-4 text-muted-foreground" />}
                </Link>
              </li>
            })}
            {pageResults.map(({ label, path, icon: Icon }) => (
              <li key={path}>
                <Link to={path} onClick={() => { markNavigation(); changeOpen(false) }} className="flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-2 focus-visible:outline-ring">
                  <Icon aria-hidden="true" className="size-4 text-muted-foreground" />
                  <span className="flex-1">{label}</span>
                  <ArrowUpRight aria-hidden="true" className="size-3.5 text-muted-foreground" />
                </Link>
              </li>
            ))}
            {recordError && normalized.length >= 2 && <li role="status" className="p-3 text-sm text-muted-foreground">Football record search is temporarily unavailable.</li>}
            {normalized && pageResults.length === 0 && records.length === 0 && !recordError && <li role="status" className="p-3 text-sm text-muted-foreground">No matching records or pages.</li>}
          </ul>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
