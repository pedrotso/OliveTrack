import { useLocation } from 'react-router-dom'

/** Email links carry their token in the URL fragment (#token=...), which never reaches server logs. */
export function useLinkToken(): string | null {
  const { hash } = useLocation()
  return new URLSearchParams(hash.slice(1)).get('token')
}
