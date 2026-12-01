import { EmptyState } from '@/components/football/presentation'

export function CompareEmpty({ title }: { title: string }) {
  return (
    <div className="rounded-lg border border-dashed bg-background/45">
      <EmptyState title={title} description="Connect football data to select players and populate this comparison." />
    </div>
  )
}
