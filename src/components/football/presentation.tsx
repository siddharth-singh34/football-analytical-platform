import { useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { Database } from 'lucide-react'
import { Link, useSearchParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

export function PageHeading({ title, description, action }: {
  title: string
  description: string
  action?: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h1>
        <p className="mt-2 max-w-prose text-sm leading-relaxed text-muted-foreground">{description}</p>
      </div>
      {action}
    </div>
  )
}

export function EmptyState({ title, description, action }: {
  title: string
  description?: string
  action?: ReactNode
}) {
  return (
    <div role="status" className="grid min-h-32 place-content-center justify-items-center gap-2 px-4 py-6 text-center">
      <span className="grid size-9 place-items-center rounded-lg bg-sidebar-accent text-sidebar-accent-foreground">
        <Database aria-hidden="true" className="size-4" />
      </span>
      <p className="text-sm font-medium">{title}</p>
      {description && <p className="max-w-xs text-xs leading-relaxed text-muted-foreground">{description}</p>}
      {action}
    </div>
  )
}

export function DataSkeleton() {
  return (
    <div role="status" className="space-y-3 p-4">
      <span className="sr-only">Loading football data</span>
      <Skeleton className="h-5 w-2/5 motion-reduce:animate-none" />
      <Skeleton className="h-8 w-full motion-reduce:animate-none" />
      <Skeleton className="h-8 w-full motion-reduce:animate-none" />
    </div>
  )
}

export function DataCard({ title, children, empty, loading = false, action }: {
  title: string
  children?: ReactNode
  empty?: string
  loading?: boolean
  action?: ReactNode
}) {
  return (
    <Card className="min-w-0 gap-3 border bg-card/85 py-4 shadow-none">
      <CardHeader className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5">
        <CardTitle className="text-sm font-semibold sm:text-base"><h2>{title}</h2></CardTitle>
        {action}
      </CardHeader>
      <CardContent className="min-w-0 px-4 sm:px-5" aria-busy={loading}>
        {loading ? <DataSkeleton /> : children ?? <EmptyState title={empty ?? 'No records available'} />}
      </CardContent>
    </Card>
  )
}

export function PageLink({ to, children }: { to: string; children: ReactNode }) {
  return <Button variant="outline" asChild><Link to={to}>{children}</Link></Button>
}

export function SectionTabs({ sections, label }: {
  sections: { label: string; id: string; content: ReactNode }[]
  label: string
}) {
  const [search, setSearch] = useSearchParams()
  const active = sections.find(({ id }) => id === search.get('tab')) ?? sections[0]
  const tabStrip = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const strip = tabStrip.current
    const selected = strip?.querySelector('[aria-selected="true"]')
    if (!strip || !selected) return
    const bounds = strip.getBoundingClientRect()
    const tab = selected.getBoundingClientRect()
    if (tab.right > bounds.right) strip.scrollLeft += tab.right - bounds.right + 4
    if (tab.left < bounds.left) strip.scrollLeft += tab.left - bounds.left - 4
  }, [active.id])
  return (
    <Tabs className="min-w-0" value={active.id} onValueChange={(value) => setSearch((params) => {
      const next = new URLSearchParams(params)
      if (value === sections[0].id) next.delete('tab')
      else next.set('tab', value)
      return next
    }, { preventScrollReset: true })}>
      <div ref={tabStrip} className="max-w-full overflow-x-auto px-1 pt-1 pb-2">
        <TabsList aria-label={label} className="w-max min-w-fit">
          {sections.map(({ id, label }) => <TabsTrigger key={id} value={id}>{label}</TabsTrigger>)}
        </TabsList>
      </div>
      {sections.map(({ id, content }) => <TabsContent key={id} value={id} className="min-w-0">{content}</TabsContent>)}
    </Tabs>
  )
}
