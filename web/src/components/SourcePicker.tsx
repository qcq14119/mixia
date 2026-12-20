import { api } from '../api'
import OptionPicker from './OptionPicker'

interface Props {
  value: string
  sources: string[]
  onChange: (value: string) => void
  onCreated?: (source: string) => void
  compact?: boolean
}

export default function SourcePicker({
  value,
  sources,
  onChange,
  onCreated,
  compact = false,
}: Props) {
  return (
    <OptionPicker
      value={value}
      options={sources}
      onChange={onChange}
      onCreated={onCreated}
      onCreate={async (name) => (await api.createSource(name)).source}
      placeholder="未设置"
      addPlaceholder="输入新来源"
      successMessage="来源已添加"
      errorMessage="添加来源失败"
      compact={compact}
    />
  )
}
