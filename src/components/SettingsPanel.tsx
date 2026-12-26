import { MinusIcon, PlusIcon, SettingsIcon } from 'lucide-react'
import { useId } from 'react'
import { store, usePlayer } from '@/session/store'
import { ControlButton } from './ControlButton'
import { ControlMenu } from './ControlMenu'
import { formatSeconds, labels } from './messages'

/** 設定画面。普通の部品として、キーボードでも操作できる。 */
export function SettingsPanel() {
  return (
    <ControlMenu label={labels.settings} icon={<SettingsIcon />} nativeKeys className="w-88 gap-3 p-4">
      {() => (
        <>
          <AnalysisSetting />
          <DoubleTapSetting />
        </>
      )}
    </ControlMenu>
  )
}

/** ラウドネスの解析のオプトアウト(FR-038)。 */
function AnalysisSetting() {
  const enabled = usePlayer((state) => state.settings.analyzeLoudness)
  return (
    <label className="flex min-h-8 cursor-pointer items-center justify-between gap-4">
      {labels.analyzeLoudness}
      <input
        type="checkbox"
        checked={enabled}
        onChange={({ target }) => store.updateSettings({ analyzeLoudness: target.checked })}
        className="size-4 accent-primary"
      />
    </label>
  )
}

/** 映像の左右のダブルタップで移動する秒数(FR-030)。 */
function DoubleTapSetting() {
  const seconds = usePlayer((state) => state.settings.doubleTapSeconds)
  const labelId = useId()
  const change = (difference: number) => store.updateSettings({ doubleTapSeconds: seconds + difference })
  return (
    <fieldset aria-labelledby={labelId} className="flex items-center justify-between gap-4">
      <span id={labelId}>{labels.doubleTapSeconds}</span>
      <div className="flex items-center gap-1">
        <ControlButton label={labels.decreaseSeconds} disabled={seconds <= 1} onClick={() => change(-1)}>
          <MinusIcon />
        </ControlButton>
        <output className="min-w-10 text-center tabular-nums">{formatSeconds(seconds)}</output>
        <ControlButton label={labels.increaseSeconds} onClick={() => change(1)}>
          <PlusIcon />
        </ControlButton>
      </div>
    </fieldset>
  )
}
