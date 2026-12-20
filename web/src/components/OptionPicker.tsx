import { useMemo, useState } from 'react'
import { useToast } from '../Toast'

interface Props {
  value: string
  options: string[]
  onChange: (value: string) => void
  onCreated?: (value: string) => void
  onCreate: (name: string) => Promise<string>
  placeholder: string
  addPlaceholder: string
  successMessage: string
  errorMessage: string
  compact?: boolean
}

export default function OptionPicker({
  value,
  options,
  onChange,
  onCreated,
  onCreate,
  placeholder,
  addPlaceholder,
  successMessage,
  errorMessage,
  compact = false,
}: Props) {
  const toast = useToast()
  const [adding, setAdding] = useState(false)
  const [newValue, setNewValue] = useState('')
  const [busy, setBusy] = useState(false)
  const available = useMemo(() => {
    const list = options.slice()
    if (value && !list.includes(value)) list.push(value)
    return list
  }, [options, value])
  const controlCls = compact
    ? 'rounded-lg border border-slate-300 px-2 py-1 text-sm outline-none focus:border-slate-900'
    : 'h-10 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900'

  async function create() {
    const name = newValue.trim()
    if (!name) return
    setBusy(true)
    try {
      const created = await onCreate(name)
      onChange(created)
      onCreated?.(created)
      setNewValue('')
      setAdding(false)
      toast.success(successMessage)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : errorMessage)
    } finally {
      setBusy(false)
    }
  }

  if (adding) {
    return (
      <div className="flex min-w-0 gap-2">
        <input
          value={newValue}
          onChange={(event) => setNewValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              create()
            }
            if (event.key === 'Escape') {
              setAdding(false)
              setNewValue('')
            }
          }}
          placeholder={addPlaceholder}
          autoFocus
          className={`${controlCls} min-w-0 flex-1`}
        />
        <button
          type="button"
          onClick={create}
          disabled={busy || !newValue.trim()}
          className="shrink-0 rounded-lg bg-slate-900 px-3 text-sm text-white hover:bg-slate-800 disabled:opacity-50"
        >
          {busy ? '添加中' : '添加'}
        </button>
        <button
          type="button"
          onClick={() => {
            setAdding(false)
            setNewValue('')
          }}
          className="shrink-0 rounded-lg px-2 text-sm text-slate-500 hover:bg-slate-100"
        >
          取消
        </button>
      </div>
    )
  }

  return (
    <div className="flex min-w-0 gap-2">
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={`${controlCls} min-w-0 flex-1 bg-white`}
      >
        <option value="">{placeholder}</option>
        {available.map((item) => (
          <option key={item} value={item}>
            {item}
          </option>
        ))}
      </select>
      <button
        type="button"
        onClick={() => setAdding(true)}
        className={`shrink-0 rounded-lg border border-slate-300 text-sm text-slate-600 hover:bg-slate-100 ${
          compact ? 'px-3' : 'h-10 w-20 px-0'
        }`}
      >
        新增
      </button>
    </div>
  )
}
