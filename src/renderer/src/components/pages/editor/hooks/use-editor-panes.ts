import { useEffect, useRef, useState, type PointerEvent } from 'react'

const PANE_KEY = 'cutter:panes:v1'
const PANE_MIN_LEFT = 220
const PANE_MIN_RIGHT = 288
const PANE_MAX_RATIO = 0.35
const PANE_DEFAULT = { left: 300, right: 352 }

function readPanes(): { left: number; right: number } {
  const raw = localStorage.getItem(PANE_KEY)
  if (!raw) return PANE_DEFAULT
  const [leftText, rightText] = raw.split(',')
  const left = Number(leftText)
  const right = Number(rightText)
  return {
    left: Number.isFinite(left) ? left : PANE_DEFAULT.left,
    right: Number.isFinite(right) ? right : PANE_DEFAULT.right
  }
}

function clampPane(px: number, total: number, side: 'left' | 'right'): number {
  const max = Math.floor(total * PANE_MAX_RATIO)
  const paneMin = side === 'right' ? PANE_MIN_RIGHT : PANE_MIN_LEFT
  const min = Math.min(paneMin, max)
  return Math.min(max, Math.max(min, Math.round(px)))
}

export function useEditorPanes() {
  const [panes, setPanes] = useState(readPanes)
  const [dragSide, setDragSide] = useState<'left' | 'right' | null>(null)
  const editorRef = useRef<HTMLElement>(null)
  const dragRef = useRef<{ side: 'left' | 'right'; startX: number; startWidth: number } | null>(null)

  useEffect(() => {
    const fit = () => {
      const total = editorRef.current?.clientWidth ?? window.innerWidth
      setPanes((current) => {
        const left = clampPane(current.left, total, 'left')
        const right = clampPane(current.right, total, 'right')
        if (left === current.left && right === current.right) return current
        return { left, right }
      })
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [])

  useEffect(() => {
    localStorage.setItem(PANE_KEY, `${panes.left},${panes.right}`)
  }, [panes])

  const startPaneDrag = (side: 'left' | 'right', event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    dragRef.current = {
      side,
      startX: event.clientX,
      startWidth: side === 'left' ? panes.left : panes.right
    }
    setDragSide(side)
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const movePaneDrag = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag) return
    const total = editorRef.current?.clientWidth ?? window.innerWidth
    const delta = event.clientX - drag.startX
    const next = drag.side === 'left' ? drag.startWidth + delta : drag.startWidth - delta
    const width = clampPane(next, total, drag.side)
    setPanes((current) => (drag.side === 'left' ? { ...current, left: width } : { ...current, right: width }))
  }

  const endPaneDrag = () => {
    dragRef.current = null
    setDragSide(null)
  }

  return { editorRef, widths: panes, dragSide, startPaneDrag, movePaneDrag, endPaneDrag }
}
