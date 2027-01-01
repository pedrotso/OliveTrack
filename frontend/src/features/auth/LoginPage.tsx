import { useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useApiAuth } from '../../data/ApiAuthProvider'
import { Button } from '../../components/ui/Button'
import { Field } from '../../components/ui/Field'
import { InlineAlert } from '../../components/ui/InlineAlert'
import { TextInput } from '../../components/ui/TextInput'

export default function LoginPage() {
  const { status, signIn } = useApiAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  useEffect(() => {
    if (status === 'authenticated') navigate('/app', { replace: true })
  }, [status, navigate])

  if (status === 'authenticated') return null

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPending(true)
    setError('')
    try {
      await signIn({ email: email.trim(), password })
      const destination = (location.state as { from?: string } | null)?.from ?? '/app'
      navigate(destination, { replace: true })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Sign-in failed. Check your details and try again.')
    } finally {
      setPending(false)
    }
  }

  return (
    <section className="w-full max-w-md">
      <h1 className="text-3xl font-semibold tracking-tight text-stone-950">Sign in</h1>
      <p className="mt-2 text-stone-700">Use your OliveTrack account to open your workspace.</p>
      <form className="mt-6 flex flex-col gap-4" onSubmit={submit}>
        {error && <InlineAlert tone="err" role="alert" title="Couldn't sign in">{error}</InlineAlert>}
        <Field label="Email" required>
          <TextInput type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required />
        </Field>
        <Field label="Password" required>
          <TextInput type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
        </Field>
        <Button type="submit" size="lg" loading={pending} disabled={pending || status === 'checking'}>
          Sign in
        </Button>
      </form>
      <Link to="/register" className="mt-5 mr-5 inline-flex font-semibold text-lime-900 underline">Create account</Link>
      <Link to="/reset-password" className="mt-5 mr-5 inline-flex font-semibold text-lime-900 underline">Forgot password?</Link>
      <Link to="/" className="mt-5 inline-flex font-semibold text-lime-900 underline">Back to home</Link>
    </section>
  )
}
