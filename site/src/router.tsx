import { createRootRoute, createRoute, createRouter, Link, Outlet } from '@tanstack/react-router'
import { Home } from './routes/Home'

const rootRoute = createRootRoute({
  component: () => <Outlet />,
  notFoundComponent: () => (
    <main className="band" style={{ minHeight: '70vh', display: 'grid', placeItems: 'center', textAlign: 'center' }}>
      <div>
        <h2>Página não encontrada</h2>
        <p className="lead" style={{ margin: '14px auto 24px' }}>Esse endereço não existe no site do PocketVault.</p>
        <Link className="btn pri" to="/">Voltar para o início</Link>
      </div>
    </main>
  ),
})

const indexRoute = createRoute({ getParentRoute: () => rootRoute, path: '/', component: Home })

const routeTree = rootRoute.addChildren([indexRoute])

export const router = createRouter({
  routeTree,
  // No GitHub Pages o site vive em /<repo>/; o Vite passa esse prefixo em BASE_URL.
  basepath: import.meta.env.BASE_URL,
  scrollRestoration: true,
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
