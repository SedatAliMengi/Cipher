import { type ReactNode } from 'react'
import { SELLING } from './config'
import { useAccount } from './demo/account'
import { ButtonLink, Wordmark } from './parts'
import { Link } from './router'
import { LegalLinks } from './Shell'

export default function PublicPage({ home, children }: { home: boolean; children: ReactNode }) {
  const { person } = useAccount()
  return (
    <div className="public" tabIndex={-1}>
      <header className="public-head">
        <Wordmark />
        <nav aria-label="Main">
          {home && (
            <>
              <a href="#makes">What it makes</a>
              {SELLING && <a href="#plans">Plans</a>}
              <a href="#questions">Questions</a>
            </>
          )}
          {!person && <Link to="/signin">Sign in</Link>}
          <ButtonLink to="/new" primary>
            Open Cipher
          </ButtonLink>
        </nav>
      </header>
      <main>{children}</main>
      <footer className="public-foot">
        <p>Cipher, 2026</p>
        <LegalLinks />
      </footer>
    </div>
  )
}
