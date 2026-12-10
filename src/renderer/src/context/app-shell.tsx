import { useNavigate, useRouterState } from '@tanstack/react-router'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode
} from 'react'
import type { IQueueItem } from '@/components/queue-panel'
import { readSavedProject } from '@/utils/project-store'
import { withSuffix } from '@/utils/output-path'
import { loadRecentVideos, saveRecentVideos, withRecentVideo, type IRecentVideo } from '@/utils/recent-videos'

interface IAppShellContext {
  recent: IRecentVideo[]
  queue: IQueueItem[]
  setQueue: React.Dispatch<React.SetStateAction<IQueueItem[]>>
  dropping: boolean
  updateRecent: (update: (items: IRecentVideo[]) => IRecentVideo[]) => void
  chooseVideo: () => Promise<void>
  addVideosToQueue: () => Promise<void>
  openEditor: (inputPath: string, outputPath?: string) => Promise<void>
  openRecent: (path: string) => Promise<void>
}

const AppShellContext = createContext<IAppShellContext | null>(null)

export function useAppShell(): IAppShellContext {
  const value = useContext(AppShellContext)
  if (!value) throw new Error('useAppShell outside AppShellProvider')
  return value
}

export function AppShellProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate()
  const [recent, setRecent] = useState<IRecentVideo[]>(() => loadRecentVideos())
  const [queue, setQueue] = useState<IQueueItem[]>([])
  const [dropping, setDropping] = useState(false)
  const isEditorOpen = useRouterState({ select: (state) => state.location.pathname === '/edit' })

  const updateRecent = useCallback((update: (items: IRecentVideo[]) => IRecentVideo[]) => {
    setRecent((current) => {
      const next = update(current)
      saveRecentVideos(next)
      return next
    })
  }, [])

  const openEditor = useCallback(
    async (nextPath: string, nextOutput?: string) => {
      const saved = window.cut?.loadProject ? await window.cut.loadProject(nextPath) : null
      const restored = readSavedProject(saved)
      const output = nextOutput ?? restored?.outputPath ?? withSuffix(nextPath, '-нарезка', '.mp4')
      updateRecent((items) => withRecentVideo(items, nextPath))
      await navigate({ to: '/edit', search: { input: nextPath, output } })
    },
    [navigate, updateRecent]
  )

  const takeDroppedVideos = useCallback(
    (paths: string[]) => {
      if (paths.length === 0) return
      if (paths.length === 1) {
        void openEditor(paths[0])
        return
      }
      const added: IQueueItem[] = paths.map((filePath) => ({
        id: `${filePath}-${Date.now()}-${Math.random().toString(16).slice(2)}`,
        inputPath: filePath,
        outputPath: withSuffix(filePath, '-нарезка', '.mp4'),
        status: 'pending'
      }))
      setQueue((current) => [...current, ...added])
      if (!isEditorOpen) void openEditor(added[0].inputPath, added[0].outputPath)
    },
    [isEditorOpen, openEditor]
  )

  useEffect(() => {
    let depth = 0
    const hasFiles = (event: DragEvent) => {
      const types = event.dataTransfer?.types
      return types ? Array.from(types).includes('Files') : false
    }
    const onDragEnter = (event: DragEvent) => {
      if (!hasFiles(event)) return
      event.preventDefault()
      depth += 1
      setDropping(true)
    }
    const onDragOver = (event: DragEvent) => {
      if (!hasFiles(event)) return
      event.preventDefault()
    }
    const onDragLeave = () => {
      depth = Math.max(0, depth - 1)
      if (depth === 0) setDropping(false)
    }
    const onDrop = (event: DragEvent) => {
      if (!hasFiles(event)) return
      event.preventDefault()
      depth = 0
      setDropping(false)
      const files = event.dataTransfer?.files
      if (!files || !window.cut?.pathForFile) return
      const paths: string[] = []
      for (const file of files) {
        try {
          const filePath = window.cut.pathForFile(file)
          if (/\.(mp4|mov|mkv|webm|m4v)$/i.test(filePath)) paths.push(filePath)
        } catch {
          // ignore files the system will not resolve
        }
      }
      takeDroppedVideos(paths)
    }
    window.addEventListener('dragenter', onDragEnter)
    window.addEventListener('dragover', onDragOver)
    window.addEventListener('dragleave', onDragLeave)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('dragenter', onDragEnter)
      window.removeEventListener('dragover', onDragOver)
      window.removeEventListener('dragleave', onDragLeave)
      window.removeEventListener('drop', onDrop)
    }
  }, [takeDroppedVideos])

  const chooseVideo = useCallback(async () => {
    if (!window.cut) return
    const nextPath = await window.cut.selectVideo()
    if (!nextPath) return
    await openEditor(nextPath)
  }, [openEditor])

  const addVideosToQueue = useCallback(async () => {
    if (!window.cut?.selectVideos) return
    const paths = await window.cut.selectVideos()
    if (paths.length === 0) return
    const added: IQueueItem[] = paths.map((filePath) => ({
      id: `${filePath}-${Date.now()}-${Math.random().toString(16).slice(2)}`,
      inputPath: filePath,
      outputPath: withSuffix(filePath, '-нарезка', '.mp4'),
      status: 'pending'
    }))
    setQueue((current) => [...current, ...added])
    if (!isEditorOpen) await openEditor(added[0].inputPath, added[0].outputPath)
  }, [isEditorOpen, openEditor])

  const openRecent = useCallback(
    async (path: string) => {
      await openEditor(path)
    },
    [openEditor]
  )

  const value = useMemo(
    () => ({
      recent,
      queue,
      setQueue,
      dropping,
      updateRecent,
      chooseVideo,
      addVideosToQueue,
      openEditor,
      openRecent
    }),
    [recent, queue, dropping, updateRecent, chooseVideo, addVideosToQueue, openEditor, openRecent]
  )

  return <AppShellContext.Provider value={value}>{children}</AppShellContext.Provider>
}