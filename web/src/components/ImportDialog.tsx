import { useEffect, useRef, useState } from 'react'
import { api } from '../api'
import {
  IMPORT_FIELDS,
  type CustomImportFormat,
  type ImportField,
  type ParsedRow,
  type Platform,
  type Project,
} from '../types'
import { useToast } from '../Toast'
import { dateValueToMs, normalizeDateInput } from '../utils'
import SourcePicker from './SourcePicker'
import StatusPicker from './StatusPicker'

interface Props {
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

type EditableField = Exclude<ImportField, 'ignore'>
type ConfigField = ImportField | ''

interface EditableRow {
  enabled: boolean
  line: number
  account: string
  password: string
  recovery_email: string
  totp_secret: string
  phone: string
  backup_codes: string
  note: string
  status: string
  source: string
  expires_at: string
  segments: number
}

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

const AUTO_FIELDS: EditableField[] = ['account', 'password', 'recovery_email', 'totp_secret', 'phone']

function toEditable(rows: ParsedRow[]): EditableRow[] {
  return rows.map((r) => ({
    enabled: r.valid,
    line: r.line,
    account: r.account ?? '',
    password: r.password ?? '',
    recovery_email: r.recovery_email ?? '',
    totp_secret: r.totp_secret ?? '',
    phone: r.phone ?? '',
    backup_codes: r.backup_codes ?? '',
    note: r.note ?? '',
    status: r.status ?? '',
    source: r.source ?? '',
    expires_at: r.expires_at ?? '',
    segments: r.segments,
  }))
}

function getRowValue(row: EditableRow, field: ImportField): string {
  if (field === 'ignore') return ''
  return row[field]
}

export default function ImportDialog({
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
  const [rows, setRows] = useState<EditableRow[]>([])
  const [targetPlatform, setTargetPlatform] = useState<number | ''>(defaultPlatformId ?? '')
  const [defaultStatus, setDefaultStatus] = useState('')
  const [defaultSource, setDefaultSource] = useState('')
  const [formatMode, setFormatMode] = useState<'auto' | 'custom'>('auto')
  const [separator, setSeparator] = useState('---')
  const [fieldOrder, setFieldOrder] = useState<ConfigField[]>(['account', 'password', 'totp_secret'])
  const [busy, setBusy] = useState(false)
  const [dragOver, setDragOver] = useState(false)

  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setTargetPlatform(defaultPlatformId ?? '')
  }, [defaultPlatformId])

  function validateCustomFormat(): CustomImportFormat | null {
    const cleanSeparator = separator.trim()
    if (!cleanSeparator) {
      toast.error('请输入字段分隔符')
      return null
    }
    if (!fieldOrder.includes('account')) {
      toast.error('自定义格式必须包含账号字段')
      return null
    }
    const seen = new Set<EditableField>()
    for (const field of fieldOrder) {
      if (field === '') {
        toast.error('请先为新增列选择字段')
        return null
      }
      if (field === 'ignore') continue
      if (seen.has(field)) {
        toast.error(`字段“${FIELD_LABELS[field]}”不能重复映射`)
        return null
      }
      seen.add(field)
    }
    return {
      separator: cleanSeparator,
      fields: fieldOrder as ImportField[],
    }
  }

  async function preview() {
    if (!text.trim()) {
      toast.error('请先粘贴或拖入文本')
      return
    }
    const format = formatMode === 'custom' ? validateCustomFormat() : undefined
    if (formatMode === 'custom' && !format) return
    setBusy(true)
    try {
      const r = await api.importPreview(text, format ?? undefined)
      setRows(toEditable(r.rows))
      setStep('preview')
      if (r.invalidCount > 0) {
        toast.info(`解析 ${r.total} 行，其中 ${r.invalidCount} 行需检查`)
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '解析失败')
    } finally {
      setBusy(false)
    }
  }

  function readFiles(files: FileList | null) {
    if (!files || files.length === 0) return
    const readers = Array.from(files).map(
      (f) =>
        new Promise<string>((resolve) => {
          const reader = new FileReader()
          reader.onload = () => resolve(String(reader.result ?? ''))
          reader.onerror = () => resolve('')
          reader.readAsText(f)
        }),
    )
    Promise.all(readers).then((texts) => {
      setText((prev) => [prev, ...texts].filter(Boolean).join('\n'))
    })
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault()
    setDragOver(false)
    readFiles(e.dataTransfer.files)
  }

  function setRow(i: number, patch: Partial<EditableRow>) {
    setRows((list) => list.map((r, idx) => (idx === i ? { ...r, ...patch } : r)))
  }

  function setRowField(i: number, field: ImportField, value: string) {
    if (field === 'ignore') return
    setRow(i, { [field]: value } as Partial<EditableRow>)
  }

  async function commit() {
    if (!targetPlatform) {
      toast.error('请选择导入的目标平台')
      return
    }
    const picked = rows.filter((r) => r.enabled && r.account.trim())
    if (picked.length === 0) {
      toast.error('没有可导入的行（需至少有账号且勾选）')
      return
    }
    const converted = []
    for (const row of picked) {
      const rawDate = row.expires_at.trim()
      const normalizedDate = normalizeDateInput(rawDate)
      if (rawDate && normalizedDate === null) {
        toast.error(`第 ${row.line} 行到期日期无效，请使用 YYYY-MM-DD`)
        return
      }
      converted.push({
        account: row.account.trim() || null,
        password: row.password.trim() || null,
        recovery_email: row.recovery_email.trim() || null,
        totp_secret: row.totp_secret.trim() || null,
        phone: row.phone.trim() || null,
        backup_codes: row.backup_codes.trim() || null,
        note: row.note.trim() || null,
        status: row.status.trim() || null,
        source: row.source.trim() || null,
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
      toast.success(`已导入 ${r.inserted} 个账号`)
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
  const enabledCount = rows.filter((r) => r.enabled && r.account.trim()).length
  const displayFields: EditableField[] =
    formatMode === 'custom'
      ? fieldOrder.filter((field): field is EditableField => field !== '' && field !== 'ignore')
      : AUTO_FIELDS
  const separatorLabel = separator === '\\t' ? '制表符' : separator || '分隔符'
  const customExample = fieldOrder
    .map((field) => {
      if (field === '') return '请选择字段'
      if (field === 'ignore') return '其他列'
      if (field === 'account') return '用户名'
      if (field === 'password') return '密码'
      if (field === 'totp_secret') return '2FA'
      return FIELD_LABELS[field]
    })
    .join(separator === '\\t' ? '\\t' : separator)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
      <div className="importPanel flex max-h-[90vh] w-full max-w-5xl flex-col rounded-2xl bg-white shadow-xl">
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
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            ✕
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-5 py-3">
          <div className="flex items-center gap-2">
            <span className="text-sm text-slate-500">目标平台</span>

            <>
              <select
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

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {step === 'input' ? (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium text-slate-700">解析方式</span>
                <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                  <button
                    type="button"
                    onClick={() => setFormatMode('auto')}
                    className={`rounded-md px-3 py-1.5 text-sm ${
                      formatMode === 'auto'
                        ? 'bg-white font-medium text-slate-900 shadow-sm'
                        : 'text-slate-500'
                    }`}
                  >
                    自动识别
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormatMode('custom')}
                    className={`rounded-md px-3 py-1.5 text-sm ${
                      formatMode === 'custom'
                        ? 'bg-white font-medium text-slate-900 shadow-sm'
                        : 'text-slate-500'
                    }`}
                  >
                    自定义格式
                  </button>
                </div>
              </div>

              {formatMode === 'custom' && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="flex items-center gap-2 text-sm text-slate-600">
                      分隔符
                      <input
                        value={separator}
                        onChange={(e) => setSeparator(e.target.value)}
                        placeholder="例如 ---、|、\\t"
                        className={`${inputCls} w-36 bg-white font-mono`}
                      />
                    </label>
                    <span className="text-xs text-slate-400">当前：{separatorLabel}</span>
                    <button
                      type="button"
                      onClick={() => setFieldOrder((list) => [...list, ''])}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-sm text-slate-600 hover:bg-slate-100"
                    >
                      + 添加列
                    </button>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {fieldOrder.map((field, index) => (
                      <div
                        key={`${index}-${field}`}
                        className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1"
                      >
                        <span className="px-1 text-xs text-slate-400">第 {index + 1} 列</span>
                        <select
                          value={field}
                          onChange={(e) => {
                            const next = e.target.value as ConfigField
                            setFieldOrder((list) => list.map((item, i) => (i === index ? next : item)))
                          }}
                          className="rounded-md border border-slate-200 px-2 py-1 text-sm outline-none focus:border-slate-900"
                        >
                          <option value="">请选择字段</option>
                          {IMPORT_FIELDS.map((option) => (
                            <option key={option} value={option}>
                              {FIELD_LABELS[option]}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            setFieldOrder((list) =>
                              list.length > 1 ? list.filter((_, i) => i !== index) : list,
                            )
                          }
                          disabled={fieldOrder.length <= 1}
                          className="rounded-md px-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                          title="删除此列"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                  <p className="mt-2 text-xs text-slate-500">
                    示例：
                    <code className="rounded bg-white px-1 font-mono">
                      {customExample || '请配置字段'}
                    </code>
                    <span className="ml-2 text-slate-400">账号字段必填，其他列可忽略。</span>
                  </p>
                </div>
              )}

              <p className="text-sm text-slate-500">
                每行一条。
                {formatMode === 'auto' ? (
                  <>
                    自动识别旧格式，例如{' '}
                    <code className="rounded bg-slate-100 px-1 font-mono text-xs">
                      账号----密码----辅助邮箱----2FA密钥
                    </code>
                  </>
                ) : (
                  <>按照上方列顺序，用“{separatorLabel}”分隔字段。</>
                )}
              </p>
              <div
                onDragOver={(e) => {
                  e.preventDefault()
                  setDragOver(true)
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={onDrop}
                className={
                  'rounded-xl border-2 border-dashed p-1 transition ' +
                  (dragOver ? 'border-slate-900 bg-slate-50' : 'border-slate-200')
                }
              >
                <textarea
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="粘贴文本，或把 .txt 文件拖到这里…"
                  rows={12}
                  className="w-full resize-none rounded-lg px-3 py-2 font-mono text-sm outline-none"
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
                >
                  选择 .txt 文件
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".txt,text/plain"
                  multiple
                  className="hidden"
                  onChange={(e) => readFiles(e.target.files)}
                />
                <span className="text-xs text-slate-400">支持拖拽或多选文件，内容会追加到上方</span>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs text-slate-400">
                    <th className="w-10 px-1 py-2"></th>
                    {displayFields.map((field) => (
                      <th key={field} className="min-w-40 px-2 py-2">
                        {FIELD_LABELS[field]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, index) => (
                    <tr
                      key={`${row.line}-${index}`}
                      className={'border-b border-slate-100 ' + (row.enabled ? '' : 'opacity-40')}
                    >
                      <td className="px-1 py-1 text-center align-top">
                        <input
                          type="checkbox"
                          checked={row.enabled}
                          onChange={(e) => setRow(index, { enabled: e.target.checked })}
                          className="mt-2 h-4 w-4 cursor-pointer rounded border-slate-300"
                        />
                      </td>
                      {displayFields.map((field) => (
                        <td key={field} className="px-1 py-1 align-top">
                          <input
                            value={getRowValue(row, field)}
                            onChange={(e) => setRowField(index, field, e.target.value)}
                            className={`w-full ${inputCls} ${field === 'password' || field === 'totp_secret' ? 'font-mono' : ''}`}
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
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
            <span />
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
                disabled={busy || !text.trim()}
                className="rounded-lg bg-slate-900 px-5 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {busy ? '解析中…' : '解析预览'}
              </button>
            ) : (
              <button
                type="button"
                onClick={commit}
                disabled={busy || enabledCount === 0 || !targetPlatform}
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
