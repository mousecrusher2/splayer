import { Toast } from '@base-ui/react/toast'
import { XIcon } from 'lucide-react'
import { type ComponentProps, useEffect } from 'react'
import { store, usePlayer } from '@/session/store'
import { ControlButton } from './ControlButton'
import { labels } from './messages'

const manager = Toast.createToastManager()
const visibleMilliseconds = 8000
/** 一度に見せる数。これを超えると、古いものから隠れる。 */
const visibleCount = 5
let lastShown = 0

/** 再生を止めずに重ねて表示し、一定時間で消える通知。`body` の直下に描くため、全画面でも見える。 */
export function Notices() {
  const notices = usePlayer((state) => state.notices)

  useEffect(() => {
    for (const { id, message } of notices) {
      // 番号は増えていくだけなので、消えかけの通知をもう一度出すことはない。
      if (id <= lastShown) continue
      lastShown = id
      manager.add({
        id: String(id),
        title: message,
        // 時間は、`NoticeItem` で数える。
        timeout: 0,
        onRemove: () => store.removeNotice(id),
      })
    }
  }, [notices])

  return (
    <Toast.Provider toastManager={manager} limit={visibleCount}>
      <Toast.Portal>
        <Toast.Viewport className="pointer-events-none fixed top-4 right-4 left-4 z-60 flex flex-col items-end gap-2 outline-none">
          <NoticeList />
        </Toast.Viewport>
      </Toast.Portal>
    </Toast.Provider>
  )
}

function NoticeList() {
  const { toasts } = Toast.useToastManager()
  return toasts.map((toast) => <NoticeItem key={toast.id} toast={toast} />)
}

function NoticeItem({ toast }: Pick<ComponentProps<typeof Toast.Root>, 'toast'>) {
  const { close } = Toast.useToastManager()
  const { id, limited = false } = toast
  // 部品に任せると、ウィンドウがフォーカスを失っている間と、ポインターが上にある間は消えず(FR-015)、隠れている間も
  // 時間が進んで、読まれないまま消える(FR-027)。そのため、見えている間だけを自分で数える。
  useEffect(() => {
    if (limited) return
    const timer = setTimeout(() => close(id), visibleMilliseconds)
    return () => clearTimeout(timer)
  }, [id, limited, close])

  return (
    <Toast.Root
      toast={toast}
      data-testid="notice"
      className="pointer-events-auto w-full max-w-md rounded-xl border bg-popover text-popover-foreground shadow-lg transition-opacity duration-200 data-ending-style:opacity-0 data-limited:hidden data-starting-style:opacity-0"
    >
      <Toast.Content className="flex items-start gap-3 p-3 pl-4">
        <Toast.Title className="min-w-0 flex-1 py-1 text-sm wrap-anywhere" />
        <Toast.Close render={<ControlButton label={labels.close} size="icon-sm" />}>
          <XIcon aria-hidden="true" />
        </Toast.Close>
      </Toast.Content>
    </Toast.Root>
  )
}
