import { useEffect, useRef, type RefObject } from 'react'

export function useDialogAccessibility(
  isOpen: boolean,
  isBusy: boolean,
  onClose: () => void,
  initialFocusRef: RefObject<HTMLElement | null>,
): void {
  const previousFocusRef = useRef<HTMLElement | null>(null)
  const wasOpenRef = useRef(false)

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      previousFocusRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null
      initialFocusRef.current?.focus()
    } else if (!isOpen && wasOpenRef.current) {
      previousFocusRef.current?.focus()
      previousFocusRef.current = null
    }
    wasOpenRef.current = isOpen
  }, [isOpen, initialFocusRef])

  useEffect(() => {
    if (!isOpen) {
      return
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !isBusy) {
        onClose()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen, isBusy, onClose])
}
