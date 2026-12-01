import type { PlatformPage } from '@/lib/navigation'

export function PlaceholderPage({ page, group }: { page: PlatformPage; group: string }) {
  const Icon = page.icon

  return (
    <section className="rounded-xl border bg-card p-6 sm:p-9">
      <p className="text-xs font-semibold tracking-widest text-primary-text uppercase">{group}</p>
      <div className="mt-4 flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-sidebar-accent text-sidebar-accent-foreground">
          <Icon aria-hidden="true" className="size-5" />
        </span>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{page.label}</h1>
      </div>
      <p className="mt-4 max-w-prose text-sm leading-relaxed text-muted-foreground">{page.description}</p>
      <p className="mt-6 border-t pt-4 text-sm text-muted-foreground">This section is in development.</p>
    </section>
  )
}
