import { AppShellProvider } from '@/components/providers/app-shell'
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query'
import { Outlet, createRootRouteWithContext } from '@tanstack/react-router'

interface IRouterContext {
	queryClient: QueryClient
}

export const Route = createRootRouteWithContext<IRouterContext>()({
	component: RootLayout,
})

function RootLayout() {
	const { queryClient } = Route.useRouteContext()

	return (
		<QueryClientProvider client={queryClient}>
			<AppShellProvider>
				<Outlet />
			</AppShellProvider>
			{/* {import.meta.env.DEV ? <TanStackRouterDevtools position="bottom-right" /> : null} */}
		</QueryClientProvider>
	)
}
