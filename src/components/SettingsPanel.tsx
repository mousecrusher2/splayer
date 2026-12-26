import { SettingsIcon } from 'lucide-react'
import { store, usePlayer } from '@/session/store'
import { ControlMenu } from './ControlMenu'
import { labels } from './messages'

/** 設定画面。普通の部品として、キーボードでも操作できる。 */
export function SettingsPanel() {
  return (
    <ControlMenu label={labels.settings} icon={<SettingsIcon />} className="w-72">
      {() => <AnalysisSetting />}
    </ControlMenu>
  )
}

/** ラウドネスの解析のオプトアウト(FR-038)。 */
function AnalysisSetting() {
  const enabled = usePlayer((state) => state.settings.analyzeLoudness)
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4">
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
