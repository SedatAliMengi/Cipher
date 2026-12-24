// The sentence in the document that proves a statement, marked like text found in the source everywhere else
export function Marked({ quote }: { quote: string }) {
  return (
    <blockquote className="res-quote">
      <mark>{quote}</mark>
    </blockquote>
  )
}

export default function Quote({ quote }: { quote: string }) {
  if (!quote) return null
  return (
    <details className="res-source">
      <summary>Quote from the document</summary>
      <Marked quote={quote} />
    </details>
  )
}
