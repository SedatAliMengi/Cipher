// What Claude's replies cost. Prices are US dollars per million tokens.
export type Tokens = { input: number; output: number }
// The price of a request with at most this many input tokens; the last one has no limit
type Tier = Tokens & { upTo?: number }

const PRICES: Record<string, Tier[]> = {
  'claude-haiku-4-5': [{ input: 1, output: 5 }],
  'claude-haiku-5-5': [{ upTo: 100_000, input: 0.1, output: 0.5 }, { input: 0.5, output: 2.5 }],
  'claude-sonnet-5': [{ input: 2, output: 10 }],
}

// What a set of requests costs. Every request is priced by itself, because long ones can cost more per token.
// Null for a model whose price isn't listed. Dated ids (claude-haiku-4-5-20251001) cost the same as the plain ones.
export function costOf(model: string, requests: Tokens[]): number | null {
  const tiers = PRICES[model.replace(/-\d{8}$/, '')]
  if (!tiers) return null
  return requests.reduce((total, { input, output }) => {
    const price = tiers.find((tier) => input <= (tier.upTo ?? Infinity)) as Tier
    return total + (input * price.input + output * price.output) / 1_000_000
  }, 0)
}

// The tokens of every reply in one run, including the ones that turned out unusable: those are charged too
export class UsageTracker {
  requests: Tokens[] = []

  record(usage: { input_tokens: number; output_tokens: number }) {
    this.requests.push({ input: usage.input_tokens, output: usage.output_tokens })
  }

  costUsd(model: string): number | null {
    return costOf(model, this.requests)
  }
}
