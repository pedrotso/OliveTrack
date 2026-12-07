/** Stable client-generated identifier for records created on the device (UC-07, FR-034). */
export function newId(): string {
  return crypto.randomUUID()
}
