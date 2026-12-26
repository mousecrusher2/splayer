import type { ComponentProps } from 'react'
import { Button } from '@/components/ui/button'

/**
 * 操作部のボタンと、一覧や通知を閉じるボタン。マウスやタップで押してもフォーカスを移さない。押した直後の `Space` が、同じボタンを
 * もう一度押すことを防ぐためである(contracts/ui-operations.md の「2. キー操作」)。
 */
export function ControlButton({
  label,
  onMouseDown,
  ...props
}: ComponentProps<typeof Button> & { label: string }) {
  return (
    <Button
      variant="ghost"
      size="icon-lg"
      aria-label={label}
      title={label}
      {...props}
      // 一覧を開くボタンでは、部品の側も `onMouseDown` を渡してくる。
      onMouseDown={(event) => {
        event.preventDefault()
        onMouseDown?.(event)
      }}
    />
  )
}
