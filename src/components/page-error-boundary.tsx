import { Component } from 'react'
import type { ReactNode } from 'react'
import { EmptyState, PageLink } from '@/components/football/presentation'
import { Button } from '@/components/ui/button'

export class PageErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <section className="rounded-xl border bg-card p-5"><h1 className="text-xl font-semibold">Page unavailable</h1>
        <EmptyState title="This page could not load" description="Reload to try again, or return to the overview." action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button variant="outline" onClick={() => window.location.reload()}>Reload page</Button>
            <PageLink to="/">Back to overview</PageLink>
          </div>
        } />
      </section>
    )
  }
}
