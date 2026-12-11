import { Select, Slider } from '@timmi0-o/frontend-core/ui-kit'
import type { ICaptionAnimation, ICaptionLayout, ICaptionStyle } from '../../../../../../../shared/i-cut'
import { ColorSwatches } from '@/components/shared/color-swatches'
import { SettingSwitch } from '@/components/shared/setting-switch'
import { sliderNumber } from '@/utils/slider-number'
import styles from './editor-inspector.module.css'
import type { IInspectorTabProps } from './types/i-inspector-tab'

const captionStyles: { value: ICaptionStyle; label: string }[] = [
  { value: 'pill', label: 'Плашка' },
  { value: 'outline', label: 'Обводка' },
  { value: 'shadow', label: 'Тень' },
  { value: 'caps', label: 'Капс' },
  { value: 'karaoke', label: 'Караоке' },
  { value: 'neon', label: 'Неон' }
]

const captionLayouts: { value: ICaptionLayout; label: string }[] = [
  { value: 'line', label: 'Целой строкой' },
  { value: 'reveal', label: 'Слова по очереди' },
  { value: 'word', label: 'Одно слово' }
]

const captionAnimations: { value: ICaptionAnimation; label: string }[] = [
  { value: 'rise', label: 'Подъём' },
  { value: 'fade', label: 'Проявление' },
  { value: 'zoom', label: 'Приближение' },
  { value: 'bounce', label: 'Прыжок' },
  { value: 'slide', label: 'Сдвиг' },
  { value: 'none', label: 'Без анимации' }
]

const accentPresets = ['#4F46E5', '#FACC15', '#10B981', '#F43F5E', '#38BDF8', '#FFFFFF']
const textPresets = ['#FFFFFF', '#0A0A0A', '#FACC15', '#F43F5E', '#38BDF8', '#4ADE80']
const keywordPresets = ['#FCD34D', '#38BDF8', '#4ADE80', '#FB7185', '#C084FC']

export function CaptionsTab({ settings, onChange, onEnhancementsChange }: IInspectorTabProps) {
  return (
    <>
      <section className={styles.section}>
        <SettingSwitch
          label="Вшить субтитры"
          description="Слово подсвечивается по ходу речи"
          isChecked={settings.captions}
          onCheckedChange={(captions) => onChange({ captions })}
        />
      </section>

      {settings.captions ? (
        <>
          <section className={styles.section}>
            <h3 className={styles.sectionTitle}>Стиль</h3>
            <div className={styles.styleTiles} role="radiogroup" aria-label="Стиль субтитров">
              {captionStyles.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={settings.captionStyle === option.value}
                  className={styles.tile}
                  data-selected={settings.captionStyle === option.value}
                  onClick={() => onChange({ captionStyle: option.value })}
                >
                  <span className={styles.tileCanvas}>
                    <span className={styles.styleSample} data-style={option.value}>
                      <span
                        className={styles.styleWord}
                        data-style={option.value}
                        style={
                          option.value === 'pill'
                            ? { background: settings.captionAccentColor, color: settings.captionActiveTextColor }
                            : { color: settings.captionAccentColor }
                        }
                      >
                        Аа
                      </span>
                    </span>
                  </span>
                  <span className={styles.tileLabel}>{option.label}</span>
                </button>
              ))}
            </div>
            <Select
              label="Появление текста"
              options={captionLayouts}
              value={settings.captionLayout}
              onChange={(next) => {
                const layout = captionLayouts.find((item) => item.value === next)
                if (layout) onChange({ captionLayout: layout.value })
              }}
            />
            <Select
              label="Анимация смены"
              options={captionAnimations}
              value={settings.captionAnimation}
              onChange={(next) => {
                const animation = captionAnimations.find((item) => item.value === next)
                if (animation) onChange({ captionAnimation: animation.value })
              }}
            />
            <Slider
              label="Размер"
              min={0.7}
              max={1.5}
              step={0.1}
              value={settings.captionScale}
              formatValue={(value) => `${Math.round(value * 100)}%`}
              onValueChange={(value) => onChange({ captionScale: sliderNumber(value) })}
            />
            <Slider
              label="Высота в кадре"
              min={0.05}
              max={0.5}
              step={0.01}
              value={settings.captionPosition}
              formatValue={(value) => `${Math.round(value * 100)}%`}
              onValueChange={(value) => onChange({ captionPosition: sliderNumber(value) })}
            />
            <Slider
              label="Высота в 9:16"
              min={0.05}
              max={0.5}
              step={0.01}
              value={settings.captionPositionVertical}
              formatValue={(value) => `${Math.round(value * 100)}%`}
              onValueChange={(value) => onChange({ captionPositionVertical: sliderNumber(value) })}
            />
            <Slider
              label="Сдвиг влево и вправо"
              min={-0.35}
              max={0.35}
              step={0.01}
              value={settings.captionOffsetX}
              formatValue={(value) => {
                const amount = Math.round(Math.abs(value) * 100)
                if (amount === 0) return 'Центр'
                return value < 0 ? `Влево ${amount}%` : `Вправо ${amount}%`
              }}
              onValueChange={(value) => onChange({ captionOffsetX: sliderNumber(value) })}
            />
          </section>

          <section className={styles.section}>
            <h3 className={styles.sectionTitle}>Цвета</h3>
            <ColorSwatches
              label="Активное слово"
              value={settings.captionAccentColor}
              presets={accentPresets}
              onChange={(captionAccentColor) => onChange({ captionAccentColor })}
            />
            {settings.captionStyle === 'pill' ? (
              <ColorSwatches
                label="Текст на плашке"
                value={settings.captionActiveTextColor}
                presets={textPresets}
                onChange={(captionActiveTextColor) => onChange({ captionActiveTextColor })}
              />
            ) : null}
            <ColorSwatches
              label="Простой текст"
              value={settings.captionTextColor}
              presets={textPresets}
              onChange={(captionTextColor) => onChange({ captionTextColor })}
            />
            <ColorSwatches
              label="Ключевое слово"
              value={settings.captionKeywordColor}
              presets={keywordPresets}
              onChange={(captionKeywordColor) => onChange({ captionKeywordColor })}
            />
            <SettingSwitch
              label="Выделять ключевые слова"
              description="Локальная модель найдёт важное. В первый раз скачает около 2 ГБ"
              isChecked={settings.enhancements.keywords}
              onCheckedChange={(keywords) => onEnhancementsChange({ keywords })}
            />
          </section>
        </>
      ) : (
        <p className={styles.empty}>Субтитры выключены — ролик соберётся без текста поверх видео.</p>
      )}
    </>
  )
}
