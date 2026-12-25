import { useState } from 'react'
import { Button, Dialog, useToast } from '../src/components/ui'
import { plural } from '../src/lib/format'
import { Defaults, Section } from '../src/screens/SettingsScreen'
import { useRuns } from '../src/state/runs'
import { SELLING } from './config'
import { change, PLANS, signOut, startOver, useAccount } from './demo/account'
import { save } from './demo/download'
import { RESULTS } from './demo/results'
import { ButtonLink } from './parts'
import { ReportButton } from './Report'
import { LegalLinks, NeedsAccount } from './Shell'
import { useRouter } from './router'

type Question = { title: string; text: string; action: string; run: () => void }

export default function SettingsPage() {
  const { person, plan, runs: saved, settings } = useAccount()
  const { runs, refresh } = useRuns()
  const { navigate } = useRouter()
  const toast = useToast()
  const [asking, setAsking] = useState<Question | null>(null)
  if (!person) return <NeedsAccount title="Sign in to change your settings">Your settings are saved in your account.</NeedsAccount>

  const count = runs?.length ?? 0
  const downloadAll = () => {
    const results = saved.filter((run) => !run.deleted).map((run) => ({ ...run, result: RESULTS[run.mode] }))
    save(new Blob([JSON.stringify({ account: person, settings, results }, null, 2)]), 'Cipher - my data.json')
  }
  return (
    <div className="page set-page">
      <div className="page-head">
        <h1 className="page-title">Settings</h1>
      </div>

      <Section title="Account">
        <div className="set-stack">
          <dl className="set-facts">
            <dt>Name</dt>
            <dd>{person.name}</dd>
            <dt>Email</dt>
            <dd>{person.email}</dd>
            {SELLING && (
              <>
                <dt>Plan</dt>
                <dd>{PLANS[plan].name}</dd>
              </>
            )}
          </dl>
          <div className="page-actions">
            {SELLING && <ButtonLink to="/plans">Change plan</ButtonLink>}
            <Button onClick={signOut}>Sign out</Button>
          </div>
        </div>
      </Section>

      <Defaults />

      <Section title="Your data">
        <div className="set-stack">
          <p className="set-muted">Your documents and results belong to you. You can download or delete them at any time.</p>
          <div className="page-actions">
            <Button onClick={downloadAll}>Download everything</Button>
            <Button
              disabled={!count}
              onClick={() =>
                setAsking({
                  title: `Delete ${plural(count, 'result')}?`,
                  text: "Your library will be empty. This can't be undone.",
                  action: 'Delete results',
                  run: () => {
                    change({ runs: [] })
                    void refresh()
                    toast('Your library is empty')
                  },
                })
              }
            >
              Delete all results
            </Button>
            <Button
              variant="danger"
              onClick={() =>
                setAsking({
                  title: 'Delete your account?',
                  text: "Your results and settings are deleted too. This can't be undone. In this preview, everything just starts over.",
                  action: 'Delete account',
                  run: () => {
                    startOver()
                    navigate('/')
                  },
                })
              }
            >
              Delete account
            </Button>
          </div>
        </div>
      </Section>

      <Section title="Help">
        <div className="set-stack">
          <p className="set-muted">Something wrong, or an idea? It goes straight to the person who makes Cipher.</p>
          <ReportButton button />
        </div>
      </Section>

      <Section title="About">
        <LegalLinks />
      </Section>

      {asking && (
        <Dialog title={asking.title} onClose={() => setAsking(null)}>
          <p>{asking.text}</p>
          <div className="dialog-actions">
            <Button onClick={() => setAsking(null)}>Cancel</Button>
            <Button
              variant="danger"
              onClick={() => {
                setAsking(null)
                asking.run()
              }}
            >
              {asking.action}
            </Button>
          </div>
        </Dialog>
      )}
    </div>
  )
}
