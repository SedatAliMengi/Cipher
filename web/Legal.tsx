import type { ReactNode } from 'react'
import { ButtonLink } from './parts'

// Drafts for the layout. Square brackets mark what still has to be decided or filled in.
function Paper({ title, children }: { title: string; children: ReactNode }) {
  return (
    <article className="paper">
      <h1>{title}</h1>
      <p className="paper-draft">Draft. It has to be finished and checked before the site opens.</p>
      {children}
    </article>
  )
}

export const Privacy = () => (
  <Paper title="Privacy">
    <h2>What Cipher keeps</h2>
    <ul>
      <li>Your email address and name, so you can sign in.</li>
      <li>The results you make, until you delete them.</li>
      <li>How many results you made each day, for the limit.</li>
      <li>Which days you used Cipher, and what kinds of results people make, to see whether it is useful. Never what your documents say.</li>
      <li>What you write in a problem report.</li>
    </ul>
    <h2>What happens to your documents</h2>
    <p>A document is sent to Claude, an AI service of Anthropic, which reads it to make your result. Cipher deletes the document after [time to decide].</p>
    <h2>Who else handles your data</h2>
    <p>Anthropic, for reading documents. [Hosting companies], for running the site. Nobody gets your data for advertising.</p>
    <h2>Your rights</h2>
    <p>You can see, correct, download and delete your data. In Settings you can download everything, or delete your results or your whole account. [Details for KVKK in Türkiye and GDPR in the EU.]</p>
    <h2>Contact</h2>
    <p>[Name and contact address]</p>
  </Paper>
)

export const Cookies = () => (
  <Paper title="Cookies">
    <p>Cipher uses only what it needs to work, so there is no cookie message to click away.</p>
    <h2>What is stored</h2>
    <ul>
      <li>A cookie that keeps you signed in, for [time to decide].</li>
      <li>Your place in flashcards and quizzes, only in your browser.</li>
    </ul>
    <h2>What isn't</h2>
    <p>No advertising, no tracking across other sites. If that ever changes, Cipher asks you first.</p>
  </Paper>
)

export const Terms = () => (
  <Paper title="Terms">
    <h2>What you can expect</h2>
    <p>Cipher is a beta. It can change, stop working for a while, or end. AI makes mistakes, so check important results against your document.</p>
    <h2>What Cipher expects</h2>
    <ul>
      <li>You are 18 or older.</li>
      <li>Upload only documents you are allowed to use.</li>
      <li>Don't upload other people's private data without their permission.</li>
      <li>Don't use Cipher for anything illegal, and don't try to get around the limits.</li>
    </ul>
    <h2>Your documents stay yours</h2>
    <p>You keep all rights to your documents and to your results.</p>
    <h2>Price</h2>
    <p>Cipher is free. There is a daily limit, and it can pause when the month's budget is used up.</p>
  </Paper>
)

export const NotFound = () => (
  <article className="paper">
    <h1>This page doesn't exist</h1>
    <p>The link may be old, or there's a typo in the address.</p>
    <ButtonLink to="/" primary>
      Go to the start page
    </ButtonLink>
  </article>
)
