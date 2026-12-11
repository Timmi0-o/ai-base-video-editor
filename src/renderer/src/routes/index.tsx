import { createFileRoute } from '@tanstack/react-router'
import { HomeScreen } from '@/components/pages/home'
import { useAppShell } from '@/components/providers/app-shell'

export const Route = createFileRoute('/')({
  component: HomeRoute
})

function HomeRoute() {
  const { dropping, recent, updateRecent, chooseVideo, addVideosToQueue, openRecent } = useAppShell()

  return (
    <HomeScreen
      dropping={dropping}
      recent={recent}
      onChooseVideo={() => void chooseVideo()}
      onChooseQueue={() => void addVideosToQueue()}
      onOpenRecent={(path) => void openRecent(path)}
      onRemoveRecent={(path) => updateRecent((items) => items.filter((item) => item.path !== path))}
      onClearRecent={() => updateRecent(() => [])}
    />
  )
}