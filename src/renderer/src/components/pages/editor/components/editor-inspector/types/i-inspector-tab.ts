import type { ICutEnhancements } from '../../../../../../../../shared/i-cut'
import type { IEditorSettings, IEditorSettingsPatch } from '@/utils/editor-settings'

export interface IInspectorTabProps {
  settings: IEditorSettings
  onChange: (patch: IEditorSettingsPatch) => void
  onEnhancementsChange: (patch: Partial<ICutEnhancements>) => void
}
