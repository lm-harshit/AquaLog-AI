import React, { createContext, useContext, useState } from 'react'
import { QueryClient } from '@tanstack/react-query'
import Dexie, { type Table } from 'dexie'
import { Slot } from '@radix-ui/react-slot'
import { cva } from 'class-variance-authority'
import { twMerge } from 'tailwind-merge'
import { clsx } from 'clsx'
import type { Data, Asset, Issue, XY } from '../../shared/domain'
export const apiRoot = import.meta.env.VITE_API_URL || ''
export const client = new QueryClient({
  defaultOptions: { queries: { retry: false, networkMode: 'always', refetchOnWindowFocus: true } },
})
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}
let refreshing: Promise<Response> | undefined
export async function request(
  path: string,
  body?: unknown,
  method = body === undefined ? 'GET' : 'POST',
  retry = true,
 signal?:AbortSignal,
): Promise<Response> {
  const form = body instanceof FormData
  const res = await fetch(apiRoot + '/api/' + path, {
    method,
    signal,credentials: 'include',
    headers: {
      'X-Aqua': '1',
      ...(!form && body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: form ? body : JSON.stringify(body),
  })
  if (res.status === 401 && !path.startsWith('auth/') && retry) {
    refreshing ??= request('auth/refresh', {}).finally(() => (refreshing = undefined))
    await refreshing
    return request(path, body, method, false,signal)
  }
  if (!res.ok)
    throw new ApiError(
      res.status,
      (await res.json().catch(() => null))?.error || 'Request failed (' + res.status + ')',
    )
  return res
}
export async function api<T = unknown>(path: string, body?: unknown, method?: string): Promise<T> {
  return (await request(path, body, method)).json()
}
export const invalidate = () => client.invalidateQueries()
export const photo = (id: string) => apiRoot + '/api/photos/' + id
const uploaded=new WeakMap<File,{owner:string|null,id:string}>()
export async function upload(files: File[],signal?:AbortSignal) {
  const ids: string[] = []
  for (const f of files) {
    const cached=uploaded.get(f),owner=localStorage.getItem('account')
if(cached&&cached.owner===owner){ids.push(cached.id);continue}
    const body = new FormData()
    body.append('photo', f)
    const {key}=await (await request('photos',body,'POST',true,signal)).json()
uploaded.set(f,{owner,id:key});ids.push(key)
  }
  return ids
}
export const toast = (message: string) =>
  window.dispatchEvent(new CustomEvent('notice', { detail: message }))
export function attempt(fn: () => Promise<unknown>) {
  return fn().catch((e) => {
    toast(e.message || 'Please try again')
  })
}
export const context = createContext<Data>(null!)
export const useData = () => useContext(context)
export const active = (d: Data) => d.assets.filter((a) => !a.archived)
export const station = (d: Data, id?: string) => d.assets.find((a) => a.code === id)
export const person = (d: Data, id?: string) =>
  d.users.find((u) => u._id === id)?.name ??
  (d.user._id === id ? 'You' : id ? 'Campus team' : 'Unassigned')
export const format = (s?: string) =>
  s ? new Date(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'
export const time = (s?: string) =>
  s ? new Date(s).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—'
export const directions = (p: XY) =>
  'https://www.google.com/maps/dir/?api=1&destination=' + p[1] + ',' + p[0]
export type FieldSource = Partial<Record<'title'|'category'|'severity'|'description','manual'|'photo'|'voice'>>
export type PhotoReview = { id:string; model:string; result:import('../../shared/intelligence').Suggestion; hashes:string[] }
export async function photoHashes(files:File[]){
  return Promise.all(files.map(async file=>{
    const bytes = await crypto.subtle.digest('SHA-256',await file.arrayBuffer())
    return Array.from(new Uint8Array(bytes), b=>b.toString(16).padStart(2,'0')).join('')
  }))
}
export type Job = {
  owner: string
  key: string
  path: 'issues' | 'inspections'
  payload: Record<string, unknown>
  files: File[]
  error?: string
  draft?: boolean
  sources?: FieldSource
  review?: PhotoReview
}
const db = new Dexie('AquaLog')
db.version(1).stores({ jobs: 'key,owner', cache: 'id' })
export const jobs = db.table('jobs') as Table<Job, string>
const cache = db.table('cache') as Table<{ id: string; data: Data }, string>
export async function loadData() {
  const id = localStorage.getItem('account')
  try {
    const data = await api<Data>('data')
    localStorage.setItem('account', data.user._id)
    const assets = data.assets
      .filter((a) => !a.archived)
      .map((a) => ({ ...a, photos: [], staffName: undefined }))
    await cache.put({
      id: data.user._id,
      data: {
        ...data,
        user: { ...data.user, email: '' },
        assets,
        issues: [],
        notifications: [],
        chat: [],
        inspections: [],
        users: [],
        audit: [],
        checks: [],
        baseline: undefined,
        weather: null,
        ai: false,service:{...data.service,configured:false,voice:false,state:'Offline'},
      },
    })
    return data
  } catch (e) {
    if (id && !(e instanceof ApiError)) {
      const saved = await cache.get(id)
      if (saved) return saved.data
    }
    throw e
  }
}
export async function forget() {
  const id = localStorage.getItem('account')
  localStorage.removeItem('account')
  if (id) await cache.delete(id)
  client.clear()
}
export async function sendJob(job: Job) {
  const photos = await upload(job.files)
  const result = await api<{ code: string; supported?: boolean }>(job.path, {
    ...job.payload,
    photos,
    key: job.key,
  })
  await jobs.delete(job.key)
  await invalidate()
  return result
}
export const btn = cva('btn', {
  variants: { variant: { primary: 'primary', outline: 'outlineBtn', ghost: 'ghost', danger: 'danger' } },
  defaultVariants: { variant: 'primary' },
})
export function Button({
  asChild,
  variant,
  className,
  ...props
}: React.ComponentProps<'button'> & {
  asChild?: boolean
  variant?: 'primary' | 'outline' | 'ghost' | 'danger'
}) {
  const Comp = asChild ? Slot : 'button'
  return <Comp className={twMerge(clsx(btn({ variant }), className))} {...props} />
}
export function Badge({ value }: { value: string }) {
  return (
    <span
      className={
        'badge ' +
        (['Good', 'Resolved', 'Closed', 'Low'].includes(value)
          ? 'green'
          : ['Critical', 'Rejected', 'Overdue'].includes(value)
            ? 'red'
            : ['Needs Attention', 'High', 'Pending Verification', 'Reopened'].includes(value)
              ? 'amber'
              : 'slate')
      }
    >
      {value}
    </span>
  )
}
export function Panel({
  title,
  action,
  children,
  className = '',
}: {
  title?: string
  action?: React.ReactNode
  children: React.ReactNode
  className?: string
}) {
  return (
    <section className={'panel ' + className}>
      {title && (
        <div className="between mb-4">
          <h3>{title}</h3>
          {action}
        </div>
      )}
      {children}
    </section>
  )
}
export function Title({
  title,
  sub,
  children,
}: {
  title: string
  sub?: string
  children?: React.ReactNode
}) {
  return (
    <div className="between heading">
      <div>
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      <div className="row">{children}</div>
    </div>
  )
}
export function Options({ items }: { items: readonly string[] }) {
  return items.map((x) => <option key={x}>{x}</option>)
}
export function Photos({ ids }: { ids: string[] }) {
  return (
    <div className="row">
      {ids?.map((id) => (
        <a key={id} target="_blank" rel="noreferrer" href={photo(id)}>
          <img className="thumb" src={photo(id)} alt="Evidence" />
        </a>
      ))}
    </div>
  )
}
export function Upload({ files, set }: { files: File[]; set: (f: File[]) => void }) {
  function add(list: FileList | null) {
    const next = [...files, ...Array.from(list || [])]
    if (next.length > 5 || next.some((f) => f.size > 6291456))
      return toast('Choose up to five photos, 6 MB each')
    set(next)
  }
  return (
    <div className="stack">
      <div className="row">
        <label className="btn outlineBtn">
          Upload photos
          <input
            className="sr-only"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            onChange={(e) => add(e.target.files)}
          />
        </label>
        <label className="btn outlineBtn">
          Use camera
          <input
            className="sr-only"
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(e) => add(e.target.files)}
          />
        </label>
      </div>
      {files.map((f, i) => (
        <div className="row" key={i}>
          <Preview file={f} />
          {f.name}
          <button type="button" onClick={() => set(files.filter((_, j) => j !== i))}>
            Remove
          </button>
        </div>
      ))}
    </div>
  )
}
function Preview({ file }: { file: File }) {
  const [url, set] = useState('')
  React.useEffect(() => {
    const u = URL.createObjectURL(file)
    set(u)
    return () => URL.revokeObjectURL(u)
  }, [file])
  return url ? <img src={url} className="thumb" alt="Selected" /> : null
}
export function Empty({ children = 'No matching records' }: { children?: React.ReactNode }) {
  return <p className="empty">{children}</p>
}
export type Row = Asset | Issue
export const fields = (f: HTMLFormElement) =>
  Object.fromEntries(new FormData(f)) as Record<string, string>
export const submit =
  (fn: (values: Record<string, string>) => Promise<unknown>) =>
  (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const v = fields(e.currentTarget)
    void attempt(async () => {
      await fn(v)
      await invalidate()
      toast('Saved')
    })
  }
