import { Menu, X } from 'lucide-react'
import { Dialog } from 'radix-ui'
import { useEffect, useState } from 'react'
import { AppNavigation } from '@/components/app-navigation'
import { Button } from '@/components/ui/button'
import { useDialogNavigationFocus } from '@/hooks/use-dialog-navigation-focus'

export function MobileNavigation() {
  const { markNavigation, handleCloseAutoFocus } = useDialogNavigationFocus()
  const [open, setOpen] = useState(false)

  useEffect(() => {
    // Keep this in sync with Tailwind's lg breakpoint.
    const desktop = window.matchMedia('(min-width: 64rem)')
    function closeOnDesktop(event: MediaQueryListEvent) {
      if (event.matches) setOpen(false)
    }
    desktop.addEventListener('change', closeOnDesktop)
    return () => desktop.removeEventListener('change', closeOnDesktop)
  }, [])

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <Button variant="ghost" size="icon-lg" aria-label="Open navigation" className="size-11 lg:hidden">
          <Menu aria-hidden="true" />
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/45 backdrop-blur-sm" />
        <Dialog.Content onCloseAutoFocus={handleCloseAutoFocus} className="fixed inset-y-0 left-0 z-50 flex w-[min(19rem,calc(100%-2rem))] flex-col border-r bg-sidebar text-sidebar-foreground">
          <div className="flex min-h-16 shrink-0 items-center justify-between gap-2 border-b px-4">
            <Dialog.Title className="text-sm font-semibold">Football Analytics</Dialog.Title>
            <Dialog.Description className="sr-only">Browse platform pages.</Dialog.Description>
            <Dialog.Close asChild>
              <Button variant="ghost" size="icon-lg" aria-label="Close navigation"><X aria-hidden="true" /></Button>
            </Dialog.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom)]">
            <AppNavigation onNavigate={() => { markNavigation(); setOpen(false) }} />
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
