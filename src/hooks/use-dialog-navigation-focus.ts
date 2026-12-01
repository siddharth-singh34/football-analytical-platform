import { useRef } from 'react'
import { focusMainContent } from '@/lib/focus'

export function useDialogNavigationFocus() {
  const didNavigate = useRef(false)

  function markNavigation() {
    didNavigate.current = true
  }

  function handleCloseAutoFocus(event: Event) {
    if (!didNavigate.current) return
    didNavigate.current = false
    event.preventDefault()
    focusMainContent()
  }

  return { markNavigation, handleCloseAutoFocus }
}
