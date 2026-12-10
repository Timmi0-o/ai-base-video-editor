import { Switch } from '@timmi0-o/frontend-core/ui-kit'

interface ISettingSwitchProps {
  label: string
  description?: string
  isChecked: boolean
  isDisabled?: boolean
  onCheckedChange: (isChecked: boolean) => void
}

export function SettingSwitch({
  label,
  description,
  isChecked,
  isDisabled = false,
  onCheckedChange
}: ISettingSwitchProps) {
  return (
    <Switch.Field labelPosition="start" isDisabled={isDisabled}>
      <Switch.Root isChecked={isChecked} onCheckedChange={onCheckedChange} />
      <Switch.Label>
        {label}
        {description ? <Switch.Description>{description}</Switch.Description> : null}
      </Switch.Label>
    </Switch.Field>
  )
}
