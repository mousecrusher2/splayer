import { FolderOpenIcon } from 'lucide-react'
import { useRef } from 'react'
import { Button } from '@/components/ui/button'
import { openFiles } from '@/session/player'
import { ControlButton } from './ControlButton'
import { labels } from './messages'

/** 「ファイルを開く」ボタン。`compact` では、操作部に合わせてアイコンだけにする。 */
export function FilePicker({ compact = false }: { compact?: boolean }) {
  const input = useRef<HTMLInputElement>(null)
  const choose = () => input.current?.click()

  return (
    <>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        data-testid="file-input"
        onChange={({ currentTarget }) => {
          const files = [...(currentTarget.files ?? [])]
          // 同じファイルをもう一度選んでも `change` が届くようにする。
          currentTarget.value = ''
          openFiles(files)
        }}
      />
      {compact ? (
        <ControlButton label={labels.openFile} onClick={choose}>
          <FolderOpenIcon />
        </ControlButton>
      ) : (
        <Button size="lg" onMouseDown={(event) => event.preventDefault()} onClick={choose}>
          <FolderOpenIcon />
          {labels.openFile}
        </Button>
      )}
    </>
  )
}
