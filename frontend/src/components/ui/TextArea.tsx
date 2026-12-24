import type { ComponentProps } from 'react'
import { controlClasses, useFieldControl } from './fieldControl'

type TextAreaProps = ComponentProps<'textarea'>

/** Multi-line text for notes and reasons; grows vertically only. */
export function TextArea({
  className = '',
  rows = 4,
  id,
  'aria-describedby': describedBy,
  'aria-invalid': ariaInvalid,
  'aria-required': ariaRequired,
  ...rest
}: TextAreaProps) {
  const { invalid, a11y } = useFieldControl({ id, 'aria-describedby': describedBy, 'aria-invalid': ariaInvalid, 'aria-required': ariaRequired })
  return <textarea rows={rows} className={`${controlClasses(invalid)} resize-y py-3 ${className}`} {...a11y} {...rest} />
}
