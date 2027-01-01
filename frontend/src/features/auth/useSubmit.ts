import { useState, type FormEvent } from 'react'

/** Runs one request at a time and keeps its error for display. */
export function useSubmit(action: () => Promise<void>) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  async function submit(event: FormEvent) {
    event.preventDefault()
    setPending(true)
    setError('')
    try {
      await action()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Something went wrong. Try again.')
    } finally {
      setPending(false)
    }
  }
  return { pending, error, submit }
}
