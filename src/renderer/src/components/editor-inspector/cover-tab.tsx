import { Button, Input } from '@timmi0-o/frontend-core/ui-kit'
import { POSTER_PRESETS, posterPreset } from '@/utils/poster-presets'
import { mediaSrc } from '@/utils/media-src'
import styles from './editor-inspector.module.css'

interface ICoverTabProps {
  preset: string
  title: string
  imagePath: string | null
  loading: boolean
  error: string
  disabled: boolean
  onPreset: (preset: string) => void
  onTitle: (title: string) => void
  onGenerate: () => void
  onReveal: (filePath: string) => void
}

export function CoverTab({
  preset,
  title,
  imagePath,
  loading,
  error,
  disabled,
  onPreset,
  onTitle,
  onGenerate,
  onReveal
}: ICoverTabProps) {
  const selected = posterPreset(preset)
  const needsTitle = selected.text && !title.trim()

  return (
    <section className={styles.section}>
      <h3 className={styles.sectionTitle}>Обложка</h3>
      <p className={styles.note}>
        Картинка строится локальной моделью из текущего кадра. Первый запуск скачает несколько гигабайт и будет долгим.
        Русские буквы внутри картинки часто получаются кривыми.
      </p>
      <div className={styles.styleTiles}>
        {POSTER_PRESETS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={styles.tile}
            data-selected={item.id === selected.id}
            disabled={disabled || loading}
            onClick={() => onPreset(item.id)}
          >
            <span className={styles.tileLabel}>{item.label}</span>
            <span className={styles.tileHint}>{item.hint}</span>
          </button>
        ))}
      </div>
      {selected.text ? (
        <label className={styles.field}>
          <span className={styles.fieldLabel}>Фраза на обложке</span>
          <Input
            size="sm"
            isClearable
            maxLength={80}
            placeholder="Короткая фраза"
            value={title}
            onChange={(event) => onTitle(event.target.value)}
            onClear={() => onTitle('')}
          />
        </label>
      ) : null}
      <Button variant="primary" size="sm" isDisabled={disabled || needsTitle} isPending={loading} onClick={onGenerate}>
        Сгенерировать
      </Button>
      {error ? <p className={styles.note}>{error}</p> : null}
      {imagePath ? (
        <div className={styles.coverResult}>
          <img className={styles.coverImage} src={mediaSrc(imagePath)} alt="Обложка" />
          <Button variant="ghost" size="xs" onClick={() => onReveal(imagePath)}>
            Показать в Finder
          </Button>
        </div>
      ) : null}
    </section>
  )
}
