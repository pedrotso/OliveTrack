import type { ComponentProps } from 'react'
import { controlClasses, useFieldControl } from './fieldControl'

type TextInputProps = ComponentProps<'input'>

/** Single-line text input, 52 px high. Inside a <Field> it takes the field's id, description and error. */
export function TextInput({
  className = '',
  type = 'text',
  id,
  'aria-describedby': describedBy,
  'aria-invalid': ariaInvalid,
  'aria-required': ariaRequired,
  ...rest
}: TextInputProps) {
  const { invalid, a11y } = useFieldControl({ id, 'aria-describedby': describedBy, 'aria-invalid': ariaInvalid, 'aria-required': ariaRequired })
  return <input type={type} className={`${controlClasses(invalid)} ${className}`} {...a11y} {...rest} />
}
