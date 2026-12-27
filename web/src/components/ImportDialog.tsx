import './import.css'
import { FileUp, RotateCcw, X } from 'lucide-react'
import {
  alternative,
  changeColumn,
  inspectText,
  mapCells,
  type Column,
  type SeparatorMode,
} from '../importTable'
import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api'
import { IMPORT_FIELDS, type ImportField, type Platform, type Project } from '../types'
import { useToast } from '../Toast'
import { dateValueToMs, normalizeDateInput } from '../utils'
import SourcePicker from './SourcePicker'
import StatusPicker from './StatusPicker'

interface Props {
  accounts: import('../types').Account[]
  projects: Project[]
  defaultProjectId: number | null
  platforms: Platform[]
  onNewPlatform: (created: (id: number) => void) => void
  defaultPlatformId: number | null
  statuses: string[]
  sources: string[]
  onClose: () => void
  onImported: () => void
  onSourcesChanged?: () => void
  onStatusesChanged?: () => void
}

const PAGE_SIZE = 50

const FIELD_LABELS: Record<ImportField, string> = {
  account: '账号 / 用户名',
  password: '密码',
  recovery_email: '辅助邮箱',
  totp_secret: '2FA 密钥',
  phone: '手机号',
  backup_codes: '备用验证码',
  note: '备注',
  status: '状态',
  source: '来源',
  expires_at: '到期日期',
  ignore: '忽略此列',
}

export default function ImportDialog({
  accounts,
  platforms,
  onNewPlatform,
  defaultPlatformId,
  projects,
  defaultProjectId,
  statuses,
  sources,
  onClose,
  onImported,
  onSourcesChanged,
  onStatusesChanged,
}: Props) {
  const [project, setProject] = useState(defaultProjectId)
  const toast = useToast()
  const [step, setStep] = useState<'input' | 'preview'>('input')
  const [text, setText] = useState('')
  const [targetPlatform, setTargetPlatform] = useState<number | ''>(defaultPlatformId ?? '')
  const [defaultStatus, setDefaultStatus] = useState('')
  const [defaultSource, setDefaultSource] = useState('')
  const [mode, setMode] = useState<SeparatorMode>('auto')
  const [custom, setCustom] = useState('')
  const [mapping, setMapping] = useState<{ separator: string; fields: Column[] } | null>(null)
  const [edits, setEdits] = useState<Record<number, string[]>>({})
  const [checks, setChecks] = useState<Record<number, boolean>>({})
  const [page, setPage] = useState(0)
  const [reading, setReading] = useState(false)
  const table = useMemo(() => inspectText(text, mode, custom), [text, mode, custom])
  const { rows, separator, error } = table
  const columns =
    mapping?.separator === separator && mapping.fields.length === table.fields.length
      ? mapping.fields
      : null
  const fields = columns ?? table.fields
  const accountIndex = fields.indexOf('account')
  const passwordIndex = fields.indexOf('password')
  const missing = fields.indexOf('')
  const problem = !rows.length
    ? ''
    : accountIndex < 0
      ? '请选择一列作为账号。'
      : missing >= 0
        ? '请指定第 ' + (missing + 1) + ' 列的用途，或选择「忽略此列」。'
        : ''
  const label = !separator ? '单列' : separator === '\t' ? 'Tab' : separator === ' ' ? '空格' : separator
  const warnings = rows.filter((r) => r.warning)
  function wanted(index: number) {
    const row = rows[index]
    const cells = edits[index] ?? row.cells
    return (
      checks[index] ??
      (!row.warning &&
        !!cells[accountIndex]?.trim() &&
        (passwordIndex < 0 || !!cells[passwordIndex]?.trim()))
    )
  }
  const known = new Set(accounts.filter(a => a.platform_id === targetPlatform).map(a => a.account?.trim()))
  const seen = new Map<string, number>()
  const reasons = rows.map((row, index) => {
    const name = (edits[index] ?? row.cells)[accountIndex]?.trim()
    if (!name || step !== 'preview') return ''
    if (known.has(name)) return '平台已有'
    if (seen.has(name)) return '同第 ' + seen.get(name) + ' 行'
    if (wanted(index)) seen.set(name, row.line)
    return ''
  })
  function selected(index: number) {
    return !reasons[index] && wanted(index)
  }
  const skipped = reasons.filter(Boolean).length
  const enabledCount = seen.size
  function resetTable(keepMapping = false) {
    if (!keepMapping) setMapping(null)
    setEdits({})
    setChecks({})
    setPage(0)
  }
  function preview() {
    if (!rows.length || reading) return
    setPage(0)
    setStep('preview')
  }
  const start = step === 'preview' ? page * PAGE_SIZE : 0
  const slice = rows.slice(start, step === 'preview' ? start + PAGE_SIZE : 2)

  const [busy, setBusy] = useState(false)
  const [dragOver, setDragOver] = useState(false)

  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setTargetPlatform(defaultPlatformId ?? '')
  }, [defaultPlatformId])

  async function readFiles(files: FileList | null) {
    if (!files?.length || reading) return
    setReading(true)
    try {
      const texts = await Promise.all(Array.from(files, (f) => f.text()))
      setText((prev) => [prev, ...texts].filter(Boolean).join('\n'))
      resetTable(true)
    } catch {
      toast.error('文件读取失败，请重新选择')
    } finally {
      setReading(false)
    }
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault()
    setDragOver(false)
    readFiles(e.dataTransfer.files)
  }

  async function commit() {
    if (!targetPlatform) {
      toast.error('请选择导入的目标平台')
      return
    }
    if (problem || busy) return
    if (!enabledCount) {
      toast.error('没有可导入的行（需至少有账号且勾选）')
      return
    }
    const converted = []
    for (const [index, sourceRow] of rows.entries()) {
      if (!selected(index)) continue
      let row
      try {
        row = mapCells(edits[index] ?? sourceRow.cells, fields)
      } catch (error) {
        toast.error(
          '第 ' + sourceRow.line + ' 行' + (error instanceof Error ? error.message : '列映射失败'),
        )
        return
      }
      if (!row.account) continue
      const rawDate = row.expires_at ?? ''
      const normalizedDate = normalizeDateInput(rawDate)
      if (rawDate && normalizedDate === null) {
        toast.error(`第 ${sourceRow.line} 行到期日期无效，请使用 YYYY-MM-DD`)
        return
      }
      converted.push({
        account: row.account || null,
        password: row.password || null,
        recovery_email: row.recovery_email || null,
        totp_secret: row.totp_secret || null,
        phone: row.phone || null,
        backup_codes: row.backup_codes || null,
        note: row.note || null,
        status: row.status || null,
        source: row.source || null,
        expires_at: dateValueToMs(normalizedDate ?? ''),
      })
    }
    setBusy(true)
    try {
      const r = await api.importCommit({
        project_id: project,
        platform_id: Number(targetPlatform),
        rows: converted,
        defaultStatus: defaultStatus.trim() || null,
        defaultSource: defaultSource.trim() || null,
      })
      toast.success(`已导入 ${r.inserted} 个账号` + (r.skipped ? `，另跳过 ${r.skipped} 个重复账号` : ''))
      onImported()
      onClose()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '导入失败')
    } finally {
      setBusy(false)
    }
  }

  const inputCls =
    'rounded-lg border border-slate-300 px-2 py-1 text-sm outline-none focus:border-slate-900'
  return (
    <div className="importOverlay fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
      <div className="importPanel flex max-h-[90vh] w-full max-w-4xl flex-col rounded-2xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-900">
            导入账号
            {step === 'preview' && (
              <span className="ml-2 text-sm font-normal text-slate-400">
                共 {rows.length} 行，将导入 {enabledCount} 个
              </span>
            )}
          </h2>
          <button
            type="button"
            aria-label="关闭导入"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X size={18} aria-label="关闭导入" />
          </button>
        </div>

        <div className="importDefaults border-b border-slate-100 px-5 py-3">
          <div className="flex items-center gap-2">
            <span className="shrink-0 text-sm text-slate-500">目标平台</span>

            <>
              <select
                aria-label="目标平台"
                value={targetPlatform}
                onChange={(e) => setTargetPlatform(e.target.value ? Number(e.target.value) : '')}
                className={inputCls}
              >
                <option value="">选择平台…</option>
                {platforms.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => onNewPlatform((id) => setTargetPlatform(id))}
                className="rounded-lg border border-slate-300 px-2 py-1 text-sm text-slate-600 hover:bg-slate-100"
              >
                + 新建
              </button>
            </>
          </div>

          <div className="flex min-w-[min(16rem,100%)] flex-1 items-center gap-2">
            <label className="flex w-full items-center gap-2 text-sm text-slate-500">
              所属项目
              <select
                className="min-w-0 flex-1 rounded-lg border px-2 py-1"
                value={project ?? ''}
                onChange={(e) => setProject(Number(e.target.value) || null)}
              >
                <option value="">不关联项目</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="flex min-w-[min(16rem,100%)] flex-1 items-center gap-2">
            <span className="shrink-0 text-sm text-slate-500">默认状态</span>
            <StatusPicker
              value={defaultStatus}
              statuses={statuses}
              onChange={setDefaultStatus}
              onCreated={onStatusesChanged}
              compact
            />
          </div>

          <div className="flex min-w-[min(16rem,100%)] flex-1 items-center gap-2">
            <span className="shrink-0 text-sm text-slate-500">默认来源</span>
            <SourcePicker
              value={defaultSource}
              sources={sources}
              onChange={setDefaultSource}
              onCreated={onSourcesChanged}
              compact
            />
          </div>
        </div>

        <div className="importBody flex-1 overflow-y-auto px-5 py-4">
          {step === 'input' && (
            <>
              <div className="importBar">
                <strong>账号文本</strong>
                <span>每行一个账号，支持拖入 TXT</span>
                <button type="button" disabled={reading} onClick={() => fileRef.current?.click()}>
                  <FileUp size={15} />
                  {reading ? '读取中…' : '选择文件'}
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".txt,text/plain"
                  multiple
                  hidden
                  onChange={(e) => {
                    void readFiles(e.target.files)
                    e.target.value = ''
                  }}
                />
              </div>
              <textarea
                className={'importText' + (dragOver ? ' dragging' : '')}
                spellCheck={false}
                autoComplete="off"
                aria-label="账号文本"
                rows={5}
                placeholder={
                  '粘贴账号或拖入文件，自动识别分隔符和列数\n例如  账号----密码----辅助邮箱----2FA 密钥'
                }
                value={text}
                onChange={(e) => {
                  const next = e.target.value
                  resetTable(!!text.trim() && next.startsWith(text))
                  setText(next)
                }}
                onDragOver={(e) => {
                  e.preventDefault()
                  setDragOver(true)
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={onDrop}
              />
              {!!Object.keys(edits).length && (
                <p className="importWarning">修改原文或分隔符会重新拆分，并清除预览中的修改。</p>
              )}
            </>
          )}
          <div className="importBar splitBar">
            {step === 'input' ? (
              <>
                <label>
                  分隔符
                  <select
                    aria-label="分隔符"
                    value={mode}
                    onChange={(e) => {
                      setMode(e.target.value as SeparatorMode)
                      resetTable()
                    }}
                  >
                    <option value="auto">自动识别</option>
                    <option value="custom">自定义</option>
                  </select>
                </label>
                {mode === 'custom' && (
                  <input
                    aria-label="自定义分隔符"
                    placeholder="输入分隔符或 \t"
                    value={custom}
                    maxLength={64}
                    onChange={(e) => {
                      setCustom(e.target.value)
                      resetTable()
                    }}
                  />
                )}
              </>
            ) : (
              <strong>核对账号</strong>
            )}
            {!!rows.length && (
              <span className="splitResult" role="status">
                {mode === 'auto' ? '识别为 ' : ''}
                <code>{label}</code>
                {separator.length > 1 && <span>（{[...separator].length} 个字符）</span>}
                <span>
                  {rows.length} 行 · {fields.length} 列
                </span>
              </span>
            )}
          </div>
          {error && (
            <p className="importWarning" role="alert">
              {error}
            </p>
          )}
          {mode === 'auto' && rows.length > 0 && alternative(separator) && step === 'input' && (
            <p className="importWarning">
              若两个分隔符之间留有空列，可
              <button
                onClick={() => {
                  setCustom(alternative(separator))
                  setMode('custom')
                  resetTable()
                }}
              >
                改用 {alternative(separator)}
              </button>
            </p>
          )}
          {!!rows.length && (
            <>
              <div className="importBar mappingBar">
                <strong>列映射</strong>
                <span>
                  {step === 'input'
                    ? '点击表头可修改字段，最多预览两行'
                    : '改表头可调整字段，单元格可直接修改'}
                </span>
                {columns && (
                  <button type="button" onClick={() => setMapping(null)}>
                    <RotateCcw size={14} />
                    恢复识别
                  </button>
                )}
              </div>
              {fields.includes('emailOrKey') && (
                <p className="importHint">同一列中有辅助邮箱和 2FA 密钥，将按每行内容分别归类。</p>
              )}
              {step === 'preview' && !targetPlatform && (
                <p className="importWarning">请在上方选择目标平台。</p>
              )}
              {skipped > 0 && (
                <p className="importHint" role="status">跳过 {skipped} 行重复账号，仅核对当前平台。同批重复时，取消勾选前一行即可选用下一行。</p>
              )}
              {step === 'preview' && !problem && !enabledCount && skipped !== rows.length && (
                <p className="importWarning">请勾选要导入的行并填写账号。密码为空时需手动勾选。</p>
              )}
              {problem && (
                <p className="importWarning" role="status">
                  {problem}
                </p>
              )}
              {!!warnings.length && (
                <p className="importWarning">
                  第{' '}
                  {warnings
                    .slice(0, 4)
                    .map((r) => r.line)
                    .join('、')}
                  {warnings.length > 4 ? ' 等 ' + warnings.length + ' 行' : ' 行'}需核对，默认不勾选。
                  {warnings[0].warning}。
                </p>
              )}
              <p className="importScrollHint">左右滑动查看各列，点表头更改字段。</p>
              <div className="importGrid" key={step + page}>
                <table>
                  <thead>
                    <tr>
                      <th>行号</th>
                      {fields.map((field, j) => (
                        <th key={j}>
                          <select
                            aria-label={'第 ' + (j + 1) + ' 列'}
                            className={!field ? 'unmapped' : ''}
                            value={field}
                            onChange={(e) =>
                              setMapping({
                                separator,
                                fields: changeColumn(fields, j, e.target.value as Column),
                              })
                            }
                          >
                            <option value="">选择字段…</option>
                            {field === 'emailOrKey' && <option value="emailOrKey">邮箱或 2FA</option>}
                            {IMPORT_FIELDS.map((key) => (
                              <option key={key} value={key}>
                                {FIELD_LABELS[key]}
                              </option>
                            ))}
                          </select>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {slice.map((row, i) => {
                      const index = start + i
                      const cells = edits[index] ?? row.cells
                      return (
                        <tr key={row.line} className={row.warning ? 'reviewRow' : ''}>
                          <td title={row.warning}>
                            <label>
                              {step === 'preview' && (
                                <input
                                  aria-label={'选择第 ' + row.line + ' 行'}
                                  type="checkbox"
                                  disabled={!!reasons[index]}
                                  checked={selected(index)}
                                  onChange={(e) => setChecks({ ...checks, [index]: e.target.checked })}
                                />
                              )}
                              {row.line}
                              {row.warning ? ' !' : ''}
                            </label>
                            {reasons[index] && <small className="skipReason">{reasons[index]}</small>}
                          </td>
                          {fields.map((field, j) => {
                            return (
                              <td key={j} className={field === 'ignore' ? 'opacity-50' : ''}>
                                <textarea
                                  rows={1}
                                  aria-label={'第 ' + row.line + ' 行第 ' + (j + 1) + ' 列'}
                                  autoCapitalize="off"
                                  autoCorrect="off"
                                  value={cells[j] ?? ''}
                                  placeholder="—"
                                  autoComplete="off"
                                  spellCheck={false}
                                  readOnly={step === 'input' || field === 'ignore'}
                                  onChange={(e) => {
                                    const next = cells.slice()
                                    next[j] = e.target.value.replace(/[\r\n]/g, '')
                                    setEdits({ ...edits, [index]: next })
                                  }}
                                />
                              </td>
                            )
                          })}
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              {step === 'preview' && rows.length > PAGE_SIZE && (
                <div className="importBar pages">
                  <button disabled={!page} onClick={() => setPage(page - 1)}>
                    上一页
                  </button>
                  {page + 1} / {Math.ceil(rows.length / PAGE_SIZE)}
                  <button disabled={start + PAGE_SIZE >= rows.length} onClick={() => setPage(page + 1)}>
                    下一页
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex justify-between gap-2 border-t border-slate-200 px-5 py-4">
          {step === 'preview' ? (
            <button
              type="button"
              onClick={() => setStep('input')}
              className="rounded-lg px-4 py-2 text-sm text-slate-600 hover:bg-slate-100"
            >
              ← 返回编辑文本
            </button>
          ) : (
            <span className="importHint">
              {text.trim() ? '确认导入后才会写入账号库' : '粘贴后可直接调整列名'}
            </span>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-4 py-2 text-sm text-slate-600 hover:bg-slate-100"
            >
              取消
            </button>
            {step === 'input' ? (
              <button
                type="button"
                onClick={preview}
                disabled={busy || reading || !rows.length}
                className="rounded-lg bg-slate-900 px-5 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
              >
                核对账号
              </button>
            ) : (
              <button
                type="button"
                onClick={commit}
                disabled={busy || enabledCount === 0 || !targetPlatform || !!problem}
                className="rounded-lg bg-slate-900 px-5 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {busy ? '导入中…' : `导入 ${enabledCount} 个账号`}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
