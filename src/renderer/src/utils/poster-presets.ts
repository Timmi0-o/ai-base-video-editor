export interface IPosterPreset {
  id: string
  label: string
  hint: string
  text: boolean
}

const cleanPreset: IPosterPreset = { id: 'clean', label: 'Чистый', hint: 'Без текста', text: false }

export const POSTER_PRESETS: IPosterPreset[] = [
  { id: 'headline', label: 'Заголовок', hint: 'С текстом', text: true },
  { id: 'quote', label: 'Цитата', hint: 'С текстом', text: true },
  { id: 'thesis', label: 'Тезис', hint: 'С текстом', text: true },
  cleanPreset,
  { id: 'cinema', label: 'Кино', hint: 'Без текста', text: false },
  { id: 'punch', label: 'Контраст', hint: 'Без текста', text: false }
]

export function posterPreset(id: string): IPosterPreset {
  return POSTER_PRESETS.find((item) => item.id === id) ?? cleanPreset
}
