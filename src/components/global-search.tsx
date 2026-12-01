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
  const results = pages.filter(({ label }) => label.toLowerCase().includes(normalized))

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
          <Button variant="outline" aria-keyshortcuts="Control+K Meta+K" className="h-10 w-full justify-start gap-2.5 bg-background/60 px-3 text-muted-foreground sm:pr-28">
            <Search aria-hidden="true" className="size-4" />
            <span className="min-w-0 flex-1 truncate text-left">Search pages</span>
          </Button>
        </Dialog.Trigger>
        <kbd aria-hidden="true" className="pointer-events-none absolute top-1/2 right-3 hidden -translate-y-1/2 rounded border bg-muted px-1.5 py-0.5 font-sans text-[10px] sm:inline">Ctrl / Cmd K</kbd>
      </div>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/45 backdrop-blur-sm" />
        <Dialog.Content onCloseAutoFocus={handleCloseAutoFocus} className="fixed top-[min(12vh,5rem)] left-1/2 z-50 flex max-h-[80dvh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 flex-col overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-lg">
          <Dialog.Title className="sr-only">Search pages</Dialog.Title>
          <Dialog.Description className="sr-only">Filter the platform navigation by page name.</Dialog.Description>
          <div className="flex items-center gap-3 border-b p-3">
            <Search aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
            <input
              aria-label="Find a page"
              type="search"
              placeholder="Find a page..."
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || event.nativeEvent.isComposing || !normalized || results.length !== 1) return
                markNavigation()
                changeOpen(false)
                void navigate(results[0].path)
              }}
              className="h-9 min-w-0 flex-1 rounded-md bg-transparent px-1 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <Dialog.Close asChild><Button variant="ghost">Close</Button></Dialog.Close>
          </div>
          <ul aria-label="Matching pages" className="min-h-0 overflow-y-auto p-2">
            {results.map(({ label, path, icon: Icon }) => (
              <li key={path}>
                <Link to={path} onClick={() => { markNavigation(); changeOpen(false) }} className="flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-2 focus-visible:outline-ring">
                  <Icon aria-hidden="true" className="size-4 text-muted-foreground" />
                  <span className="flex-1">{label}</span>
                  <ArrowUpRight aria-hidden="true" className="size-3.5 text-muted-foreground" />
                </Link>
              </li>
            ))}
            {results.length === 0 && <li role="status" className="p-3 text-sm text-muted-foreground">No matching pages.</li>}
          </ul>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
