import {
  Bookmark,
  Compass,
  Heart,
  Home,
  MessageCircle,
  Play,
  Plus,
  Repeat2,
  Search,
  Send,
  User
} from 'lucide-react'
import styles from '../../video-stage.module.css'

export function ReelsChrome() {
  return (
    <div className={styles.safeZones} aria-hidden="true">
      <div className={styles.igTop}>
        <Plus size={16} strokeWidth={2.25} />
        <span className={styles.igHead}>
          <span data-active="true">Reels</span>
          <span>Друзья</span>
          <span className={styles.igFaces}>
            <i />
            <i />
          </span>
        </span>
      </div>
      <div className={styles.igRail}>
        <span className={styles.igAction}>
          <Heart size={20} strokeWidth={2} />
          286 тыс.
        </span>
        <span className={styles.igAction}>
          <MessageCircle size={20} strokeWidth={2} />
          1 401
        </span>
        <span className={styles.igAction}>
          <Repeat2 size={20} strokeWidth={2} />
          8 246
        </span>
        <span className={styles.igAction}>
          <Send size={20} strokeWidth={2} />
          105 тыс.
        </span>
        <span className={styles.igAction}>
          <Bookmark size={20} strokeWidth={2} />
          12,6 тыс.
        </span>
        <span className={styles.igThumb} />
      </div>
      <div className={styles.igBottom}>
        <span className={styles.igAuthor}>
          <span className={styles.igAvatar} />
          <span>имя</span>
          <span className={styles.igFollow}>Подписаться</span>
        </span>
        <span className={styles.igHandle}>@имя</span>
        <span className={styles.igProgress} />
        <span className={styles.igNav}>
          <Home size={16} strokeWidth={2} />
          <span className={styles.igNavOn}>
            <Play size={13} strokeWidth={2.25} />
          </span>
          <Compass size={16} strokeWidth={2} />
          <Search size={16} strokeWidth={2} />
          <User size={16} strokeWidth={2} />
        </span>
      </div>
    </div>
  )
}
