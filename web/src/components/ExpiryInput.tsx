import { normalizeDateInput } from '../utils'

interface Props {
  id: string
  value: string
  onChange: (value: string) => void
  invalid?: boolean
  onInvalid: () => void
}

export default function ExpiryInput({ id, value, onChange, invalid, onInvalid }: Props) {
  const normalized = normalizeDateInput(value)
  return (
    <div className="flex gap-2">
      <input
        id={id}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => {
          if (normalized === null) onInvalid()
          else if (normalized !== value) onChange(normalized)
        }}
        placeholder="YYYY-MM-DD"
        inputMode="numeric"
        aria-invalid={!!invalid}
        className={`h-10 min-w-0 flex-1 rounded-lg border px-3 py-0 text-sm outline-none ${
          invalid ? 'border-rose-400 focus:border-rose-500' : 'border-slate-300 focus:border-slate-900'
        }`}
      />
      <input
        type="date"
        value={normalized ?? ''}
        onChange={(e) => onChange(e.target.value)}
        onClick={(e) => e.currentTarget.showPicker?.()}
        className="relative h-10 w-20 shrink-0 cursor-pointer appearance-none rounded-lg border border-slate-300 bg-white px-0 py-0 text-transparent outline-none focus:border-slate-900 [color-scheme:light] [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:left-1/2 [&::-webkit-calendar-picker-indicator]:top-1/2 [&::-webkit-calendar-picker-indicator]:h-5 [&::-webkit-calendar-picker-indicator]:w-5 [&::-webkit-calendar-picker-indicator]:-translate-x-1/2 [&::-webkit-calendar-picker-indicator]:-translate-y-1/2 [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-100 [&::-webkit-datetime-edit]:opacity-0"
        aria-label="选择到期时间"
        title="点击选择日期"
      />
    </div>
  )
}
