import { useEffect, useRef, useState } from 'react'
import { Mic, Square } from 'lucide-react'
import { type Voice } from '../../shared/intelligence'
import { useData, Button, active } from './core'
import { postAI, useAction } from './AI'
export function wav(pcm: Float32Array) {
  const length = Math.min(960000, pcm.length)
  const bytes = new ArrayBuffer(44 + length * 2),
    view = new DataView(bytes)
  const label = (offset: number, s: string) =>
    Array.from(s).forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)))
  label(0, 'RIFF')
  label(8, 'WAVEfmt ')
  label(36, 'data')
  for (const [index, n] of [
    [4, 36 + length * 2],
    [16, 16],
    [24, 16000],
    [28, 32000],
    [40, length * 2],
  ])
    view.setUint32(index, n, true)
  for (const [index, n] of [
    [20, 1],
    [22, 1],
    [32, 2],
    [34, 16],
  ])
    view.setUint16(index, n, true)
  for (let j = 0; j < length; j++)
    view.setInt16(44 + 2 * j, Math.round(Math.min(1, Math.max(-1, pcm[j])) * 32767), true)
  return new Blob([bytes], { type: 'audio/wav' })
}
async function normalize(blob: Blob) {
  const ctx = new AudioContext()
  try {
    const decoded = await ctx.decodeAudioData(await blob.arrayBuffer())
    const mix = new OfflineAudioContext(1, Math.min(960000, Math.ceil(decoded.duration * 16000)), 16000)
    const source = mix.createBufferSource()
    source.buffer = decoded
    source.connect(mix.destination)
    source.start()
    return wav((await mix.startRendering()).getChannelData(0))
  } finally {
    await ctx.close()
  }
}
export function VoiceInput({
  apply,
  choose,
  disabled,
  onBusy,
}: {
  apply: (v: Voice) => void
  choose: (s: string) => void
  disabled: boolean
  onBusy: (value: boolean) => void
}) {
  const d = useData(),
    job = useAction()
  const [language, languageSet] = useState('auto'),
    [recording, record] = useState(false),
    [seconds, tick] = useState(0),
    [clip, save] = useState<Blob>(),
    [url, link] = useState(''),
    [result, set] = useState<Voice>(),
    [error, fail] = useState('')
  const [opening, setOpening] = useState(false)
  useEffect(() => {
    onBusy(recording || job.busy || opening)
    return () => onBusy(false)
  }, [recording, job.busy, opening, onBusy])
  const recorder = useRef<MediaRecorder | null>(null),
    cancelled = useRef(false)
  function stop(discard = false) {
    cancelled.current = discard
    const current = recorder.current
    if (current && current.state !== 'inactive') current.stop()
    current?.stream.getTracks().forEach((t) => t.stop())
    if (discard) {
      save(undefined)
      set(undefined)
      record(false)
      job.reset()
    }
  }
  useEffect(
    () => () => {
      cancelled.current = true
      recorder.current?.stream.getTracks().forEach((t) => t.stop())
    },
    [],
  )
  useEffect(() => {
    if (!clip) {
      link('')
      return
    }
    const u = URL.createObjectURL(clip)
    link(u)
    return () => URL.revokeObjectURL(u)
  }, [clip])
  useEffect(() => {
    if (!recording) return
    const timer = window.setInterval(() => tick((n) => n + 1), 1000)
    const timeout = window.setTimeout(() => stop(), 60000)
    return () => {
      clearInterval(timer)
      clearTimeout(timeout)
    }
  }, [recording])
  async function start() {
    let stream: MediaStream | undefined
    job.reset()
    setOpening(true)
    fail('')
    save(undefined)
    set(undefined)
    cancelled.current = false
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw Error()
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (cancelled.current) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      const rec = new MediaRecorder(stream),
        chunks: Blob[] = []
      recorder.current = rec
      rec.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data)
      }
      rec.onerror = () => {
        stop(true)
        fail('Recording failed. Retry or enter text.')
      }
      rec.onstop = () => {
        stream?.getTracks().forEach((t) => t.stop())
        if (cancelled.current) return
        record(false)
        const audio = new Blob(chunks, { type: rec.mimeType })
        if (!audio.size || audio.size > 6 * 1024 * 1024) fail('Record a shorter message under 6 MB.')
        else save(audio)
      }
      rec.start()
      tick(0)
      record(true)
    } catch {
      stream?.getTracks().forEach((t) => t.stop())
      fail(
        'Microphone unavailable. Check your browser permissions and use HTTPS or localhost, or type the report.',
      )
    } finally {
      setOpening(false)
    }
  }
  function process() {
    if (
      !clip ||
      !confirm(
        'Send this recording to Groq for transcription and field suggestions? Avoid names, passwords and contact details.',
      )
    )
      return
    void job.run(async (signal) => {
      const form = new FormData()
      form.append('audio', await normalize(clip), 'recording.wav')
      form.append('language', language)
      form.append('consent', 'true')
      const v = await postAI<Voice>('voice', form, signal)
      signal.throwIfAborted()
      set(v)
      apply(v)
    })
  }
  return (
    <div className="aiBox stack" aria-busy={job.busy}>
      <div className="between">
        <h3>Voice report</h3>
        <small>60 seconds maximum</small>
      </div>
      <div className="row">
        <select
          aria-label="Spoken language"
          value={language}
          disabled={disabled || recording || job.busy || opening}
          onChange={(e) => {
            job.reset()
            set(undefined)
            languageSet(e.target.value)
          }}
        >
          <option value="auto">Auto · Hinglish</option>
          <option value="en">English</option>
          <option value="hi">Hindi</option>
          <option value="kn">Kannada</option>
        </select>
        {recording ? (
          <>
            <span className="recording" />
            0:{String(seconds).padStart(2, '0')}
            <Button type="button" variant="outline" onClick={() => stop()}>
              <Square />
              Stop recording
            </Button>
          </>
        ) : (
          <Button
            disabled={disabled || !d.ai || !d.service?.voice || job.busy || opening}
            variant="outline"
            type="button"
            onClick={start}
          >
            <Mic />
            {opening ? 'Waiting for microphone…' : clip ? 'Record again' : 'Record complaint'}
          </Button>
        )}
        {(recording || clip) && (
          <button onClick={() => stop(true)} type="button">
            Discard recording
          </button>
        )}
      </div>
      {!d.service?.voice && <small>Voice requires Groq. Manual entry remains available.</small>}
      {error && <p role="alert">{error}</p>}
      {clip && url && (
        <>
          <audio src={url} controls />
          <Button type="button" disabled={disabled || job.busy} onClick={process}>
            Transcribe and fill report
          </Button>
        </>
      )}
      {job.status}
      {result && (
        <>
          <b>Transcript · check before submitting</b>
          <p>{result.transcript}</p>
          <small>{result.warning || 'AI-generated fields are editable below.'}</small>
          {result.fields?.location && (
            <p>
              Spoken location · {result.fields.location}. Confirm a matching asset or adjust the map in
              the previous step.
            </p>
          )}
          {result.matches.length > 0 && (
            <label>
              Match a campus asset
              <select defaultValue="" onChange={(e) => choose(e.target.value)}>
                <option value="" disabled>
                  Confirm location
                </option>
                {active(d)
                  .filter((a) => result.matches.includes(a.code))
                  .map((a) => (
                    <option key={a.code} value={a.code}>
                      {a.name} · {a.code}
                    </option>
                  ))}
              </select>
            </label>
          )}
        </>
      )}
    </div>
  )
}
