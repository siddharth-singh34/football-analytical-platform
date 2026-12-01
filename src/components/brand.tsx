import { ChartNoAxesColumnIncreasing } from 'lucide-react'
import { Link } from 'react-router'
import { cn } from '@/lib/utils'

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link to="/" aria-label="Football Analytics Platform home" className="flex w-fit items-center gap-2.5 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground">
        <ChartNoAxesColumnIncreasing aria-hidden="true" className="size-5" />
      </span>
      <span className={cn('text-sm font-semibold tracking-tight', compact && 'sr-only')}>Football Analytics</span>
    </Link>
  )
}
