import { useRouter, Link } from './router'

export function Wordmark() {
  return (
    <Link to="/" className="wordmark" aria-label="Cipher, start page">
      Ci<span className="inked">pher</span>
    </Link>
  )
}

export const UsageIcon = ({ size = 18 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 16V11M10 16V4M16 16V8" />
  </svg>
)

// A link that looks like a button
export function ButtonLink({ to, primary, children }: { to: string; primary?: boolean; children: string }) {
  return (
    <Link to={to} className={primary ? 'button button-primary' : 'button'}>
      {children}
    </Link>
  )
}

export const useNext = () => {
  const next = new URLSearchParams(useRouter().search).get('next')
  // Only pages of this site, never an address from outside
  return next && /^\/(?![/\\])/.test(next) ? next : '/new'
}
