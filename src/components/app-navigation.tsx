import { NavLink } from 'react-router'
import { navigation } from '@/lib/navigation'
import { cn } from '@/lib/utils'

export function AppNavigation({ collapsed = false, onNavigate }: {
  collapsed?: boolean
  onNavigate?: () => void
}) {
  return (
    <nav aria-label="Main navigation" className="space-y-5 p-3">
      {navigation.map(({ label, items }) => (
        <section key={label} aria-label={label}>
          <h2 className={cn('mb-1.5 px-2 text-[11px] font-semibold uppercase tracking-widest text-muted-foreground', collapsed && 'sr-only')}>
            {label}
          </h2>
          <ul className="space-y-0.5">
            {items.map(({ path, label, icon: Icon }) => (
              <li key={path}>
                <NavLink
                  end={path === '/'}
                  to={path}
                  title={collapsed ? label : undefined}
                  onClick={onNavigate}
                  className={({ isActive }) => cn(
                    'flex min-h-10 items-center gap-3 rounded-lg px-2.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                    collapsed && 'justify-center px-0',
                    isActive ? 'bg-sidebar-accent text-sidebar-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                  )}
                >
                  <Icon aria-hidden="true" className="size-[18px] shrink-0" />
                  <span className={collapsed ? 'sr-only' : undefined}>{label}</span>
                </NavLink>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </nav>
  )
}
