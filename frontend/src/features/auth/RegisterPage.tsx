import { useState, type ChangeEvent } from 'react'
import { Link } from 'react-router-dom'
import { apiRequest } from '../../api/client'
import { Button } from '../../components/ui/Button'
import { Field } from '../../components/ui/Field'
import { InlineAlert } from '../../components/ui/InlineAlert'
import { TextInput } from '../../components/ui/TextInput'
import { AuthScreen } from './AuthScreen'
import { useSubmit } from './useSubmit'

export default function RegisterPage() {
  const [form, setForm] = useState(() => ({
    name: '',
    email: '',
    password: '',
    workspaceName: '',
    businessTimezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  }))
  const [done, setDone] = useState(false)
  const { pending, error, submit } = useSubmit(async () => {
    await apiRequest('/auth/register', { method: 'POST', body: JSON.stringify(form) })
    setDone(true)
  })
  const bind = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (event: ChangeEvent<HTMLInputElement>) => setForm((current) => ({ ...current, [key]: event.target.value })),
    required: true,
  })

  return (
    <AuthScreen title="Create your account" error={error}>
      {done ? (
        <InlineAlert tone="ok" role="status" title="Check your email">
          Open the link we sent to finish creating your account.
        </InlineAlert>
      ) : (
        <form className="flex flex-col gap-4" onSubmit={submit}>
          <Field label="Your name" required>
            <TextInput autoComplete="name" maxLength={160} {...bind('name')} />
          </Field>
          <Field label="Email" required>
            <TextInput type="email" autoComplete="email" maxLength={254} {...bind('email')} />
          </Field>
          <Field label="Password" hint="At least 10 characters." required>
            <TextInput type="password" autoComplete="new-password" minLength={10} maxLength={128} {...bind('password')} />
          </Field>
          <Field label="Workspace name" hint="For example, the name of your farm." required>
            <TextInput autoComplete="organization" maxLength={160} {...bind('workspaceName')} />
          </Field>
          <Field label="Time zone" required>
            <TextInput {...bind('businessTimezone')} />
          </Field>
          <Button type="submit" size="lg" loading={pending}>Create account</Button>
          <p className="text-stone-700">
            Already have an account? <Link to="/login" className="font-semibold text-lime-900 underline">Sign in</Link>
          </p>
        </form>
      )}
    </AuthScreen>
  )
}
