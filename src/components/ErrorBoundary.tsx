import { Component, type ReactNode } from 'react'
import { Button, EmptyState } from './ui'

// A problem in one screen shows a message there instead of blanking the whole window
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="page">
        <EmptyState title="This screen ran into a problem" action={<Button onClick={() => this.setState({ error: null })}>Try again</Button>}>
          Your saved work isn't affected. Try again, or open another screen. Details: {this.state.error.message}
        </EmptyState>
      </div>
    )
  }
}
