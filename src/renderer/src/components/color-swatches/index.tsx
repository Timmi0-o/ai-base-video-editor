import styles from './color-swatches.module.css'

interface IColorSwatchesProps {
  label: string
  value: string
  presets: string[]
  onChange: (color: string) => void
}

export function ColorSwatches({ label, value, presets, onChange }: IColorSwatchesProps) {
  const normalized = value.toUpperCase()
  return (
    <div className={styles.row}>
      <span className={styles.label}>{label}</span>
      <div className={styles.swatches}>
        {presets.map((color) => {
          const selected = color.toUpperCase() === normalized
          return (
            <button
              key={color}
              type="button"
              className={styles.swatch}
              data-selected={selected}
              style={{ background: color }}
              aria-label={`Цвет ${color}`}
              aria-pressed={selected}
              onClick={() => onChange(color)}
            />
          )
        })}
        <label className={styles.picker} title="Свой цвет">
          <input
            className={styles.native}
            type="color"
            value={value}
            aria-label={`${label}: свой цвет`}
            onChange={(event) => onChange(event.target.value.toUpperCase())}
          />
          <span className={styles.custom} style={{ background: value }}>
            +
          </span>
        </label>
      </div>
    </div>
  )
}
