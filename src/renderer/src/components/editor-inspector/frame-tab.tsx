import { Input, Select, Slider } from '@timmi0-o/frontend-core/ui-kit'
import { RectangleHorizontal, RectangleVertical, type LucideIcon } from 'lucide-react'
import type { ICutAspect, ICutLook } from '../../../../shared/i-cut'
import { SettingSwitch } from '@/components/setting-switch'
import { sliderNumber } from '@/utils/slider-number'
import styles from './editor-inspector.module.css'
import type { IInspectorTabProps } from './types'

const aspects: { value: ICutAspect; label: string; hint: string; icon: LucideIcon }[] = [
  { value: 'original', label: 'Исходный', hint: 'YouTube', icon: RectangleHorizontal },
  { value: '9:16', label: '9:16', hint: 'Shorts, Reels', icon: RectangleVertical }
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

export function FrameTab({ settings, onChange, onEnhancementsChange }: IInspectorTabProps) {
  const selectAspect = (aspect: ICutAspect) => {
    if (aspect === '9:16' && settings.captionPosition === 0.08) {
      onChange({ aspect, captionPosition: 0.24 })
      return
    }
    if (aspect === 'original' && settings.captionPosition === 0.24) {
      onChange({ aspect, captionPosition: 0.08 })
      return
    }
    onChange({ aspect })
  }

  return (
    <>
      <section className={styles.section}>
        <h3 className={styles.sectionTitle}>Формат</h3>
        <div className={styles.tiles} role="radiogroup" aria-label="Формат кадра">
          {aspects.map((option) => {
            const Icon = option.icon
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={settings.aspect === option.value}
                className={styles.tile}
                data-selected={settings.aspect === option.value}
                onClick={() => selectAspect(option.value)}
              >
                <Icon size={22} strokeWidth={1.75} aria-hidden="true" />
                <span className={styles.tileLabel}>{option.label}</span>
                <span className={styles.tileHint}>{option.hint}</span>
              </button>
            )
          })}
        </div>
        {settings.aspect === '9:16' ? (
          <>
            <SettingSwitch
              label="Размытые края"
              description="Весь кадр остаётся, пустое место заполняется размытием"
              isChecked={settings.frameFill === 'blur'}
              onCheckedChange={(blur) => onChange({ frameFill: blur ? 'blur' : 'crop' })}
            />
            {settings.frameFill === 'crop' ? (
              <Slider
                label="Сдвиг кадра"
                min={-1}
                max={1}
                step={0.05}
                value={settings.cropX}
                formatValue={(value) => (value === 0 ? 'Центр' : `${Math.round(value * 100)}%`)}
                onValueChange={(value) => onChange({ cropX: sliderNumber(value) })}
              />
            ) : null}
          </>
        ) : null}
      </section>

      <section className={styles.section}>
        <h3 className={styles.sectionTitle}>Титр в начале · 3.5 с</h3>
        <label className={styles.field}>
          <span className={styles.fieldLabel}>Заголовок</span>
          <Input
            size="sm"
            isClearable
            maxLength={80}
            placeholder="Имя или тема ролика"
            value={settings.introTitle}
            onChange={(event) => onChange({ introTitle: event.target.value })}
            onClear={() => onChange({ introTitle: '' })}
          />
        </label>
        {settings.introTitle.trim() ? (
          <label className={styles.field}>
            <span className={styles.fieldLabel}>Подзаголовок</span>
            <Input
              size="sm"
              isClearable
              maxLength={120}
              placeholder="Короткая подпись под заголовком"
              value={settings.introSubtitle}
              onChange={(event) => onChange({ introSubtitle: event.target.value })}
              onClear={() => onChange({ introSubtitle: '' })}
            />
          </label>
        ) : null}
      </section>

      <section className={styles.section}>
        <h3 className={styles.sectionTitle}>Цвет</h3>
        <SettingSwitch
          label="Автоцвет"
          description="Чуть больше контраста, оттенок кожи не меняется"
          isChecked={settings.enhancements.autoColor}
          onCheckedChange={(autoColor) => onEnhancementsChange({ autoColor })}
        />
        <Select
          label="Стиль цвета"
          options={looks}
          value={settings.enhancements.look}
          onChange={(next) => {
            const look = looks.find((item) => item.value === next)
            if (look) onEnhancementsChange({ look: look.value })
          }}
        />
      </section>
    </>
  )
}
