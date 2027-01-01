import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { apiRequest, setSessionToken } from '../../api/client'
import { Button } from '../../components/ui/Button'
import { Field } from '../../components/ui/Field'
import { InlineAlert } from '../../components/ui/InlineAlert'
import { TextInput } from '../../components/ui/TextInput'
import { useApiAuth } from '../../data/ApiAuthProvider'
import { AuthScreen } from './AuthScreen'
import { useLinkToken } from './linkToken'
import { useSubmit } from './useSubmit'

export default function AcceptInvitationPage() {
  const token = useLinkToken()
  const { hash } = useLocation()
  const { status } = useApiAuth()
  const signedIn = status === 'authenticated'
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [done, setDone] = useState(false)
  const { pending, error, submit } = useSubmit(async () => {
    // A signed-in user accepts with their session; a new user also creates the account.
    const result = await apiRequest<{ sessionToken?: string }>('/workspace/invitations/accept', {
      method: 'POST',
      body: JSON.stringify(signedIn ? { token } : { token, name: name.trim(), password }),
    })
    if (result.sessionToken) setSessionToken(result.sessionToken)
    setDone(true)
  })

  return (
    <AuthScreen title="Accept your invitation" error={error}>
      {done ? (
        <>
          <InlineAlert tone="ok" role="status" title="Invitation accepted">You now have access to the workspace.</InlineAlert>
          {/* Full reload so the session is read again with the new membership. */}
          <Button size="lg" onClick={() => window.location.assign('/app')}>Open workspace</Button>
        </>
      ) : !token ? (
        <InlineAlert tone="warn">This link is incomplete. Open the link from your email again.</InlineAlert>
      ) : (
        <form className="flex flex-col gap-4" onSubmit={submit}>
          {!signedIn && (
            <>
              <Field label="Your name" required>
                <TextInput autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required />
              </Field>
              <Field label="Password" hint="At least 10 characters." required>
                <TextInput type="password" autoComplete="new-password" minLength={10} value={password} onChange={(e) => setPassword(e.target.value)} required />
              </Field>
            </>
          )}
          <Button type="submit" size="lg" loading={pending} disabled={status === 'checking'}>Accept invitation</Button>
          {!signedIn && (
            <p className="text-stone-700">
              Already have an account?{' '}
              <Link to="/login" state={{ from: `/accept-invitation${hash}` }} className="font-semibold text-lime-900 underline">Sign in first</Link>
            </p>
          )}
        </form>
      )}
    </AuthScreen>
  )
}
