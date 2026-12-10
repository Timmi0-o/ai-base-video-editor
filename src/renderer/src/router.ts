import { queryClient } from '@/lib/query-client'
import { routeTree } from '@/routeTree.gen'
import { createRouter } from '@tanstack/react-router'


export const router = createRouter({
  routeTree,
  context: { queryClient },
  defaultPreload: 'intent'
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}