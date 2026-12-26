import { StrictMode, Suspense, lazy, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, createMemoryRouter, Outlet, RouterProvider, useLocation } from 'react-router-dom'
import './index.css'
import { Home } from './pages/Home'
import { League } from './pages/League'
import { Team } from './pages/Team'
import { Games } from './pages/Games'

const pick = <T extends Record<string, unknown>>(m: Promise<T>, k: keyof T) => m.then((x) => ({ default: x[k] as React.ComponentType }))
const Matchup = lazy(() => pick(import('./pages/Matchup'), 'Matchup'))
const Picks = lazy(() => pick(import('./pages/Picks'), 'Picks'))
const Record = lazy(() => pick(import('./pages/Record'), 'Record'))
const Stats = lazy(() => pick(import('./pages/Stats'), 'Stats'))
const text = () => import('./pages/Text')
const How = lazy(() => pick(text(), 'How'))
const Privacy = lazy(() => pick(text(), 'Privacy'))
const Terms = lazy(() => pick(text(), 'Terms'))
const Lost = lazy(() => pick(text(), 'Lost'))

function Root() {
  const { pathname } = useLocation()
  useEffect(() => { scrollTo(0, 0) }, [pathname])
  return <Suspense fallback={<p className="wait">Loading</p>}><Outlet /></Suspense>
}
const routes = [{ element: <Root />, children: [
  { path: '/', element: <Home /> }, { path: '/games', element: <Games /> }, { path: '/matchup', element: <Matchup /> },
  { path: '/picks', element: <Picks /> }, { path: '/record', element: <Record /> }, { path: '/how', element: <How /> },
  { path: '/privacy', element: <Privacy /> }, { path: '/terms', element: <Terms /> }, { path: '/stats', element: <Stats /> },
  { path: '/:league', element: <League /> }, { path: '/:league/:team', element: <Team /> }, { path: '*', element: <Lost /> },
] }]
const router = import.meta.env.VITE_ROUTER === 'memory' ? createMemoryRouter(routes) : createBrowserRouter(routes)
createRoot(document.getElementById('root')!).render(<StrictMode><RouterProvider router={router} /></StrictMode>)
