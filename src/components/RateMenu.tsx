import { GaugeIcon } from 'lucide-react'
import { commands } from '@/session/player'
import { usePlayer } from '@/session/store'
import { ControlMenu } from './ControlMenu'
import { MenuItem } from './MenuItem'
import { formatRate, labels } from './messages'

const rates = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]

export function RateMenu() {
  const current = usePlayer((state) => state.settings.rate)

  return (
    <ControlMenu label={labels.rate} icon={<GaugeIcon />} className="w-32 gap-0.5 p-1">
      {(close) =>
        rates.map((rate) => (
          <MenuItem
            key={rate}
            selected={rate === current}
            onSelect={() => {
              commands.setRate(rate)
              close()
            }}
          >
            {formatRate(rate)}
          </MenuItem>
        ))
      }
    </ControlMenu>
  )
}
