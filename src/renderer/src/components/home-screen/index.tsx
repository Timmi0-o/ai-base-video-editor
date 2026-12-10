import { Button } from '@timmi0-o/frontend-core/ui-kit'
import { Layers, Scissors, Upload } from 'lucide-react'
import { useEffect } from 'react'
import { RecentVideos } from '@/components/recent-videos'
import type { IRecentVideo } from '@/utils/recent-videos'
import styles from './home-screen.module.css'

interface IHomeScreenProps {
  dropping: boolean
  recent: IRecentVideo[]
  onChooseVideo: () => void
  onChooseQueue: () => void
  onOpenRecent: (path: string) => void
  onRemoveRecent: (path: string) => void
  onClearRecent: () => void
}

export function HomeScreen({
  dropping,
  recent,
  onChooseVideo,
  onChooseQueue,
  onOpenRecent,
  onRemoveRecent,
  onClearRecent
}: IHomeScreenProps) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey && event.key.toLowerCase() === 'o') {
        event.preventDefault()
        onChooseVideo()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onChooseVideo])

  return (
    <main className={styles.home}>
      {dropping ? <div className={styles.dropCover}>Отпустите видео, чтобы открыть</div> : null}
      <header className={styles.titlebar} />

      <div className={styles.scroll}>
        <div className={styles.container}>
          <div className={styles.brand}>
            <span className={styles.logo} aria-hidden="true">
              <Scissors size={18} strokeWidth={2.25} />
            </span>
            <div>
              <h1 className={styles.title}>Нарезка</h1>
              <p className={styles.lead}>Монтаж говорящих видео прямо на этом Mac</p>
            </div>
          </div>

          <section className={styles.start}>
            <span className={styles.startIcon} aria-hidden="true">
              <Upload size={22} strokeWidth={1.9} />
            </span>
            <div className={styles.startText}>
              <h2 className={styles.startTitle}>Новый проект</h2>
              <p className={styles.startHint}>
                Паузы, субтитры, главы и клипы соберутся локально — запись никуда не загружается.
              </p>
              <p className={styles.formats}>MP4 · MOV · MKV · WEBM · M4V</p>
            </div>
            <div className={styles.startActions}>
              <Button variant="primary" size="md" onClick={onChooseVideo}>
                Выбрать видео
                <kbd className={styles.kbd}>⌘O</kbd>
              </Button>
              <Button variant="secondary" size="md" onClick={onChooseQueue}>
                <Layers size={16} strokeWidth={2} aria-hidden="true" />
                Несколько в очередь
              </Button>
            </div>
          </section>

          <RecentVideos items={recent} onOpen={onOpenRecent} onRemove={onRemoveRecent} onClear={onClearRecent} />
        </div>
      </div>
    </main>
  )
}
