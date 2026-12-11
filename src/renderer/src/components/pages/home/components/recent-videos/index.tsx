import { Button } from '@timmi0-o/frontend-core/ui-kit'
import { Film, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { IVideoInfo } from '../../../../../../../shared/i-cut'
import { fileLabel } from '@/utils/file-label'
import { formatDuration, formatOpenedAt } from '@/utils/format-time'
import { mediaSrc } from '@/utils/media-src'
import type { IRecentVideo } from '@/utils/recent-videos'
import styles from './recent-videos.module.css'

interface IRecentVideosProps {
  items: IRecentVideo[]
  onOpen: (path: string) => void
  onRemove: (path: string) => void
  onClear: () => void
}

function qualityLabel(info: IVideoInfo): string | null {
  if (!info.width || !info.height) return null
  const short = Math.min(info.width, info.height)
  const quality = short >= 2160 ? '4K' : `${short}p`
  return info.height > info.width ? `${quality} · вертикальное` : quality
}

function RecentVideoCard({ item, onOpen, onRemove }: { item: IRecentVideo } & Omit<IRecentVideosProps, 'items' | 'onClear'>) {
  const [info, setInfo] = useState<IVideoInfo | null>(null)

  useEffect(() => {
    if (!window.cut?.videoInfo) return
    let cancelled = false
    void window.cut
      .videoInfo(item.path)
      .then((next) => {
        if (!cancelled) setInfo(next)
      })
      .catch(() => {
        if (!cancelled) setInfo(null)
      })
    return () => {
      cancelled = true
    }
  }, [item.path])

  const missing = info?.exists === false
  const quality = info ? qualityLabel(info) : null
  const meta = missing ? 'Файл не найден' : [formatOpenedAt(item.openedAt), quality].filter(Boolean).join(' · ')

  return (
    <li className={styles.card} data-missing={missing}>
      <button type="button" className={styles.open} disabled={missing} onClick={() => onOpen(item.path)}>
        <span className={styles.thumb} data-loading={info === null}>
          {info?.thumbnailPath ? (
            <img className={styles.image} src={mediaSrc(info.thumbnailPath)} alt="" draggable={false} />
          ) : (
            <Film className={styles.placeholder} size={28} strokeWidth={1.5} aria-hidden="true" />
          )}
          {info?.duration ? <span className={styles.duration}>{formatDuration(info.duration)}</span> : null}
        </span>
        <span className={styles.name} title={item.path}>
          {fileLabel(item.path)}
        </span>
        <span className={styles.meta}>{meta}</span>
      </button>
      <Button
        className={styles.remove}
        variant="unstyled"
        isIconOnly
        aria-label={`Убрать ${fileLabel(item.path)} из недавних`}
        onClick={() => onRemove(item.path)}
      >
        <X size={14} strokeWidth={2.25} />
      </Button>
    </li>
  )
}

export function RecentVideos({ items, onOpen, onRemove, onClear }: IRecentVideosProps) {
  return (
    <section className={styles.section}>
      <div className={styles.header}>
        <h2 className={styles.title}>
          Недавние <span className={styles.count}>{items.length}</span>
        </h2>
        {items.length > 0 ? (
          <Button variant="ghost" size="xs" onClick={onClear}>
            Очистить список
          </Button>
        ) : null}
      </div>

      {items.length > 0 ? (
        <ul className={styles.grid}>
          {items.map((item) => (
            <RecentVideoCard key={item.path} item={item} onOpen={onOpen} onRemove={onRemove} />
          ))}
        </ul>
      ) : (
        <div className={styles.empty}>
          <Film size={20} strokeWidth={1.75} aria-hidden="true" />
          <span>Здесь появятся видео, которые ты откроешь</span>
        </div>
      )}
    </section>
  )
}
