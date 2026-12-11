import { Button, Slider } from '@timmi0-o/frontend-core/ui-kit'
import { Music } from 'lucide-react'
import { SettingSwitch } from '@/components/shared/setting-switch'
import { fileLabel } from '@/utils/file-label'
import { sliderNumber } from '@/utils/slider-number'
import styles from './editor-inspector.module.css'
import type { IInspectorTabProps } from './types/i-inspector-tab'

interface ISoundTabProps extends IInspectorTabProps {
  onChooseMusic: () => void
}

export function SoundTab({ settings, onEnhancementsChange, onChooseMusic }: ISoundTabProps) {
  const { enhancements } = settings
  return (
    <>
      <section className={styles.section}>
        <h3 className={styles.sectionTitle}>Голос</h3>
        <SettingSwitch
          label="Чистый звук"
          description="Шумодав и громкость как на YouTube"
          isChecked={enhancements.cleanAudio}
          onCheckedChange={(cleanAudio) => onEnhancementsChange({ cleanAudio })}
        />
        <SettingSwitch
          label="Плавный звук по краям"
          description="Мягкое появление и затухание в начале и конце"
          isChecked={enhancements.audioFade}
          onCheckedChange={(audioFade) => onEnhancementsChange({ audioFade })}
        />
      </section>

      <section className={styles.section}>
        <h3 className={styles.sectionTitle}>Фоновая музыка</h3>
        <div className={styles.fileRow}>
          <span className={styles.fileIcon} aria-hidden="true">
            <Music size={16} strokeWidth={2} />
          </span>
          <span className={styles.fileText}>
            <span className={styles.fileName}>
              {enhancements.musicPath ? fileLabel(enhancements.musicPath) : 'Без музыки'}
            </span>
            <span className={styles.fileHint}>Приглушается, когда ты говоришь</span>
          </span>
          {enhancements.musicPath ? (
            <Button variant="ghost" size="xs" onClick={() => onEnhancementsChange({ musicPath: null })}>
              Убрать
            </Button>
          ) : (
            <Button variant="secondary" size="xs" onClick={onChooseMusic}>
              Выбрать
            </Button>
          )}
        </div>
        {enhancements.musicPath ? (
          <Slider
            label="Громкость музыки"
            min={0.05}
            max={0.5}
            step={0.01}
            value={enhancements.musicVolume}
            formatValue={(volume) => `${Math.round(volume * 100)}%`}
            onValueChange={(value) => onEnhancementsChange({ musicVolume: sliderNumber(value) })}
          />
        ) : null}
      </section>
    </>
  )
}
