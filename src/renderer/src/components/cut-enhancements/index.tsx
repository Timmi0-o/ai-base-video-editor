import { Fragment } from 'react'
import { Button, Select, Slider } from '@timmi0-o/frontend-core/ui-kit'
import type { ICutEnhancements, ICutLook } from '../../../../shared/i-cut'
import { SettingSwitch } from '@/components/setting-switch'
import { fileLabel } from '@/utils/file-label'
import styles from './cut-enhancements.module.css'

type IToggleKey = 'cleanAudio' | 'autoColor' | 'zoomCuts' | 'shotZoom' | 'keywords'

const toggles: { key: IToggleKey; title: string; hint: string }[] = [
  { key: 'cleanAudio', title: 'Чистый звук', hint: 'Шумодав и громкость как на YouTube' },
  { key: 'autoColor', title: 'Автоцвет', hint: 'Чуть больше контраста, оттенок кожи не меняется' },
  { key: 'zoomCuts', title: 'Зум на склейках', hint: 'Прячет прыжки кадра' },
  { key: 'shotZoom', title: 'Плавный зум', hint: 'Приближает и на каждой склейке начинает заново' },
  {
    key: 'keywords',
    title: 'Ключевые слова',
    hint: 'Локальная модель выделит важное. В первый раз скачает около 2 ГБ'
  }
]

const looks: { value: ICutLook; label: string }[] = [
  { value: 'none', label: 'Без стиля' },
  { value: 'clean', label: 'Чисто' },
  { value: 'film', label: 'Кино' },
  { value: 'sunset', label: 'Закат' },
  { value: 'warm', label: 'Тёплый' },
  { value: 'cool', label: 'Холодный' },
  { value: 'fade', label: 'Плёнка' },
  { value: 'vivid', label: 'Сочно' }
]

interface ICutEnhancementsProps {
  value: ICutEnhancements
  disabled: boolean
  captionsOn: boolean
  onChange: (next: ICutEnhancements) => void
  onChooseMusic: () => void
}

function sliderNumber(value: number | readonly number[]): number {
  return typeof value === 'number' ? value : (value[0] ?? 0)
}

export function CutEnhancements({ value, disabled, captionsOn, onChange, onChooseMusic }: ICutEnhancementsProps) {
  return (
    <div className={styles.group}>
      <span className={styles.heading}>Улучшения</span>

      {toggles.map((toggle) => {
        const locked = (toggle.key === 'keywords' && !captionsOn) || (toggle.key === 'zoomCuts' && value.shotZoom)
        const description =
          toggle.key === 'zoomCuts' && value.shotZoom ? 'Выключен, пока включён плавный зум' : toggle.hint
        return (
          <Fragment key={toggle.key}>
            <SettingSwitch
              label={toggle.title}
              description={description}
              isChecked={locked ? false : value[toggle.key]}
              isDisabled={disabled || locked}
              onCheckedChange={(isChecked) => {
                if (toggle.key === 'shotZoom' && isChecked) {
                  onChange({ ...value, shotZoom: true, zoomCuts: false })
                  return
                }
                onChange({ ...value, [toggle.key]: isChecked })
              }}
            />
            {toggle.key === 'shotZoom' && value.shotZoom ? (
              <Slider
                label="Зумить склейки длиннее"
                min={1}
                max={8}
                step={0.5}
                value={value.shotZoomMinSeconds}
                formatValue={(seconds) => `${seconds.toFixed(1)} с`}
                onValueChange={(next) => onChange({ ...value, shotZoomMinSeconds: sliderNumber(next) })}
              />
            ) : null}
          </Fragment>
        )
      })}

      <Select
        label="Стиль цвета"
        options={looks}
        value={value.look}
        isDisabled={disabled}
        onChange={(next) => {
          const look = looks.find((item) => item.value === next)
          if (look) onChange({ ...value, look: look.value })
        }}
      />

      <div className={styles.music}>
        <span className={styles.text}>
          <span className={styles.title}>Фоновая музыка</span>
          <span className={styles.hint}>
            {value.musicPath ? fileLabel(value.musicPath) : 'Приглушается, когда ты говоришь'}
          </span>
        </span>
        {value.musicPath ? (
          <Button variant="secondary" size="sm" isDisabled={disabled} onClick={() => onChange({ ...value, musicPath: null })}>
            Убрать
          </Button>
        ) : (
          <Button variant="secondary" size="sm" isDisabled={disabled} onClick={onChooseMusic}>
            Выбрать
          </Button>
        )}
      </div>
    </div>
  )
}
