import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Amount, AppInfo, Mode, ProcessOptions, Settings } from '../../electron/types'
import { Button, Checkbox, Segmented, useToast } from '../components/ui'
import { errorMessage, formatCost, MODES, TRAINING_DATA } from '../lib/format'
import { useJob } from '../state/job'
import { AMOUNTS } from './new/sources'
import './settings.css'

export function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="set-section">
      <div className="set-head">
        <h2>{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  )
}

export function Defaults() {
  const { sources, running, setMode, setOptions } = useJob()
  const [settings, setSettings] = useState<Settings | null>(null)
  const [saved, setSaved] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const toast = useToast()

  useEffect(() => {
    window.cipher
      .getSettings()
      .then(setSettings)
      .catch((err) => toast(errorMessage(err)))
    return () => clearTimeout(timer.current)
  }, [toast])

  const save = async (next: Settings) => {
    setSettings(next)
    // A draft that already has documents keeps the choices made for it
    if (!running && !sources.length) {
      setMode(next.defaultMode)
      setOptions(next.options)
    }
    try {
      await window.cipher.saveSettings(next)
      setSaved(true)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setSaved(false), 2500)
    } catch (err) {
      toast(errorMessage(err))
    }
  }

  const option = (name: Exclude<keyof ProcessOptions, 'content' | 'amount'>, label: string) =>
    settings && (
      <Checkbox checked={settings.options[name]} onChange={(checked) => void save({ ...settings, options: { ...settings.options, [name]: checked } })}>
        {label}
      </Checkbox>
    )

  return (
    <Section title="New jobs start with" aside={<span className="set-saved" role="status">{saved && 'Saved'}</span>}>
      {settings && (
        <div className="set-stack">
          <label className="field set-mode">
            <span className="field-label">What to make</span>
            <select className="input" value={settings.defaultMode} onChange={(e) => void save({ ...settings, defaultMode: e.target.value as Mode })}>
              {MODES.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
          <div className="field">
            <span className="field-label">How many flashcards and quiz questions</span>
            <Segmented<Amount> label="How many flashcards and quiz questions" value={settings.options.amount} options={AMOUNTS} onChange={(amount) => void save({ ...settings, options: { ...settings.options, amount } })} />
          </div>
          {TRAINING_DATA && (
            <>
              {option('review', 'Double-check every answer (AI training data)')}
              {option('extras', 'Make extra formats (AI training data)')}
              {option('thorough', 'Make up to twice as many questions (AI training data)')}
            </>
          )}
          {option('readVisuals', 'Read images, charts and tables in PDFs')}
        </div>
      )}
    </Section>
  )
}

function Spending({ spentUsd }: { spentUsd: number }) {
  return (
    <Section title="Total spent">
      <div className="set-stack">
        <p className="set-total">{formatCost(spentUsd)}</p>
        <p className="set-muted">
          What Claude has charged through Cipher since the library was added, including jobs that failed or were stopped. It's worked out from list prices, so the Claude Console has the exact amount.
        </p>
      </div>
    </Section>
  )
}

export default function SettingsScreen() {
  const [info, setInfo] = useState<AppInfo | null>(null)
  const toast = useToast()

  useEffect(() => {
    window.cipher
      .getAppInfo()
      .then(setInfo)
      .catch((err) => toast(errorMessage(err)))
  }, [toast])

  return (
    <div className="page set-page">
      <div className="page-head">
        <h1 className="page-title">Settings</h1>
      </div>

      <Defaults />

      <Section title="Claude">
        {info && (
          <div className="set-stack">
            <dl className="set-facts">
              <dt>Model</dt>
              <dd>{info.model}</dd>
              <dt>API key</dt>
              <dd>{info.hasApiKey ? 'Set' : 'Not set'}</dd>
            </dl>
            {!info.hasApiKey && (
              <p className="set-muted">
                Add <code>CLAUDE_API_KEY</code> to the .env file in Cipher's folder, then restart Cipher. Clean text works without a key.
              </p>
            )}
          </div>
        )}
      </Section>

      <Section title="Your data">
        {info && (
          <div className="set-stack">
            <p className="set-muted">Your library is stored only on this computer. Deleted results stay in Cipher's trash for 30 days.</p>
            <p className="set-path">{info.dataFolder}</p>
            <Button onClick={() => window.cipher.openDataFolder().catch((err) => toast(errorMessage(err)))}>Open folder</Button>
          </div>
        )}
      </Section>

      {info && <Spending spentUsd={info.spentUsd} />}

      <Section title="Version">
        <p>{info && `Cipher ${info.version}`}</p>
      </Section>
    </div>
  )
}
