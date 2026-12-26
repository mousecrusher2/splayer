import { type ReactNode, useState } from 'react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { ControlButton } from './ControlButton'
import { useKeepControls } from './hooks'

/** 操作部のボタンから開く一覧。開いている間は、操作部も一覧も消さない(FR-009)。 */
export function ControlMenu({
  label,
  icon,
  disabled,
  className,
  nativeKeys = false,
  children,
}: {
  label: string
  icon: ReactNode
  disabled?: boolean
  className?: string
  /** 中にフォーカスがある間、キーを部品とブラウザに任せるか。 */
  nativeKeys?: boolean
  children: (close: () => void) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  // 閉じておかないと、また使えるようになったときに、操作していないのに開く。
  if (open && disabled) setOpen(false)
  useKeepControls(label, open)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<ControlButton label={label} disabled={disabled} />}>{icon}</PopoverTrigger>
      <PopoverContent
        aria-label={label}
        data-native-keys={nativeKeys || undefined}
        side="top"
        align="end"
        sideOffset={12}
        className={className}
        // キーボードで開いたときだけ中へ移す。閉じたときは、開いたボタンへ戻さない。
        initialFocus={(openType) => openType === 'keyboard'}
        finalFocus={false}
      >
        {children(() => setOpen(false))}
      </PopoverContent>
    </Popover>
  )
}
