import { useState } from 'react'
import { apiRequest } from '../../api/client'
import { Button, ButtonLink } from '../../components/ui/Button'
import { Field } from '../../components/ui/Field'
import { InlineAlert } from '../../components/ui/InlineAlert'
import { TextInput } from '../../components/ui/TextInput'
import { AuthScreen } from './AuthScreen'
import { useLinkToken } from './linkToken'
import { useSubmit } from './useSubmit'

/** With a token it sets the new password; without one it asks for the email to send a link to. */
export default function ResetPasswordPage() {
  const token = useLinkToken()
  const [value, setValue] = useState('')
  const [done, setDone] = useState(false)
  const { pending, error, submit } = useSubmit(async () => {
    await apiRequest(token ? '/auth/password-reset/confirm' : '/auth/password-reset/request', {
      method: 'POST',
      body: JSON.stringify(token ? { token, newPassword: value } : { email: value.trim() }),
    })
    setDone(true)
  })

  return (
    <AuthScreen title="Reset your password" error={error}>
      {done ? (
        <>
          <InlineAlert tone="ok" role="status" title={token ? 'Password changed' : 'Check your email'}>
            {token ? 'Sign in with your new password.' : 'If an account uses that address, we sent it a reset link.'}
          </InlineAlert>
          <ButtonLink to="/login" size="lg">Sign in</ButtonLink>
        </>
      ) : (
        <form className="flex flex-col gap-4" onSubmit={submit}>
          <Field label={token ? 'New password' : 'Email'} hint={token ? 'At least 10 characters.' : undefined} required>
            <TextInput
              key={token ? 'password' : 'email'}
              type={token ? 'password' : 'email'}
              autoComplete={token ? 'new-password' : 'username'}
              minLength={token ? 10 : undefined}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              required
            />
          </Field>
          <Button type="submit" size="lg" loading={pending}>{token ? 'Change password' : 'Send reset link'}</Button>
        </form>
      )}
    </AuthScreen>
  )
}
