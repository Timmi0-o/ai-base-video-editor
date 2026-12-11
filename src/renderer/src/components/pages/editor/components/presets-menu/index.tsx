import { Button, DropdownMenu, Input, Modal } from '@timmi0-o/frontend-core/ui-kit'
import { ChevronDown, SlidersHorizontal, Trash2 } from 'lucide-react'
import { useState } from 'react'
import type { ICutPreset } from '@/utils/presets'
import styles from './presets-menu.module.css'

interface IPresetsMenuProps {
  builtinPresets: ICutPreset[]
  customPresets: ICutPreset[]
  disabled: boolean
  onApply: (preset: ICutPreset) => void
  onSave: (name: string) => void
  onDelete: (id: string) => void
}

export function PresetsMenu({ builtinPresets, customPresets, disabled, onApply, onSave, onDelete }: IPresetsMenuProps) {
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [name, setName] = useState('')

  const submit = () => {
    const trimmed = name.trim()
    if (!trimmed) return
    onSave(trimmed)
    setName('')
    setIsModalOpen(false)
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenu.Trigger disabled={disabled} render={<Button variant="ghost" size="sm" isDisabled={disabled} />}>
          <SlidersHorizontal size={15} strokeWidth={2} aria-hidden="true" />
          Пресеты
          <ChevronDown size={14} strokeWidth={2} aria-hidden="true" />
        </DropdownMenu.Trigger>
        <DropdownMenu.Content align="end" sideOffset={6} className={styles.menu}>
          <DropdownMenu.Section title="Готовые">
            {builtinPresets.map((preset) => (
              <DropdownMenu.Item key={preset.id} onClick={() => onApply(preset)}>
                {preset.name}
              </DropdownMenu.Item>
            ))}
          </DropdownMenu.Section>
          {customPresets.length > 0 ? (
            <DropdownMenu.Section title="Мои">
              {customPresets.map((preset) => (
                <DropdownMenu.Item key={preset.id} onClick={() => onApply(preset)}>
                  {preset.name}
                </DropdownMenu.Item>
              ))}
            </DropdownMenu.Section>
          ) : null}
          <DropdownMenu.Separator />
          <DropdownMenu.Item onClick={() => setIsModalOpen(true)}>Сохранить текущие настройки…</DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>

      <Modal open={isModalOpen} onOpenChange={setIsModalOpen} title="Пресеты">
        <Modal.Header>
          <Modal.Title>Сохранить пресет</Modal.Title>
          <Modal.Description>Запомнит все настройки, кроме файла музыки и титра.</Modal.Description>
          <Modal.CloseButton />
        </Modal.Header>
        <Modal.Body>
          <div className={styles.body}>
            <Input
              size="md"
              autoFocus
              maxLength={40}
              placeholder="Например, «Подкаст 16:9»"
              value={name}
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') submit()
              }}
            />
            {customPresets.length > 0 ? (
              <div className={styles.saved}>
                <span className={styles.savedTitle}>Мои пресеты</span>
                <ul className={styles.list}>
                  {customPresets.map((preset) => (
                    <li key={preset.id} className={styles.item}>
                      <span className={styles.itemName}>{preset.name}</span>
                      <Button
                        variant="ghost"
                        size="xs"
                        isIconOnly
                        aria-label={`Удалить пресет ${preset.name}`}
                        onClick={() => onDelete(preset.id)}
                      >
                        <Trash2 size={14} strokeWidth={2} />
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </Modal.Body>
        <Modal.Footer>
          <Button variant="secondary" onClick={() => setIsModalOpen(false)}>
            Отмена
          </Button>
          <Button variant="primary" isDisabled={!name.trim()} onClick={submit}>
            Сохранить
          </Button>
        </Modal.Footer>
      </Modal>
    </>
  )
}
