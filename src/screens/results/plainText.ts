import { doc, text } from './doc'

// The text is Markdown and is shown and downloaded as it is; this is only what other places need of it
export const plainText = (data: Record<string, unknown>) => doc({ title: text(data.title) }, [['Text', { type: 'prose', text: text(data.text) }]])
