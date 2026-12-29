export const DEFAULT_DECIMAL_SCALE = 10

const DECIMAL_PATTERN = /^(-)?(?:0|[1-9]\d*)(?:\.(\d+))?$/

function pow10(exp: number): bigint {
  return 10n ** BigInt(exp)
}

export function normaliseDecimalInput(value: string | number): string {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new Error(`Invalid finite number: ${String(value)}`)
    }
    const str = String(value)
    if (!str.includes('e') && !str.includes('E')) {
      return str === '-0' ? '0' : str
    }
    // Convert scientific notation without losing fractional digits
    const [mantissa, expPart] = str.toLowerCase().split('e')
    const exp = Number(expPart)
    const negative = mantissa.startsWith('-')
    const unsigned = negative ? mantissa.slice(1) : mantissa
    const [intPart, fracPart = ''] = unsigned.split('.')
    const digits = `${intPart}${fracPart}`
    const decimalPos = intPart.length + exp
    let result: string
    if (decimalPos <= 0) {
      result = `0.${'0'.repeat(-decimalPos)}${digits}`
    } else if (decimalPos >= digits.length) {
      result = `${digits}${'0'.repeat(decimalPos - digits.length)}`
    } else {
      result = `${digits.slice(0, decimalPos)}.${digits.slice(decimalPos)}`
    }
    return negative ? `-${result}` : result
  }
  return value.trim()
}

export function hasAtMostDecimals(
  value: string | number,
  maxDecimals: number,
): boolean {
  const str = normaliseDecimalInput(value)
  const match = DECIMAL_PATTERN.exec(str)
  if (!match) return false
  const frac = match[2] ?? ''
  const trimmedFrac = frac.replace(/0+$/, '')
  return trimmedFrac.length <= maxDecimals
}

/**
 * Parses a decimal string or finite number into an exact scaled BigInt
 * (default 10 decimal places, matching Prisma Decimal(24, 10)).
 */
export function parseDecimalScaled(
  value: string | number,
  scale = DEFAULT_DECIMAL_SCALE,
): bigint {
  const str = normaliseDecimalInput(value)
  const match = DECIMAL_PATTERN.exec(str)
  if (!match) {
    throw new Error(`Invalid decimal value: '${String(value)}'`)
  }

  const negative = match[1] === '-'
  const [unsignedInt] = (negative ? str.slice(1) : str).split('.')
  const fracRaw = match[2] ?? ''

  let scaledUnsigned: bigint
  if (fracRaw.length <= scale) {
    const paddedFrac = fracRaw.padEnd(scale, '0')
    scaledUnsigned = BigInt(unsignedInt) * pow10(scale) + BigInt(paddedFrac || '0')
  } else {
    const kept = fracRaw.slice(0, scale)
    const nextDigit = Number(fracRaw[scale])
    scaledUnsigned = BigInt(unsignedInt) * pow10(scale) + BigInt(kept || '0')
    if (nextDigit >= 5) {
      scaledUnsigned += 1n
    }
  }

  return negative && scaledUnsigned !== 0n ? -scaledUnsigned : scaledUnsigned
}

/**
 * Rounds a scaled integer half-up (away from zero on ties) from `fromScale` to `toScale`.
 */
export function roundScaledHalfUp(
  scaled: bigint,
  fromScale: number,
  toScale: number,
): bigint {
  if (fromScale === toScale) return scaled
  if (toScale > fromScale) {
    return scaled * pow10(toScale - fromScale)
  }
  const factor = pow10(fromScale - toScale)
  const negative = scaled < 0n
  const abs = negative ? -scaled : scaled
  const rounded = (abs + factor / 2n) / factor
  return negative && rounded !== 0n ? -rounded : rounded
}

export function formatScaledDecimal(
  scaled: bigint,
  scale = DEFAULT_DECIMAL_SCALE,
  options: { fixedDecimals?: number; trimTrailingZeros?: boolean } = {},
): string {
  const { fixedDecimals, trimTrailingZeros = fixedDecimals === undefined } = options
  const targetScale = fixedDecimals ?? scale
  const adjusted = roundScaledHalfUp(scaled, scale, targetScale)

  const negative = adjusted < 0n
  const abs = negative ? -adjusted : adjusted
  if (targetScale === 0) {
    return `${negative && abs !== 0n ? '-' : ''}${abs.toString()}`
  }

  const base = pow10(targetScale)
  const intPart = abs / base
  let fracPart = (abs % base).toString().padStart(targetScale, '0')

  if (trimTrailingZeros && fixedDecimals === undefined) {
    fracPart = fracPart.replace(/0+$/, '')
  }

  const sign = negative && abs !== 0n ? '-' : ''
  return fracPart.length > 0 ? `${sign}${intPart.toString()}.${fracPart}` : `${sign}${intPart.toString()}`
}

export function sumDecimals(
  values: readonly (string | number)[],
  scale = DEFAULT_DECIMAL_SCALE,
  options: { fixedDecimals?: number; trimTrailingZeros?: boolean } = {},
): string {
  let total = 0n
  for (const val of values) {
    total += parseDecimalScaled(val, scale)
  }
  return formatScaledDecimal(total, scale, options)
}

export function centsFromDecimal(value: string | number): bigint {
  return parseDecimalScaled(value, 2)
}

export function decimalFromCents(cents: bigint): string {
  return formatScaledDecimal(cents, 2, { fixedDecimals: 2, trimTrailingZeros: false })
}
