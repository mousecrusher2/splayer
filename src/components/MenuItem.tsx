import { CheckIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/** 一覧の1行。選んでいる行に印を付ける。 */
export function MenuItem({
  selected,
  onSelect,
  children,
}: {
  selected: boolean
  onSelect: () => void
  children: ReactNode
}) {
  return (
    <Button
      variant="ghost"
      aria-pressed={selected}
      className="h-auto min-h-8 w-full justify-start gap-2 py-1 text-left whitespace-normal"
      onMouseDown={(event) => event.preventDefault()}
      onClick={onSelect}
    >
      <CheckIcon aria-hidden="true" className={cn(!selected && 'invisible')} />
      <span className="min-w-0 flex-1 wrap-anywhere">{children}</span>
    </Button>
  )
}
