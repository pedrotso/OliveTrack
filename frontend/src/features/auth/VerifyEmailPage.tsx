import { useState } from 'react'
import { apiRequest } from '../../api/client'
import { Button, ButtonLink } from '../../components/ui/Button'
import { Field } from '../../components/ui/Field'
import { InlineAlert } from '../../components/ui/InlineAlert'
import { TextInput } from '../../components/ui/TextInput'
import { AuthScreen } from './AuthScreen'
import { useLinkToken } from './linkToken'
import { useSubmit } from './useSubmit'

export default function VerifyEmailPage() {
  const token = useLinkToken()
  const [password, setPassword] = useState('')
  const [done, setDone] = useState(false)
  const { pending, error, submit } = useSubmit(async () => {
    await apiRequest('/auth/verify-email', { method: 'POST', body: JSON.stringify({ token, password }) })
    setDone(true)
  })

  return (
    <AuthScreen title="Verify your email" error={error}>
      {done ? (
        <>
          <InlineAlert tone="ok" role="status" title="Email verified">Your workspace is ready.</InlineAlert>
          <ButtonLink to="/login" size="lg">Sign in</ButtonLink>
        </>
      ) : !token ? (
        <InlineAlert tone="warn">This link is incomplete. Open the link from your email again.</InlineAlert>
      ) : (
        <form className="flex flex-col gap-4" onSubmit={submit}>
          <p className="text-stone-700">Enter the password you chose when you registered.</p>
          <Field label="Password" required>
            <TextInput type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </Field>
          <Button type="submit" size="lg" loading={pending}>Verify email</Button>
        </form>
      )}
    </AuthScreen>
  )
}
