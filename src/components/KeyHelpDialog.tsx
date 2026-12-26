import { XIcon } from 'lucide-react'
import { useRef } from 'react'
import { Dialog, DialogClose, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { isMac, keyHelp } from '@/controls/keyboard'
import { store, usePlayer } from '@/session/store'
import { ControlButton } from './ControlButton'
import { labels } from './messages'

const rows = keyHelp(isMac())

/** キー操作の一覧。 */
export function KeyHelpDialog() {
  const open = usePlayer((state) => state.keyHelpOpen)
  const popup = useRef<HTMLDivElement>(null)

  return (
    <Dialog open={open} onOpenChange={(next) => store.setKeyHelp(next)}>
      <DialogContent
        ref={popup}
        data-testid="key-help"
        showCloseButton={false}
        className="max-h-[90%] grid-rows-[auto_minmax(0,1fr)] sm:max-w-2xl"
        // 閉じるボタンにフォーカスを置くと、`Space` で閉じてしまう。
        initialFocus={popup}
        finalFocus={false}
      >
        <header className="flex items-center justify-between">
          <DialogTitle>{labels.keyHelp}</DialogTitle>
          <DialogClose render={<ControlButton label={labels.close} />}>
            <XIcon />
          </DialogClose>
        </header>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 overflow-y-auto">
          {rows.map(({ keys, description }) => (
            <div key={keys} className="col-span-2 grid grid-cols-subgrid">
              <dt>
                <kbd className="rounded-md bg-muted px-2 py-0.5 font-sans whitespace-nowrap">{keys}</kbd>
              </dt>
              <dd>{description}</dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  )
}
