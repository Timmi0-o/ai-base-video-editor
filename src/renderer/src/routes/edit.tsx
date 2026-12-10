import { createFileRoute, redirect } from '@tanstack/react-router'
import { EditorScreen } from '@/components/editor-screen'
import { editSearchSchema } from '@/lib/edit-search'

export const Route = createFileRoute('/edit')({
  validateSearch: (search) => editSearchSchema.catch({ input: '', output: '' }).parse(search),
  beforeLoad: ({ search }) => {
    if (!search.input || !search.output) {
      throw redirect({ to: '/' })
    }
  },
  component: EditRoute
})

function EditRoute() {
  const { input, output } = Route.useSearch()

  return <EditorScreen inputPath={input} outputPath={output} />
}