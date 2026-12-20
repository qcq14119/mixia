import OptionPicker from './OptionPicker'
import { api } from '../api'

interface Props {
  value: string
  statuses: string[]
  onChange: (value: string) => void
  onCreated?: (status: string) => void
  compact?: boolean
}

export default function StatusPicker(props: Props) {
  return (
    <OptionPicker
      {...props}
      options={props.statuses}
      placeholder="未设置"
      addPlaceholder="输入新状态"
      onCreate={async (name) => {
        const result = await api.createStatus(name)
        return result.status
      }}
      onCreated={props.onCreated}
      successMessage="状态已添加"
      errorMessage="添加状态失败"
    />
  )
}
