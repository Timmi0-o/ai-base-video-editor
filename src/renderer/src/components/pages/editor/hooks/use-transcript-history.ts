import { useCallback, useEffect, useRef, useState } from 'react'
import type { ITranscriptWord } from '../../../../../../shared/i-cut'

function isTextEntry(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement
}

export function useTranscriptHistory() {
  const [transcriptWords, setTranscriptWords] = useState<ITranscriptWord[] | null>(null)
  const [canUndo, setCanUndo] = useState(false)
  const undoStack = useRef<ITranscriptWord[][]>([])
  const transcriptRef = useRef<ITranscriptWord[] | null>(null)
  transcriptRef.current = transcriptWords

  const resetHistory = useCallback((words: ITranscriptWord[] | null) => {
    undoStack.current = []
    setCanUndo(false)
    setTranscriptWords(words)
  }, [])

  const rememberWords = useCallback((next: ITranscriptWord[] | null) => {
    const previous = transcriptRef.current
    if (previous) {
      undoStack.current.push(previous.map((word) => ({ ...word })))
      if (undoStack.current.length > 40) undoStack.current.shift()
      setCanUndo(true)
    }
    setTranscriptWords(next)
  }, [])

  const undoWords = useCallback(() => {
    const previous = undoStack.current.pop()
    setCanUndo(undoStack.current.length > 0)
    if (previous) setTranscriptWords(previous)
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'z' || event.shiftKey) return
      if (isTextEntry(event.target)) return
      event.preventDefault()
      undoWords()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [undoWords])

  return { transcriptWords, transcriptRef, canUndo, rememberWords, undoWords, resetHistory }
}
