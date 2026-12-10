import { Button, DropdownMenu } from '@timmi0-o/frontend-core/ui-kit'
import { ChevronDown, Download } from 'lucide-react'
import { fileLabel } from '@/utils/file-label'
import styles from './export-menu.module.css'

interface IExportMenuProps {
  outputPath: string
  resultPath: string | null
  disabled: boolean
  onExport: () => void
  onPreview: () => void
  onExportBoth: () => void
  onChooseOutput: () => void
  onReveal: (filePath: string) => void
}

export function ExportMenu({
  outputPath,
  resultPath,
  disabled,
  onExport,
  onPreview,
  onExportBoth,
  onChooseOutput,
  onReveal
}: IExportMenuProps) {
  return (
    <div className={styles.split}>
      <Button className={styles.main} variant="primary" size="sm" isDisabled={disabled} onClick={onExport}>
        <Download size={15} strokeWidth={2.25} aria-hidden="true" />
        Экспорт
      </Button>
      <DropdownMenu>
        <DropdownMenu.Trigger
          disabled={disabled}
          render={
            <Button
              className={styles.caret}
              variant="primary"
              size="sm"
              isIconOnly
              isDisabled={disabled}
              aria-label="Другие варианты экспорта"
            />
          }
        >
          <ChevronDown size={15} strokeWidth={2.25} />
        </DropdownMenu.Trigger>
        <DropdownMenu.Content align="end" sideOffset={6} className={styles.menu}>
          <DropdownMenu.Section
            title={
              <span className={styles.target}>
                Сохранится как
                <span className={styles.targetName} title={outputPath}>
                  {fileLabel(outputPath)}
                </span>
              </span>
            }
          >
            <DropdownMenu.Item onClick={onPreview}>Проба — первая минута</DropdownMenu.Item>
            <DropdownMenu.Item onClick={onExportBoth}>Сразу 16:9 и 9:16</DropdownMenu.Item>
            <DropdownMenu.Item onClick={onChooseOutput}>Изменить место сохранения…</DropdownMenu.Item>
            {resultPath ? (
              <DropdownMenu.Item onClick={() => onReveal(resultPath)}>
                Показать последний результат в Finder
              </DropdownMenu.Item>
            ) : null}
          </DropdownMenu.Section>
        </DropdownMenu.Content>
      </DropdownMenu>
    </div>
  )
}
