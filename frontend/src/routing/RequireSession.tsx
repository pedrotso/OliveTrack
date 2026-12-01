import { Link, Outlet } from 'react-router-dom'

export type SessionStatus = 'checking' | 'signed-out' | 'authenticated' | 'unavailable'

const accessMessages = {
  checking: {
    heading: 'Checking access',
    description: 'Please wait while we verify your session.',
  },
  'signed-out': {
    heading: 'Sign-in required',
    description: 'You need an active OliveTrack session to open the workspace.',
  },
  unavailable: {
    heading: 'Workspace access unavailable',
    description: 'We could not verify your session. Return to the home page and try again.',
  },
}

export default function RequireSession({ sessionStatus }: { sessionStatus: SessionStatus }) {
  if (sessionStatus === 'authenticated') return <Outlet />

  const { heading, description } = accessMessages[sessionStatus]

  return (
    <section className="max-w-2xl">
      <h1 className="text-3xl font-semibold tracking-tight text-stone-950">{heading}</h1>
      <p className="mt-3 text-stone-700" role={sessionStatus === 'checking' ? 'status' : undefined}>
        {description}
      </p>
      <Link to="/" className="mt-5 inline-flex rounded-lg bg-lime-900 px-4 py-2.5 font-semibold text-white hover:bg-lime-800">
        Back to home
      </Link>
    </section>
  )
}
