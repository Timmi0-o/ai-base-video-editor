import { Select, Slider } from '@timmi0-o/frontend-core/ui-kit'
import { SettingSwitch } from '@/components/shared/setting-switch'
import { sliderNumber } from '@/utils/slider-number'
import styles from './editor-inspector.module.css'
import type { IInspectorTabProps } from './types/i-inspector-tab'

const languageOptions: { value: 'ru' | 'en' | 'auto'; label: string }[] = [
  { value: 'ru', label: 'Русский' },
  { value: 'en', label: 'English' },
  { value: 'auto', label: 'Определить автоматически' }
]

export function CutTab({ settings, onChange, onEnhancementsChange }: IInspectorTabProps) {
  const { enhancements } = settings
  return (
    <>
      <section className={styles.section}>
        <h3 className={styles.sectionTitle}>Речь</h3>
        <Select
          label="Язык"
          options={languageOptions}
          value={settings.language}
          onChange={(next) => {
            if (next === 'ru' || next === 'en' || next === 'auto') onChange({ language: next })
          }}
        />
      </section>

      <section className={styles.section}>
        <h3 className={styles.sectionTitle}>Паузы</h3>
        <SettingSwitch
          label="Вырезать паузы"
          description={settings.cutSilence ? 'Склейка резким кадром' : 'Ролик останется целиком'}
          isChecked={settings.cutSilence}
          onCheckedChange={(cutSilence) => onChange({ cutSilence })}
        />
        {settings.cutSilence ? (
          <Slider
            label="Резать паузы длиннее"
            min={0.3}
            max={1.2}
            step={0.1}
            value={settings.minSilenceSeconds}
            formatValue={(value) => `${value.toFixed(1)} с`}
            onValueChange={(value) => onChange({ minSilenceSeconds: sliderNumber(value) })}
          />
        ) : null}
        <SettingSwitch
          label="Вырезать слова-паразиты"
          description="«эээ», «ну», «короче», «типа» и повторы"
          isChecked={enhancements.cutFillers}
          onCheckedChange={(cutFillers) => onEnhancementsChange({ cutFillers })}
        />
        <SettingSwitch
          label="Сильная фраза в начале"
          description="Короткий кусок из середины встанет первым и в превью, и в файле. Фразу можно выбрать в тексте слева."
          isChecked={settings.hook}
          onCheckedChange={(hook) => onChange({ hook })}
        />
      </section>

      <section className={styles.section}>
        <h3 className={styles.sectionTitle}>Склейки</h3>
        <SettingSwitch
          label="Зум на склейках"
          description={enhancements.shotZoom ? 'Выключен, пока включён плавный зум' : 'Прячет прыжки кадра'}
          isChecked={enhancements.shotZoom ? false : enhancements.zoomCuts}
          isDisabled={enhancements.shotZoom}
          onCheckedChange={(zoomCuts) => onEnhancementsChange({ zoomCuts })}
        />
        <SettingSwitch
          label="Плавный зум"
          description="Медленно приближает и на каждой склейке начинает заново"
          isChecked={enhancements.shotZoom}
          onCheckedChange={(shotZoom) =>
            onEnhancementsChange(shotZoom ? { shotZoom: true, zoomCuts: false } : { shotZoom: false })
          }
        />
        {enhancements.shotZoom ? (
          <Slider
            label="Зумить склейки длиннее"
            min={1}
            max={8}
            step={0.5}
            value={enhancements.shotZoomMinSeconds}
            formatValue={(seconds) => `${seconds.toFixed(1)} с`}
            onValueChange={(value) => onEnhancementsChange({ shotZoomMinSeconds: sliderNumber(value) })}
          />
        ) : null}
      </section>
    </>
  )
}
