import { Button } from '@timmi0-o/frontend-core/ui-kit'
import { ChevronLeft } from 'lucide-react'
import type { ReactNode } from 'react'
import styles from './editor-topbar.module.css'

interface IEditorTopbarProps {
  title: string
  meta: string
  backDisabled: boolean
  onBack: () => void
  actions: ReactNode
}

export function EditorTopbar({ title, meta, backDisabled, onBack, actions }: IEditorTopbarProps) {
  return (
    <header className={styles.topbar}>
      <div className={styles.lead}>
        <Button
          className={styles.noDrag}
          variant="ghost"
          size="sm"
          isDisabled={backDisabled}
          title={backDisabled ? 'Дождись окончания сборки' : 'Ко всем проектам'}
          onClick={onBack}
        >
          <ChevronLeft size={16} strokeWidth={2} aria-hidden="true" />
          Проекты
        </Button>
        <span className={styles.divider} aria-hidden="true" />
        <div className={styles.file}>
          <span className={styles.title} title={title}>
            {title}
          </span>
          {meta ? <span className={styles.meta}>{meta}</span> : null}
        </div>
      </div>
      <div className={`${styles.actions} ${styles.noDrag}`}>{actions}</div>
    </header>
  )
}
