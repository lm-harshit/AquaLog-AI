import { useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import {
  ArrowRight,
  MapPinned,
  MapPin,
  Camera,
  ClipboardCheck,
  CheckCircle2,
  Layers3,
  Waves,
  Activity,
  ScanLine,
  MoveUpRight,
  Menu,
} from 'lucide-react'
import { api, Badge, Button, client, Panel, toast } from './core'
import { Campus } from './Map'
import { defaults, type Asset } from '../../shared/domain'
export function Logo() {
  return (
    <Link to="/" className="logo">
      <img src="/logo.svg" alt="" />
      AquaLog<span>AI</span>
    </Link>
  )
}
type PublicData = {
  assets: Asset[]
  config: typeof defaults
  demo: boolean
  total: number
  resolved: number
}
export function Landing() {
  const { data: d, isError } = useQuery({
    queryKey: ['public'],
    queryFn: () => api<PublicData>('public'),
  })
  const [choice, select] = useState<Asset>(),
    [open, set] = useState(false)
  const a = choice ?? d?.assets.find((a) => a.kind === 'Pond') ?? d?.assets[0]
  return (
    <div className="landing">
      <header>
        <div className="wrap between">
          <Logo />
          <nav className={open ? 'open' : ''}>
            <a href="#campus">Campus map</a>
            <a href="#works">How it works</a>
            <a href="#impact">Impact</a>
            <a href="#project">About</a>
          </nav>
          <div className="row">
            <Link className="login" to="/login">
              Log in
            </Link>
            <Button asChild>
              <Link to="/register">
                Get started <ArrowRight />
              </Link>
            </Button>
            <button aria-label="Menu" className="mobile" onClick={() => set(!open)}>
              <Menu />
            </button>
          </div>
        </div>
      </header>
      <div className="wrap hero" id="campus">
        <div className="intro">
          <span className="eyebrow">
            <MapPin /> BMSIT&M <i /> BENGALURU
          </span>
          <h1>
            Campus water,
            <br />
            <em>in clear view.</em>
          </h1>
          <p>
            Map water bodies, report drainage issues and track repairs across campus. One shared view for
            students and maintenance teams.
          </p>
          <div className="row">
            <Button asChild>
              <Link to="/report">
                <Camera />
                Report an issue
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link to="/map">
                <MapPinned />
                Explore campus
              </Link>
            </Button>
          </div>
          {d?.demo && (
            <Link className="demoAction" to="/login?demo=1">
              Explore the demo <ArrowRight />
            </Link>
          )}
        </div>
        <div className="showcase">
          <Campus hero assets={d?.assets} config={d?.config} select={select} />
          <div className="maplabel">
            <span className="pulse" /> Campus overview {d?.demo && <small>DEMO</small>}
          </div>
          {a && (
            <Link className="mapcard" to={'/assets/' + a.code}>
              <div className="iconbox">
                <Waves />
              </div>
              <div>
                <b>{a.name}</b>
                <small>
                  {a.code} · {a.kind}
                </small>
              </div>
              <Badge value={a.health} />
              <MoveUpRight />
            </Link>
          )}
        </div>
      </div>
      <div className="strip">
        <div className="wrap stats">
          {[
            [Layers3, 'Registered assets', d?.assets.length],
            [Activity, 'Healthy assets', d?.assets.filter((a) => a.health === 'Good').length],
            [MapPinned, 'Campus zones', d && new Set(d.assets.map((a) => a.zone)).size],
            [CheckCircle2, 'Resolved reports', d?.resolved],
          ].map(([Icon, label, n], i) => {
            const Glyph = Icon as typeof Activity
            return (
              <div key={i}>
                <Glyph />
                <div>
                  <strong>{String(n ?? '—')}</strong>
                  <p>{String(label)}</p>
                </div>
              </div>
            )
          })}
        </div>
      </div>
      {isError ? (
        <p className="center">Campus service unavailable. Check the API connection.</p>
      ) : (
        d?.demo && (
          <div className="center demoLine">Demo data · Locations and statistics are fictional.</div>
        )
      )}
      <section className="wrap section" id="works">
        <div className="kicker">HOW IT WORKS</div>
        <h2>From report to resolution</h2>
        <div className="three">
          {[
            [
              Camera,
              'Report a problem',
              'Add a photo, scan an asset label or drop a pin. Save a draft even when offline.',
            ],
            [
              ScanLine,
              'Review the evidence',
              'With consent, AI suggests a category and visible issues. A person confirms every decision.',
            ],
            [
              ClipboardCheck,
              'Verify the repair',
              'Staff record the work and attach proof. Administrators review it and reporters can follow up.',
            ],
          ].map(([Icon, title, copy], i) => {
            const Glyph = Icon as typeof Camera
            return (
              <Panel key={i}>
                <Glyph />
                <h3>{String(title)}</h3>
                <p>{String(copy)}</p>
              </Panel>
            )
          })}
        </div>
      </section>
      <section className="forest" id="impact">
        <div className="wrap">
          <div className="kicker">ENVIRONMENTAL IMPACT</div>
          <h2>What we aim to improve</h2>
          <p>
            Our project targets 90% asset coverage, 95% geotagging accuracy and a 20–30% reduction in
            median response time. Evaluation uses verified field records.
          </p>
          <div className="row">
            SDG 6 · Clean Water and Sanitation　 SDG 11 · Sustainable Cities and Communities　 SDG 13 ·
            Climate Action
          </div>
        </div>
      </section>
      <section className="wrap section two" id="project">
        <div>
          <h2>About AquaLog</h2>
          <h3>BMS Institute of Technology and Management</h3>
          <p>Computer Science and Engineering · Environmental Science BCSP508 · 2026–27</p>
          <p>Archit Kumar, Lakshaya Garg, Harshit Raj and Arijit Chakraborty</p>
          <p>Guided by Dr. Bhavya G</p>
        </div>
        <div>
          <h2>Common questions</h2>
          {[
            [
              'Who can report an issue?',
              'Register as a student. You can report problems at an existing asset or a new location.',
            ],
            [
              'Is AI required?',
              'No. You can classify every report manually. Photographs alone cannot establish water quality.',
            ],
            [
              'Can I use AquaLog offline?',
              'After signing in, use the installed app to queue reports and sync them on reconnection.',
            ],
          ].map(([q, a]) => (
            <details key={q}>
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </section>
      <footer className="wrap between">
        <Logo />
        <Link to="/register">Create an account →</Link>
      </footer>
    </div>
  )
}
export function Auth() {
  const { pathname } = useLocation(),
    [params] = useSearchParams(),
    nav = useNavigate(),
    mode = pathname.slice(1)
  const {
    register,
    handleSubmit,
    setValue,
    formState: { isSubmitting },
  } = useForm<Record<string, string>>()
  const [msg, message] = useState(''),
    [preview, set] = useState('')
  const { data } = useQuery({ queryKey: ['public'], queryFn: () => api<PublicData>('public') })
  const title: Record<string, string> = {
    login: 'Welcome back',
    register: 'Create an account',
    forgot: 'Forgot password?',
    reset: 'Reset password',
  }
  const next = params.get('next') || '/dashboard'
  return (
    <div className="auth">
      <Logo />
      {data?.demo && <span className="badge amber">Demo data</span>}
      <Panel>
        <h1>{title[mode]}</h1>
        <p>{mode === 'register' ? 'Join as a student reporter.' : 'AquaLog · BMSIT&M'}</p>
        <form
          className="stack"
          onSubmit={handleSubmit(async (values) => {
            try {
              const result = await api<{ preview?: string }>('auth/' + mode, {
                ...values,
                ...(mode === 'reset' ? { token: params.get('token') } : {}),
              })
              if (mode === 'forgot') {
                message('If the address is registered, check your email.')
                set(result.preview || '')
                return
              }
              if (mode === 'reset') {
                toast('Password updated')
                nav('/login')
                return
              }
              client.clear()
              nav(/^\/[a-z]/.test(next) ? next : '/dashboard', { replace: true })
            } catch (e) {
              message((e as Error).message)
            }
          })}
        >
          {mode === 'register' && (
            <label>
              Name
              <input required minLength={2} {...register('name')} />
            </label>
          )}
          {mode !== 'reset' && (
            <label>
              Email
              <input type="email" required {...register('email')} />
            </label>
          )}
          {mode !== 'forgot' && (
            <label>
              Password
              <input
                type="password"
                required
                minLength={10}
                placeholder="At least 10 characters"
                {...register('password')}
              />
            </label>
          )}
          {msg && <p role="alert">{msg}</p>}
          {preview && <a href={preview}>Local email preview · reset password</a>}
          <Button disabled={isSubmitting}>
            {mode === 'login' ? 'Log in' : mode === 'forgot' ? 'Send reset link' : title[mode]}{' '}
            <ArrowRight />
          </Button>
        </form>
        {mode === 'login' ? (
          <div className="between">
            <Link to={'/register?next=' + encodeURIComponent(next)}>Register</Link>
            <Link to="/forgot">Forgot password?</Link>
          </div>
        ) : (
          <Link to="/login">Back to login</Link>
        )}
        {mode === 'login' && data?.demo && (
          <div className="demologin">
            <strong>Demo accounts</strong>
            <p>Select a role to fill in the login details.</p>
            <div className="row">
              {['Student', 'Staff', 'Admin'].map((r) => (
                <Button
                  key={r}
                  variant="outline"
                  onClick={() => {
                    setValue('email', r.toLowerCase() + '@aqualog.test')
                    setValue('password', 'AquaDemo!26')
                  }}
                >
                  {r}
                </Button>
              ))}
            </div>
          </div>
        )}
      </Panel>
    </div>
  )
}
