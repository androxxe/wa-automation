import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'

// ─── Horizontal-scroll table wrapper ──────────────────────────────────────────
// Wraps a wide table in overflow-x-auto and, on <lg screens, shows a fade +
// "Swipe" pill while more columns exist off-screen to the right. The pill and
// fades disappear once the user has scrolled (and reappear if scrolled back).

interface TableScrollProps {
  children: ReactNode
  className?: string
}

export default function TableScroll({ children, className }: TableScrollProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [canScrollLeft, setCanScrollLeft] = useState(false)
  const [canScrollRight, setCanScrollRight] = useState(false)

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return

    function update() {
      const node = scrollRef.current
      if (!node) return
      setCanScrollLeft(node.scrollLeft > 4)
      setCanScrollRight(node.scrollLeft < node.scrollWidth - node.clientWidth - 4)
    }

    update()
    const resizeObserver = new ResizeObserver(update)
    resizeObserver.observe(el)
    if (el.firstElementChild) resizeObserver.observe(el.firstElementChild)
    const mutationObserver = new MutationObserver(update)
    mutationObserver.observe(el, { childList: true, subtree: true })
    window.addEventListener('resize', update)
    return () => {
      resizeObserver.disconnect()
      mutationObserver.disconnect()
      window.removeEventListener('resize', update)
    }
  }, [])

  return (
    <div className={cn('relative', className)}>
      <div ref={scrollRef} onScroll={() => {
        const node = scrollRef.current
        if (!node) return
        setCanScrollLeft(node.scrollLeft > 4)
        setCanScrollRight(node.scrollLeft < node.scrollWidth - node.clientWidth - 4)
      }} className="overflow-x-auto rounded-[inherit]">
        {children}
      </div>

      {canScrollLeft && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 z-10 w-8 bg-gradient-to-r from-background/90 to-transparent lg:hidden"
        />
      )}
      {canScrollRight && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 z-10 w-8 bg-gradient-to-l from-background/90 to-transparent lg:hidden"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-2 top-11 z-20 flex items-center gap-0.5 rounded-full bg-foreground/80 py-0.5 pl-2 pr-1.5 text-[10px] font-medium text-background shadow-sm lg:hidden"
          >
            Swipe
            <ChevronRight className="h-3 w-3" />
          </div>
        </>
      )}
    </div>
  )
}
