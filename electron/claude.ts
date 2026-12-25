import Anthropic, { type Middleware } from '@anthropic-ai/sdk'
import { runPool, StoppedError } from './jobs'
import { UsageTracker } from './usage'

export type JsonSchema = { [key: string]: unknown }
// Plain text, or blocks that can mix text with PDFs and images
export type Content = string | Anthropic.ContentBlockParam[]
// A client for one run, which keeps count of what its replies cost and sends nothing more after Stop
// or after an error that every other request would run into as well (`ended`)
export type ClaudeClient = Anthropic & { usage: UsageTracker; shouldStop: () => boolean; ended?: unknown }

// A busy Claude can hold a request open for a long time; give up when nothing has come in for 2 minutes
const STALL_TIMEOUT_MS = 120_000
// The unanswered request may be charged too, so it's only sent once more
const STALL_RETRIES = 1
const BREAK_RETRIES = 2
const PIECES_AT_ONCE = 3
// Newer models think before they answer, and that counts too. Only what is used gets charged.
const MAX_REPLY_TOKENS = 32_000
const MAX_OUTAGES = 3
// Replies that come back as broken JSON are asked for again, up to this many times in total
const JSON_ATTEMPTS = 3

// Claude's safety filter also stops some harmless texts
export class RefusalError extends Error {}
class CutOffError extends Error {}
// Clean text only finds out along the way whether it needs Claude
class MissingKeyError extends Error {}
// A verdict on the whole document, so reading the rest of it makes no sense
export class WholeDocumentError extends Error {}

class BrokenOffError extends Error {
  constructor(readonly reason: Error) {
    super(reason.message)
  }
}

// The SDK retries rate limits, overloads and network errors by itself, with backoff.
// null stops it from picking up an ANTHROPIC_API_KEY or ANTHROPIC_AUTH_TOKEN set elsewhere on the machine.
export function createClient(apiKey: string | undefined, shouldStop = () => false): ClaudeClient {
  return Object.assign(new Anthropic({ apiKey: apiKey || null, authToken: null, maxRetries: 4, timeout: STALL_TIMEOUT_MS }), { usage: new UsageTracker(), shouldStop })
}

// Sends one prompt and returns the parsed JSON reply. With a schema, Claude is forced to match it exactly.
export async function askForJson(client: ClaudeClient, model: string, content: Content, schema?: JsonSchema): Promise<unknown> {
  for (let attempt = 1; ; attempt++) {
    const text = await ask(client, model, content, schema)
    try {
      return JSON.parse(stripCodeFences(text))
    } catch {
      if (attempt >= JSON_ATTEMPTS) throw new Error("Claude's reply wasn't valid JSON, even after retrying. Try again.")
    }
  }
}

export async function askForText(client: ClaudeClient, model: string, content: Content): Promise<string> {
  return ask(client, model, content)
}

async function ask(client: ClaudeClient, model: string, content: Content, schema?: JsonSchema): Promise<string> {
  if (!client.apiKey) throw new MissingKeyError("Claude has to read this file's pages, but the API key isn't set. Add CLAUDE_API_KEY to the .env file and restart Cipher.")
  const response = await send(client, {
    model,
    max_tokens: MAX_REPLY_TOKENS,
    messages: [{ role: 'user', content }],
    ...(schema && { output_config: { format: { type: 'json_schema' as const, schema } } }),
  })
  if (response.stop_reason === 'refusal') throw new RefusalError('Claude declined to process this text.')
  if (response.stop_reason === 'max_tokens') throw new CutOffError("Claude's reply was too long and got cut off.")
  return response.content
    .filter((block): block is Anthropic.TextBlock => block.type === 'text')
    .map((block) => block.text)
    .join('')
}

// Until a reply starts, the SDK does the retrying. A reply that stalls or breaks off halfway is asked for again here,
// only a few times because the unfinished one is charged as well.
async function send(client: ClaudeClient, params: Anthropic.MessageStreamParams): Promise<Anthropic.Message> {
  let stalls = 0
  let breaks = 0
  for (;;) {
    try {
      return await receive(client, params)
    } catch (err) {
      if (err instanceof Anthropic.APIConnectionTimeoutError) {
        if (++stalls > STALL_RETRIES) throw err
      } else if (err instanceof BrokenOffError) {
        if (++breaks > BREAK_RETRIES) throw err.reason
        await new Promise((resolve) => setTimeout(resolve, breaks * 1000))
      } else throw err
    }
  }
}

// Streams one reply, so that a long one can take its time as long as text keeps coming in
async function receive(client: ClaudeClient, params: Anthropic.MessageStreamParams): Promise<Anthropic.Message> {
  // Why the request was ended from this side; the SDK would report it as something else
  let ended: unknown
  let connected = false
  let usage: Anthropic.Usage | undefined
  let timer: NodeJS.Timeout | undefined

  // Runs for every attempt the SDK makes: none after Stop, and none after one that got no answer
  const watchAttempts: Middleware = async (request, next) => {
    if (client.ended) throw (ended = client.ended)
    if (client.shouldStop()) throw (ended = new StoppedError())
    try {
      return await next(request)
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        ended = new Anthropic.APIConnectionTimeoutError()
        // Not an error the SDK would send the request again for
        throw new Error('No answer')
      }
      throw err
    }
  }

  const stream = client.messages.stream(params, { middleware: [watchAttempts] })
  const waitForMore = () => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      ended = new Anthropic.APIConnectionTimeoutError()
      stream.abort()
    }, STALL_TIMEOUT_MS)
  }
  stream.on('connect', () => {
    connected = true
    waitForMore()
  })
  stream.on('streamEvent', (_event, message) => {
    usage = message.usage
    waitForMore()
  })

  try {
    return await stream.finalMessage()
  } catch (err) {
    if (ended) throw ended
    // An error sent halfway through a reply has no HTTP status
    if (connected && err instanceof Anthropic.APIError && err.status === undefined) throw new BrokenOffError(err)
    if (connected && !(err instanceof Anthropic.APIError)) throw new BrokenOffError(new Anthropic.APIConnectionError({ cause: err as Error }))
    throw err
  } finally {
    clearTimeout(timer)
    if (usage) client.usage.record(usage)
  }
}

type PieceOutcome<T, R> = { piece: T; result: R } | { piece: T; error: unknown }

// Reads a document piece by piece, keeping what works. A piece whose reply is too long is split and tried again, and `split`
// decides whether a refused one is; one that fails for another reason is reported and left out. Stop and errors that concern the whole job end it: nothing more is sent
// in this run, `ended` says why, and the pieces that weren't reached carry that error too.
export async function readPieces<T, R>(
  client: ClaudeClient,
  pieces: T[],
  read: (piece: T) => Promise<R>,
  split: (piece: T, error: unknown) => T[],
  onDone: (piece: T) => void
): Promise<{ outcomes: PieceOutcome<T, R>[]; ended?: unknown }> {
  let ended: unknown
  // Failures in a row that are Claude's, not the document's
  let outages = 0

  const readPiece = async (piece: T): Promise<PieceOutcome<T, R>[]> => {
    if (ended) return [{ piece, error: ended }]
    try {
      if (outages >= MAX_OUTAGES) throw new Error('Skipped because Claude kept failing.')
      const result = await read(piece)
      outages = 0
      return [{ piece, result }]
    } catch (error) {
      if (error instanceof WholeDocumentError) throw error
      if (error instanceof StoppedError || isAccountLevelError(error)) {
        client.ended ??= error
        ended = client.ended
        return [{ piece, error: ended }]
      }
      const smaller = isTooLong(error) || error instanceof RefusalError ? split(piece, error) : []
      if (smaller.length > 1) {
        const outcomes: PieceOutcome<T, R>[] = []
        for (const part of smaller) outcomes.push(...(await readPiece(part)))
        return outcomes
      }
      if (isOutage(error)) outages++
      return [{ piece, error }]
    }
  }

  const outcomes = await runPool(pieces, PIECES_AT_ONCE, async (piece) => {
    const result = await readPiece(piece)
    if (!ended) onDone(piece)
    return result
  })
  return { outcomes: outcomes.flat(), ended }
}

// For the note of a result that covers only the pieces read before the job ended. what: "pages" or "parts"
export function describeEnd(ended: unknown, missing: number, total: number, what: string): string {
  return `Only part of the document was read, because ${whyEnded(ended)}: ${missing} of ${total} ${what} are missing here.`
}

function whyEnded(err: unknown): string {
  if (err instanceof StoppedError) return 'the job was stopped'
  if (err instanceof Anthropic.APIConnectionError) return 'the connection to Anthropic was lost'
  if (err instanceof Anthropic.APIError) {
    if (err.type === 'billing_error' || err.status === 402 || /credit balance|billing/i.test(err.message)) return 'your Anthropic account ran out of credit'
    if (err.status === 429 || /usage limit|spend limit/i.test(err.message)) return 'your Anthropic account reached its limit'
  }
  return `Claude couldn't be used any more (${describeClaudeError(err).replace(/\.$/, '')})`
}

// The reply doesn't fit, or the request itself is too big to send
const isTooLong = (err: unknown) => err instanceof CutOffError || (err instanceof Anthropic.APIError && err.status === 413)

// Claude being overloaded, broken or silent
export function isOutage(err: unknown): boolean {
  return err instanceof Anthropic.APIError && (err.status === undefined || err.status >= 500)
}

// Claude sometimes wraps JSON in ```json fences even when told not to
function stripCodeFences(text: string): string {
  return text
    .replace(/^```json\s*/m, '')
    .replace(/^```\s*/m, '')
    .replace(/\s*```$/m, '')
    .trim()
}

// Errors that would fail every remaining request the same way (bad key, no credit, limit reached, no internet)
export function isRequestLevelError(err: unknown): boolean {
  return err instanceof Anthropic.APIConnectionError || (err instanceof Anthropic.APIError && err.status !== undefined && err.status < 500)
}

// The narrower set no other file would get past either: bad key, no credit, spend or rate limit, unknown model, no internet.
// Any other bad request (an image Claude can't read, say) only concerns the file that caused it.
export function isAccountLevelError(err: unknown): boolean {
  if (err instanceof MissingKeyError) return true
  if (!(err instanceof Anthropic.APIError) || err instanceof Anthropic.APIConnectionTimeoutError) return false
  if (err instanceof Anthropic.APIConnectionError || [401, 402, 403, 404, 429].includes(err.status ?? 0)) return true
  return err.status === 400 && /credit balance|billing|usage limit|spend limit/i.test(err.message)
}

// Turns API errors into one readable sentence for the UI
export function describeClaudeError(err: unknown): string {
  if (err instanceof Anthropic.APIConnectionTimeoutError) {
    return "Claude didn't send anything for 2 minutes, so it's probably overloaded. Try again in a few minutes."
  }
  if (err instanceof Anthropic.APIConnectionError) return "Couldn't reach Anthropic. Check your internet connection."
  if (err instanceof Anthropic.APIError) {
    switch (err.type) {
      case 'authentication_error':
        return 'Anthropic rejected your API key. Check CLAUDE_API_KEY in .env.'
      case 'billing_error':
        return 'Your Anthropic account is out of credit. Add some in the Claude Console under Settings → Billing.'
      case 'permission_error':
        return "Your Anthropic API key isn't allowed to use this model."
      case 'not_found_error':
        return "This Claude model isn't available to your API key. Set CLAUDE_MODEL in .env to one that is."
      case 'overloaded_error':
        return 'Claude is overloaded right now. Try again in a few minutes.'
    }
    // Spend limits, rate limits and bad requests come with a clear explanation from the API itself
    const body = err.error as { error?: { message?: string } } | undefined
    return `Anthropic: ${body?.error?.message ?? err.message}`
  }
  return err instanceof Error ? err.message : String(err)
}
