import { useState, type FormEvent } from 'react'
import { Button } from '../src/components/ui'
import { useJob } from '../src/state/job'
import { signIn } from './demo/account'
import { useNext, Wordmark } from './parts'
import { Link, useRouter } from './router'

const EXAMPLE = { name: 'Example Person', email: 'person@example.com' }

// No passwords: a link by email or a Google account, so there are none to store or to lose
export default function SignIn() {
  const { navigate } = useRouter()
  const { sources } = useJob()
  const next = useNext()
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)

  const finish = (person: typeof EXAMPLE) => {
    signIn(person)
    navigate(next)
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    setSent(true)
  }

  return (
    <main className="signin">
      <Wordmark />
      <div className="sheet signin-sheet">
        {!sent ? (
          <div key="ask" className="signin-step">
            <h1 className="page-title">Sign in</h1>
            <p className="signin-lead">
              {sources.length ? `Then Cipher can start. Your ${sources.length === 1 ? 'document' : 'documents'} will still be there.` : "New here? This makes your account too. It's free."}
            </p>
            <Button onClick={() => finish(EXAMPLE)}>Continue with Google</Button>
            <form onSubmit={submit}>
              <label className="field">
                <span className="field-label">Or use your email</span>
                <input className="input" type="email" required autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
              </label>
              <Button type="submit" variant="primary">
                Email me a link
              </Button>
            </form>
            <p className="signin-small">
              By signing in you say that you are 18 or older, accept the <Link to="/terms">terms</Link>, and have read the <Link to="/privacy">privacy page</Link>.
            </p>
          </div>
        ) : (
          <div key="sent" className="signin-step">
            <h1 className="page-title">Check your inbox</h1>
            <p className="signin-lead">
              We sent a link to <strong>{email}</strong>. Open it on this device to sign in. It works for 15 minutes.
            </p>
            <Button variant="primary" onClick={() => finish({ name: email.split('@')[0], email })}>
              Open the link (preview)
            </Button>
            <Button variant="quiet" onClick={() => setSent(false)}>
              Use another email
            </Button>
          </div>
        )}
      </div>
    </main>
  )
}
