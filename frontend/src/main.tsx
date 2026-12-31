import { lazy, Suspense, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  BrowserRouter,
  Link,
  NavLink,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router-dom'
import { QueryClientProvider, useQuery } from '@tanstack/react-query'
import { io } from 'socket.io-client'
import { MotionConfig, motion } from 'motion/react'
import {
  Bell,
  Menu,
  Search,
  Moon,
  Sun,
  LayoutDashboard,
  MapPinned,
  Layers,
  ClipboardList,
  ClipboardCheck,
  Sparkles,
  CloudSun,
  QrCode,
  ChartColumn,
  FileText,
  Target,
  UsersRound,
  History,
  Settings2,
  RefreshCw,
  LogOut,
  PanelLeftClose,
  ChevronRight,
  Plus,
} from 'lucide-react'
import '@fontsource-variable/inter'
import {
  api,
  apiRoot,
  ApiError,
  attempt,
  Button,
  client,
  context,
  forget,
  invalidate,
  loadData,
  toast,
  useData,
} from './core'
import { Landing, Auth, Logo } from './Public'
import { MapPage } from './Map'
import { Report, Scanner, Queue, sync } from './Report'
import { AssetDetail, Assets, AssetForm, Inspections } from './Assets'
import { Issues, Detail } from './Issues'
import { Chat, Weather, Notifications, Users, Settings, Profile, Audit } from './Tools'
const Dashboard = lazy(() => import('./Dashboard').then((m) => ({ default: m.Dashboard })))
const Reports = lazy(() => import('./Reports').then((m) => ({ default: m.Reports })))
const Evaluation = lazy(() => import('./Reports').then((m) => ({ default: m.Evaluation })))
import './style.css'
function Toast() {
  const [message, set] = useState('')
  useEffect(() => {
    let timer: number
    const show = (e: Event) => {
      set((e as CustomEvent).detail)
      clearTimeout(timer)
      timer = window.setTimeout(() => set(''), 4000)
    }
    window.addEventListener('notice', show)
    return () => window.removeEventListener('notice', show)
  }, [])
  return message ? (
    <div role="status" className="toast">
      {message}
    </div>
  ) : null
}
function Shell() {
  const d = useData(),
    { pathname, search } = useLocation(),
    nav = useNavigate(),
    u = d.user,
    admin = u.role === 'ADMIN',
    staff = u.role === 'MAINTENANCE'
  const [small, collapse] = useState(false),
    [open, menu] = useState(false),
    [dark, theme] = useState(localStorage.theme === 'dark'),
    [query, set] = useState(''),
    [online, connect] = useState(navigator.onLine)
  const items: [string, string, typeof Bell][] = [
    ['dashboard', 'Overview', LayoutDashboard],
    ['map', 'Campus map', MapPinned],
    ['assets', 'Assets', Layers],
    ['issues', staff ? 'Work orders' : 'Complaints', ClipboardList],
  ]
  if (!staff) items.push(['report', 'Report issue', Plus])
  if (admin || staff) items.push(['inspections', 'Inspections', ClipboardCheck])
  items.push(
    ['scan', 'QR scanner', QrCode],
    ['weather', 'Weather', CloudSun],
    ['aqua', 'Ask Aqua', Sparkles],
    ['sync', 'Offline queue', RefreshCw],
  )
  if (admin || staff) items.push(['analytics', 'Analytics', ChartColumn])
  if (admin)
    items.push(
      ['reports', 'Reports', FileText],
      ['evaluation', 'Project impact', Target],
      ['users', 'Users', UsersRound],
      ['audit', 'Audit log', History],
      ['settings', 'Settings', Settings2],
    )
  const page = pathname.split('/')[1]
  useEffect(() => {
    menu(false)
    set('')
    window.scrollTo(0, 0)
  }, [pathname, search])
  useEffect(() => {
    const socket = io(apiRoot || undefined, { withCredentials: true })
    socket.on('changed', () => {
      void invalidate()
      toast('New activity · check notifications')
    })
    socket.on('disconnect', (reason) => {
      if (reason === 'io server disconnect') void invalidate().then(() => socket.connect())
    })
    const online = () => {
        connect(true)
        void invalidate().then(() => sync(u._id))
      },
      offline = () => connect(false)
    window.addEventListener('online', online)
    window.addEventListener('offline', offline)
    void sync(u._id)
    return () => {
      socket.close()
      window.removeEventListener('online', online)
      window.removeEventListener('offline', offline)
    }
  }, [u._id])
  const unread = d.notifications.filter((n) => !n.read).length
  return (
    <div className={'shell ' + (small ? 'mini ' : '') + (dark ? 'dark ' : '') + (open ? 'opened' : '')}>
      <aside>
        <div className="between">
          <Logo />
          <button
            aria-label="Collapse"
            onClick={() => {
              collapse(!small)
              menu(false)
            }}
          >
            <PanelLeftClose />
          </button>
        </div>
        <small>WORKSPACE</small>
        {items.map(([to, label, Icon], i) => (
          <div key={to}>
            {i === items.findIndex((x) => x[0] === 'analytics') && <small>INSIGHTS</small>}
            <NavLink to={'/' + to} title={label}>
              <Icon />
              <span>{label}</span>
            </NavLink>
          </div>
        ))}
        <div className="push" />
        <NavLink to="/profile">
          <span className="avatar">{u.name[0]}</span>
          <span>
            {u.name}
            <small>{u.role}</small>
          </span>
        </NavLink>
        <button
          className="logout"
          onClick={() =>
            attempt(async () => {
              await api('auth/logout', {})
              await forget()
              nav('/login')
            })
          }
        >
          <LogOut />
          <span>Log out</span>
        </button>
      </aside>
      {open && <button className="backdrop" aria-label="Close menu" onClick={() => menu(false)} />}
      <div className="workspace">
        <div className="top">
          <button className="mobile" aria-label="Open menu" onClick={() => menu(true)}>
            <Menu />
          </button>
          <span className="crumb">
            BMSIT&M <ChevronRight /> {items.find((x) => x[0] === page)?.[1] || page}
          </span>
          <div className="global">
            <Search />
            <input placeholder="Search records" value={query} onChange={(e) => set(e.target.value)} />
            {query && (
              <div className="results">
                {[
                  ...d.assets.map((a) => [a.code + ' · ' + a.name, '/assets/' + a.code]),
                  ...d.issues.map((i) => [i.code + ' · ' + i.category, '/issues/' + i.code]),
                ]
                  .filter(([text]) => text.toLowerCase().includes(query.toLowerCase()))
                  .slice(0, 8)
                  .map(([text, path]) => (
                    <Link key={path} to={path} onClick={() => set('')}>
                      {text}
                    </Link>
                  ))}
                <button onClick={() => set('')}>Close search</button>
              </div>
            )}
          </div>
          {d.demo && (
            <span title="Fictional records" className="badge amber">
              DEMO
            </span>
          )}
          <Link to="/sync" className={online ? 'online' : 'late'}>
            {online ? 'Online' : 'Offline'}
          </Link>
          <button
            aria-label="Toggle theme"
            onClick={() => {
              theme(!dark)
              localStorage.theme = dark ? 'light' : 'dark'
            }}
          >
            {dark ? <Sun /> : <Moon />}
          </button>
          <Link className="bell" to="/notifications" aria-label="Notifications">
            <Bell />
            {unread > 0 && <b>{unread}</b>}
          </Link>
          <details className="profileMenu">
            <summary className="avatar">{u.name[0]}</summary>
            <div className="results">
              <Link to="/profile">My profile</Link>
              <Link to="/sync">Drafts & sync</Link>
            </div>
          </details>
        </div>
        <Suspense fallback={<div className="skeleton" />}>
          <motion.main
            key={pathname + search}
            initial={{ opacity: 0.65 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.16 }}
          >
            <Routes>
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/assets" element={<Assets />} />
              <Route path="/assets/:id" element={<AssetDetail />} />
              <Route path="/map" element={<MapPage />} />
              <Route path="/issues" element={<Issues />} />
              <Route path="/issues/:id" element={<Detail />} />
              <Route path="/scan" element={<Scanner />} />
              <Route path="/weather" element={<Weather />} />
              <Route path="/aqua" element={<Chat />} />
              <Route path="/notifications" element={<Notifications />} />
              <Route path="/profile" element={<Profile />} />
              <Route path="/sync" element={<Queue />} />
              {!staff && <Route path="/report" element={<Report />} />}
              {(admin || staff) && (
                <>
                  <Route path="/inspections" element={<Inspections />} />
                  <Route path="/analytics" element={<Dashboard analytics />} />
                </>
              )}
              {admin && (
                <>
                  <Route path="/assets/new" element={<AssetForm />} />
                  <Route path="/assets/:id/edit" element={<AssetForm />} />
                  <Route path="/reports" element={<Reports />} />
                  <Route path="/evaluation" element={<Evaluation />} />
                  <Route path="/users" element={<Users />} />
                  <Route path="/audit" element={<Audit />} />
                  <Route path="/settings" element={<Settings />} />
                </>
              )}
              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Routes>
          </motion.main>
        </Suspense>
      </div>
    </div>
  )
}
function Protected() {
  const { data, error, refetch } = useQuery({
    queryKey: ['data'],
    queryFn: loadData,
    refetchInterval: 60000,
  })
  const loc = useLocation()
  if (error instanceof ApiError && error.status === 401)
    return <Navigate to={'/login?next=' + encodeURIComponent(loc.pathname + loc.search)} replace />
  if (!data)
    return error ? (
      <div className="auth">
        <h2>Service unavailable</h2>
        <Button onClick={() => refetch()}>Retry</Button>
      </div>
    ) : (
      <div className="skeleton" />
    )
  return (
    <context.Provider value={data}>
      <Shell />
    </context.Provider>
  )
}
createRoot(document.getElementById('root')!).render(
  <MotionConfig reducedMotion="user">
    <QueryClientProvider client={client}>
      <BrowserRouter>
        <Toast />
        <Routes>
          <Route path="/" element={<Landing />} />
          {['login', 'register', 'forgot', 'reset'].map((p) => (
            <Route path={'/' + p} key={p} element={<Auth key={p} />} />
          ))}
          <Route path="*" element={<Protected />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  </MotionConfig>,
)
