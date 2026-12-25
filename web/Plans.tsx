import { useState, type ReactNode } from 'react'
import { Button, Dialog, Segmented, useToast } from '../src/components/ui'
import { change, PLANS, useAccount } from './demo/account'
import { useSite } from './demo/site'
import { useRouter } from './router'

const { free, plus } = PLANS

const ROWS: [string, ReactNode, ReactNode][] = [
  ['Pages in one document', free.pages, plus.pages],
  ['Documents at once', free.files, plus.files],
  ['Every kind of result', 'Yes', 'Yes'],
  ['Every download format', 'Yes', 'Yes'],
  ['Scans and images', 'No', 'Yes'],
]

export function PlanTable() {
  const { person, plan } = useAccount()
  const { path, navigate } = useRouter()
  const { perDay } = useSite()
  const toast = useToast()
  const [period, setPeriod] = useState<'month' | 'year'>('month')
  const [paying, setPaying] = useState(false)
  const price = period === 'month' ? plus.monthly : plus.yearly / 12

  const choosePlus = () => (person ? setPaying(true) : navigate(`/signin?next=${encodeURIComponent(path === '/' ? '/plans' : path)}`))
  const switchTo = (next: 'free' | 'plus') => {
    change({ plan: next })
    setPaying(false)
    toast(next === 'plus' ? 'The preview now shows the Plus plan' : "You're back on the Free plan")
  }

  return (
    <div className="plans">
      <Segmented
        label="How to pay"
        value={period}
        onChange={setPeriod}
        options={[
          { value: 'month', label: 'Monthly' },
          { value: 'year', label: 'Yearly' },
        ]}
      />
      <table className="plan-table">
        <thead>
          <tr>
            <td />
            <th scope="col">
              <span className="plan-name">{free.name}</span>
              <span className="plan-price">$0</span>
              <span className="plan-per">always</span>
            </th>
            <th scope="col" className="plan-plus">
              <span className="plan-name">{plus.name}</span>
              <span key={period} className="plan-price plan-new">
                ${price}
              </span>
              <span className="plan-per">{period === 'month' ? 'a month' : `a month, $${plus.yearly} a year`}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {[['Results a day', perDay, plus.perDay] as const, ...ROWS].map(([label, a, b]) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td>{a}</td>
              <td className="plan-plus">{b}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td />
            <td>{plan === 'free' ? person ? 'Your plan' : <Button onClick={() => navigate('/new')}>Start free</Button> : <Button onClick={() => switchTo('free')}>Switch to Free</Button>}</td>
            <td className="plan-plus">
              {plan === 'plus' ? (
                'Your plan'
              ) : (
                <Button variant="primary" onClick={choosePlus}>
                  Get Plus
                </Button>
              )}
            </td>
          </tr>
        </tfoot>
      </table>
      <p className="plan-note">Prices and limits are examples and aren't decided yet.</p>

      {paying && (
        <Dialog title="Payment comes later" onClose={() => setPaying(false)}>
          <p>
            Here the payment company's own page will open, for Plus at {period === 'month' ? `$${plus.monthly} a month` : `$${plus.yearly} a year`}. Card numbers go to them and never to Cipher.
          </p>
          <div className="dialog-actions">
            <Button onClick={() => setPaying(false)}>Cancel</Button>
            <Button variant="primary" onClick={() => switchTo('plus')}>
              Show me Plus
            </Button>
          </div>
        </Dialog>
      )}
    </div>
  )
}

export function PlansPage() {
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">Plans</h1>
          <p className="page-lead">Free is enough for a few documents a day. Plus is for long documents and bigger piles.</p>
        </div>
      </div>
      <PlanTable />
    </div>
  )
}
