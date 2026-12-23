import type { ImportField } from './types'

export type Column = ImportField | '' | 'emailOrKey'
export type CellField = Exclude<ImportField, 'ignore'>
export type ImportLine = { line: number; cells: string[]; warning: string }
export type SeparatorMode = 'auto' | 'custom'

// Discover runs from the text itself. Keep the actual length, including adjacent
// empty fields. A single @, dot, hyphen or underscore is usually part of an account.
function repeated(s: string) {
  return s.length > 1 && s === s[0].repeat(s.length)
}
function tokens(raw: string) {
  const found = new Set<string>()
  for (const match of raw.matchAll(/[^\p{L}\p{N}\s]+|\t| {2,}/gu)) {
    const run = match[0]
    if (run === '://' || run === '://[') continue
    // Separate runs from adjacent password punctuation. For a mixed token
    // like "-|-" retain the whole token if it repeats, not just the "|" inside.
    if (run.length <= 32 && (repeated(run) || (run.length >= 2 && !/[.,:;!?]/.test(run)))) found.add(run)
    for (const [part] of run.matchAll(/(.)\1+|[|,;:，；\t#~=^*%$]/gu)) {
      if (part.length <= 32 && part !== '//' && part !== '..') found.add(part)
    }
  }
  return found
}

function strength(s: string) {
  if (s === '\t' || (repeated(s) && s.length >= 3)) return 3
  if (s.length > 1 || s === '|') return 2
  return 1
}

export function detect(lines: string[]) {
  const votes = new Map<string, number>()
  for (const raw of lines) for (const sep of tokens(raw)) votes.set(sep, (votes.get(sep) ?? 0) + 1)
  // Bound the number of full passes even for long, punctuation-heavy inputs.
  const candidates = [...votes.keys()]
    .sort((a, b) => votes.get(b)! - votes.get(a)! || strength(b) - strength(a))
    .slice(0, 24)
  const ranked = candidates
    .map((sep) => {
      const counts = new Map<number, number>()
      let support = 0,
        stable = 0,
        multiple = 0,
        interior = 0,
        partial = 0,
        late = 0
      for (const raw of lines) {
        const cells = raw.split(sep, 65)
        if (cells.length < 2 || !cells[0].trim()) continue
        support++
        // A long punctuation run before the proposed boundary may be the real
        // separator: do not put part of a password into the account column.
        if (/([^\p{L}\p{N}\s])\1{2,}|\t/u.test(cells[0])) late++
        if (cells.slice(1).some((cell) => cell.trim())) interior++
        if (cells.length > 2) multiple++
        if (partialRun(cells, sep)) partial++
        const n = (counts.get(cells.length) ?? 0) + 1
        counts.set(cells.length, n)
        stable = Math.max(stable, n)
      }
      // Complete boundaries outrank a shorter substring. Prefer consistent widths
      // and interior matches over punctuation at the very end of a password.
      const exact = votes.get(sep)!
      const score =
        (support * 5 + stable * 2 + multiple * 3 + interior * 4 + exact * 2 - partial * 14 - late * 7) /
          lines.length +
        strength(sep)
      const compound = sep.length > 1 && !repeated(sep)
      const weak = /^[#~=^*%$]$/.test(sep)
      return { sep, score, support, plausible: !(compound || weak) || multiple > 0 || exact > 1 }
    })
    .filter((c) => c.support && c.plausible)
    .sort((a, b) => b.score - a.score)
  const [best, other] = ranked
  if (!best || best.support * 2 < lines.length || best.score < 5) return ''
  // Strong and weak cues can conflict (e.g. punctuation inside a password).
  if (other && best.score - other.score < 0.5) {
    if (best.sep.includes(other.sep) && !repeated(best.sep)) return best.sep
    if (other.sep.includes(best.sep) && !repeated(other.sep)) return other.sep
    return ''
  }
  return best.sep
}

function partialRun(cells: string[], sep: string) {
  return (
    repeated(sep) &&
    cells.some(
      (cell, i) => (i > 0 && cell.startsWith(sep[0])) || (i < cells.length - 1 && cell.endsWith(sep[0])),
    )
  )
}

// A run of eight dashes could also represent two separators with a missing field.
export function alternative(sep: string) {
  if (!repeated(sep) || sep.length < 6) return ''
  const size = [4, 3, 2].find((n) => sep.length % n === 0)
  return size ? sep.slice(0, size) : ''
}

function classify(value: string): 'recovery_email' | 'totp_secret' | '' {
  if (/^[^\s@]+@[^\s@]+$/.test(value)) return 'recovery_email'
  const key = value.replace(/[\s-]/g, '').replace(/=+$/, '')
  if (!/^[a-z2-7]+$/i.test(key) || !/[a-z]/i.test(key)) return ''
  // Accept short, code-like samples too, without mapping ordinary words and phone numbers.
  if (key.length >= 16 || (key.length >= 10 && /[2-7]/.test(key))) return 'totp_secret'
  return ''
}

function guess(rows: ImportLine[], width: number): Column[] {
  const fields: Column[] = Array(width).fill('')
  if (width) fields[0] = 'account'
  if (width > 1) fields[1] = 'password'
  if (width < 3) return fields
  const samples = rows.filter((row) => !row.warning)
  const source = samples.length ? samples : rows
  const kinds = (i: number) =>
    new Set(
      source
        .map((r) => r.cells[i])
        .filter(Boolean)
        .map(classify),
    )
  const third = kinds(2),
    fourth = kinds(3)
  const infer = (values: Set<ReturnType<typeof classify>>): Column => {
    if (values.has('') || !values.size) return ''
    return values.size === 2 ? 'emailOrKey' : [...values][0]
  }
  fields[2] = infer(third)
  if (width === 3) return fields
  fields[3] = infer(fourth)
  // A blank column can be the missing counterpart in a four-column export.
  if (!third.size && !fourth.size) {
    fields[2] = 'recovery_email'
    fields[3] = 'totp_secret'
  } else if (!third.size) {
    fields[2] =
      fields[3] === 'recovery_email'
        ? 'totp_secret'
        : fields[3] === 'totp_secret'
          ? 'recovery_email'
          : 'ignore'
  } else if (!fourth.size) {
    fields[3] =
      fields[2] === 'totp_secret'
        ? 'recovery_email'
        : fields[2] === 'recovery_email'
          ? 'totp_secret'
          : 'ignore'
  }
  if (fields[2] === 'emailOrKey' || fields[3] === 'emailOrKey') {
    // Resolve mixed order per row only if no row would have two values for the same field.
    if (source.some(({ cells }) => cells[2] && cells[3] && classify(cells[2]) === classify(cells[3]))) {
      fields[2] = fields[3] = ''
    } else if (fields[2] && fields[3] && !fields.includes('ignore')) {
      fields[2] = fields[3] = 'emailOrKey'
    }
  } else if (fields[2] === fields[3] && fields[2]) {
    fields[3] = ''
  }
  return fields
}

export function inspectText(text: string, mode: SeparatorMode, custom: string) {
  const lines = text
    .split(/\r\n?|\n/)
    .map((raw, i) => ({ raw, line: i + 1 }))
    .filter((x) => x.raw.trim())
  const separator = mode === 'auto' ? detect(lines.map((l) => l.raw)) : custom === '\\t' ? '\t' : custom
  const single =
    mode === 'auto' &&
    !separator &&
    lines.every(({ raw }) => /^[\p{L}\p{N}_.+@-]+$/u.test(raw.trim()) && !tokens(raw).size)
  const empty = { rows: [] as ImportLine[], fields: [] as Column[], separator, error: '' }
  if (!lines.length) return empty
  if (!separator && !single)
    return {
      ...empty,
      error:
        mode === 'auto'
          ? '无法确定分隔符，请切换到「自定义」并输入实际分隔符。'
          : '请填写自定义分隔符。',
    }
  if (!single && !lines.some((l) => l.raw.includes(separator)))
    return { ...empty, error: '文本中没有这个分隔符，请重新选择。' }
  const widths = new Map<number, number>()
  let width = 0
  const rows: ImportLine[] = []
  for (const { raw, line } of lines) {
    const parts = single ? [raw] : raw.split(separator, 65)
    const cells = parts.map((s) => s.trim())
    if (cells.length > 64) return { ...empty, error: '拆分后超过 64 列，请检查分隔符。' }
    width = Math.max(width, cells.length)
    widths.set(cells.length, (widths.get(cells.length) ?? 0) + 1)
    // Flag a partial run rather than silently changing the first character of a password.
    const suspect =
      partialRun(parts, separator) ||
      (repeated(separator) && parts.some((part) => part.includes(separator[0].repeat(2))))
    const urlConflict = separator === ':' && raw.includes('://')
    const conflict =
      mode === 'auto' &&
      cells.length === 2 &&
      (/[|\t;；]/.test(cells[0]) || /([^\p{L}\p{N}\s])\1{2,}./u.test(cells[0]))
    const quoted = /^(?:,|;|，|；|\t)$/.test(separator) && raw.includes('"')
    rows.push({
      line,
      cells,
      warning: suspect
        ? '分隔符长度不符'
        : quoted
          ? '含引号，请核对拆分'
          : urlConflict
            ? '网址中也有冒号'
            : conflict
              ? '账号中可能含其他分隔符'
              : '',
    })
  }
  const usual = [...widths.keys()].sort((a, b) => widths.get(b)! - widths.get(a)! || b - a)[0]
  for (const r of rows) {
    if (
      !r.warning &&
      (r.cells.length !== usual || (widths.size > 1 && widths.get(usual)! * 2 <= rows.length))
    )
      r.warning = '列数不一致'
    if (!single && r.cells.length === 1) r.warning = '未找到分隔符'
  }
  return { rows, separator, fields: guess(rows, width), error: '' }
}

export function changeColumn(fields: Column[], index: number, field: Column) {
  const next = fields.slice()
  const old = fields.indexOf(field)
  if (old >= 0 && field && field !== 'ignore') next[old] = fields[index]
  if (field === 'totp_secret' || field === 'recovery_email') {
    next.forEach((item, i) => {
      if (item === 'emailOrKey')
        next[i] =
          fields[index] === 'emailOrKey'
            ? field === 'totp_secret'
              ? 'recovery_email'
              : 'totp_secret'
            : ''
    })
  }
  next[index] = field
  return next
}

export function mapCells(cells: string[], fields: Column[]) {
  const values: Partial<Record<CellField, string>> = {}
  fields.forEach((field, i) => {
    if (!field || field === 'ignore') return
    const value = cells[i]?.trim() ?? ''
    if (!value) return
    const key = field === 'emailOrKey' ? classify(value) : field
    if (!key || values[key] !== undefined)
      throw new Error('邮箱或 2FA 无法区分，请检查内容或手动指定列名')
    values[key] = value
  })
  return values
}
