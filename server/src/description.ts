// Omitted by older clients. Null or a blank string explicitly clears the field.
export function validDescription(value: unknown): value is string | null | undefined {
  return value == null || (typeof value === 'string' && value.length <= 2000)
}
