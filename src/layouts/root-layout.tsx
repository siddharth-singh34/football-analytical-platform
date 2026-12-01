import { Moon, PanelLeftClose, PanelLeftOpen, Sun } from 'lucide-react'
import { Suspense, useEffect, useRef, useState } from 'react'
import { Outlet, useLocation } from 'react-router'
import { AppNavigation } from '@/components/app-navigation'
import { Brand } from '@/components/brand'
import { DataSkeleton } from '@/components/football/presentation'
import { GlobalSearch } from '@/components/global-search'
import { MobileNavigation } from '@/components/mobile-navigation'
import { PageErrorBoundary } from '@/components/page-error-boundary'
import { Button } from '@/components/ui/button'
import { useTheme } from '@/hooks/use-theme'
import { focusMainContent } from '@/lib/focus'
import { pages } from '@/lib/navigation'
import { cn } from '@/lib/utils'

export function RootLayout() {
  const { pathname, hash } = useLocation()
  const previousPath = useRef(pathname)

  useEffect(() => {
    const normalized = pathname.replace(/\/+$/, '') || '/'
    const section = normalized.replace(/^(\/(?:players|teams|matches|leagues))\/(?:preview|[0-9]+)$/, '$1')
    const title = pages.find(({ path }) => path === section)?.label ?? 'Page not found'
    document.title = `${title} | Football Analytics Platform`

    if (previousPath.current !== pathname) {
      previousPath.current = pathname
      if (!hash) window.scrollTo(0, 0)
      focusMainContent()
    }
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView()
  }, [pathname, hash])

  const [collapsed, setCollapsed] = useState(false)
  const preferences = useTheme()
  const { theme, density, toggleTheme } = preferences
  const themeLabel = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
  const sidebarLabel = collapsed ? 'Expand sidebar' : 'Collapse sidebar'

  return (
    <div className="flex min-h-dvh" data-density={density}>
      <a href="#main-content" className="sr-only z-50 rounded-lg bg-primary px-4 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2">
        Skip to content
      </a>
      <aside className={cn(
        'sticky top-0 hidden h-dvh shrink-0 flex-col overflow-hidden border-r border-sidebar-border bg-sidebar text-sidebar-foreground motion-safe:transition-[width] lg:flex',
        collapsed ? 'w-(--sidebar-rail-width)' : 'w-(--sidebar-width)',
      )}>
        <div className={cn('flex min-h-16 shrink-0 items-center border-b border-sidebar-border', collapsed ? 'justify-center' : 'px-5')}>
          <Brand compact={collapsed} />
        </div>
        <div id="desktop-navigation" className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <AppNavigation collapsed={collapsed} />
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex min-h-16 items-center gap-2 border-b bg-background/85 px-3 backdrop-blur-md sm:gap-4 sm:px-6">
          <MobileNavigation />
          <Button
            variant="ghost"
            size="icon-lg"
            className="hidden size-10 lg:inline-flex"
            aria-label={sidebarLabel}
            title={sidebarLabel}
            aria-controls="desktop-navigation"
            aria-expanded={!collapsed}
            onClick={() => setCollapsed(!collapsed)}
          >
            {collapsed ? <PanelLeftOpen aria-hidden="true" /> : <PanelLeftClose aria-hidden="true" />}
          </Button>
          <div className="hidden sm:block lg:hidden"><Brand /></div>
          <div className="ml-auto w-full min-w-0 max-w-sm"><GlobalSearch /></div>
          <Button variant="outline" size="icon-lg" className="size-11 shrink-0 bg-background/60" aria-label={themeLabel} title={themeLabel} onClick={toggleTheme}>
            {theme === 'dark' ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
          </Button>
        </header>
        <main id="main-content" tabIndex={-1} className="mx-auto max-w-(--content-width) scroll-mt-20 px-4 py-6 outline-none sm:px-8 sm:py-9 xl:px-10">
          <PageErrorBoundary key={pathname}>
            <Suspense fallback={<DataSkeleton />}><Outlet context={preferences} /></Suspense>
          </PageErrorBoundary>
        </main>
      </div>
    </div>
  )
}
