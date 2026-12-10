import type { ICutEnhancements, ICutLook } from '../../../../shared/i-cut'
import { fileLabel } from '@/utils/file-label'
import styles from './cut-enhancements.module.css'

type IToggleKey = 'cleanAudio' | 'autoColor' | 'zoomCuts' | 'keywords'

const toggles: { key: IToggleKey; title: string; hint: string }[] = [
  { key: 'cleanAudio', title: 'Чистый звук', hint: 'Шумодав и громкость как на YouTube' },
  { key: 'autoColor', title: 'Автоцвет', hint: 'Чуть больше контраста, оттенок кожи не меняется' },
  { key: 'zoomCuts', title: 'Зум на склейках', hint: 'Прячет прыжки кадра' },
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

export function CutEnhancements({ value, disabled, captionsOn, onChange, onChooseMusic }: ICutEnhancementsProps) {
  return (
    <div className={styles.group}>
      <span className={styles.heading}>Улучшения</span>

      {toggles.map((toggle) => (
        <label key={toggle.key} className={styles.toggle}>
          <span className={styles.text}>
            <span className={styles.title}>{toggle.title}</span>
            <span className={styles.hint}>{toggle.hint}</span>
          </span>
          <input
            className={styles.switch}
            type="checkbox"
            role="switch"
            checked={toggle.key === 'keywords' && !captionsOn ? false : value[toggle.key]}
            disabled={disabled || (toggle.key === 'keywords' && !captionsOn)}
            onChange={(event) => onChange({ ...value, [toggle.key]: event.target.checked })}
          />
        </label>
      ))}

      <label className={styles.toggle}>
        <span className={styles.text}>
          <span className={styles.title}>Стиль цвета</span>
        </span>
        <select
          className={styles.select}
          value={value.look}
          disabled={disabled}
          onChange={(event) => {
            const next = looks.find((look) => look.value === event.target.value)
            if (next) onChange({ ...value, look: next.value })
          }}
        >
          {looks.map((look) => (
            <option key={look.value} value={look.value}>
              {look.label}
            </option>
          ))}
        </select>
      </label>

      <div className={styles.toggle}>
        <span className={styles.text}>
          <span className={styles.title}>Фоновая музыка</span>
          <span className={styles.hint}>
            {value.musicPath ? fileLabel(value.musicPath) : 'Приглушается, когда ты говоришь'}
          </span>
        </span>
        {value.musicPath ? (
          <button
            className={styles.button}
            type="button"
            disabled={disabled}
            onClick={() => onChange({ ...value, musicPath: null })}
          >
            Убрать
          </button>
        ) : (
          <button className={styles.button} type="button" disabled={disabled} onClick={onChooseMusic}>
            Выбрать
          </button>
        )}
      </div>
    </div>
  )
}
