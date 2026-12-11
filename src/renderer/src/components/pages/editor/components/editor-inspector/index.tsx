import { Tabs } from '@timmi0-o/frontend-core/ui-kit'
import { memo, useState, type ReactNode } from 'react'
import { CaptionsTab } from './captions-tab'
import { CutTab } from './cut-tab'
import styles from './editor-inspector.module.css'
import { FrameTab } from './frame-tab'
import { SoundTab } from './sound-tab'
import type { IInspectorTabProps } from './types/i-inspector-tab'

interface IEditorInspectorProps extends IInspectorTabProps {
  locked: boolean
  insights: ReactNode
  cover: ReactNode
  onChooseMusic: () => void
}

type IInspectorTab = 'cut' | 'captions' | 'frame' | 'sound' | 'ai' | 'cover'

const tabs: { value: IInspectorTab; label: string }[] = [
  { value: 'cut', label: 'Монтаж' },
  { value: 'captions', label: 'Субтитры' },
  { value: 'frame', label: 'Кадр' },
  { value: 'sound', label: 'Звук' },
  { value: 'ai', label: 'AI' },
  { value: 'cover', label: 'Обложка' }
]

function isInspectorTab(value: string): value is IInspectorTab {
  return tabs.some((tab) => tab.value === value)
}

export const EditorInspector = memo(function EditorInspector({
  settings,
  locked,
  insights,
  cover,
  onChange,
  onEnhancementsChange,
  onChooseMusic
}: IEditorInspectorProps) {
  const [tab, setTab] = useState<IInspectorTab>('cut')
  const tabProps: IInspectorTabProps = { settings, onChange, onEnhancementsChange }

  return (
    <aside className={styles.inspector} data-locked={locked} inert={locked ? true : undefined}>
      <Tabs
        className={styles.tabs}
        variant="solid"
        size="sm"
        value={tab}
        onChange={(next) => {
          if (isInspectorTab(next)) setTab(next)
        }}
        items={tabs}
      >
        <Tabs.Panel value="cut" className={styles.panel}>
          <CutTab {...tabProps} />
        </Tabs.Panel>
        <Tabs.Panel value="captions" className={styles.panel}>
          <CaptionsTab {...tabProps} />
        </Tabs.Panel>
        <Tabs.Panel value="frame" className={styles.panel}>
          <FrameTab {...tabProps} />
        </Tabs.Panel>
        <Tabs.Panel value="sound" className={styles.panel}>
          <SoundTab {...tabProps} onChooseMusic={onChooseMusic} />
        </Tabs.Panel>
        <Tabs.Panel value="ai" className={styles.panel}>
          {insights}
        </Tabs.Panel>
        <Tabs.Panel value="cover" className={styles.panel}>
          {cover}
        </Tabs.Panel>
      </Tabs>
    </aside>
  )
})
