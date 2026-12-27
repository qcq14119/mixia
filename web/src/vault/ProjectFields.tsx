import { useState } from 'react'
import { Copy, Eye, EyeOff, Plus, Trash2 } from 'lucide-react'
import type { Project, ProjectField } from '../types'
import { api } from '../api'
import { copyText } from '../utils'
import { useToast } from '../Toast'
import { Btn, Visit, webAddress } from './ui'
import './projectFields.css'

export function prepareFields(rows: ProjectField[]) {
  return rows.flatMap((field, i) => {
    const { type, index } = field
    const name = field.name.trim()
    const value = type === 'secret' ? field.value : field.value?.trim()
    if (!name && !value && index === undefined) return []
    const keep = type === 'secret' && index !== undefined && !value
    if (!name || (!keep && !value?.trim())) throw Error('请补全第 ' + (i + 1) + ' 条自定义信息')
    if (type === 'url' && !webAddress(value)) throw Error('请检查「' + name + '」的网址')
    return [{ name, type, index, value: keep ? undefined : type === 'url' ? webAddress(value) : value }]
  })
}

export function FieldEditor({
  fields,
  change,
}: {
  fields: ProjectField[]
  change: (v: ProjectField[]) => void
}) {
  function patch(i: number, diff: Partial<ProjectField>) {
    change(fields.map((f, j) => (i === j ? { ...f, ...diff } : f)))
  }
  return (
    <div className="customEditor">
      <div className="between">
        <h4>自定义信息</h4>
        <Btn
          i={Plus}
          disabled={fields.length >= 30}
          onClick={() => change([...fields, { name: '', type: 'text' }])}
        >
          添加信息
        </Btn>
      </div>
      {fields.map(({ name, type, value, index }, i) => (
        <div className="customLine" key={i}>
          <input
            aria-label={'信息名称 ' + (i + 1)}
            maxLength={60}
            placeholder="如 公网 IP"
            value={name}
            onChange={(e) => patch(i, { name: e.target.value })}
          />
          <select
            aria-label={'信息类型 ' + (i + 1)}
            value={type}
            onChange={(e) => {
              const next = e.target.value as ProjectField['type']
              if (
                type === 'secret' &&
                !window.confirm('改为普通字段后需要重新填写内容，保存时会替换原敏感内容。继续吗？')
              )
                return
              patch(i, { type: next, value: type === 'secret' ? '' : value, index: undefined })
            }}
          >
            <option value="text">文本</option>
            <option value="url">网址</option>
            <option value="secret">敏感内容</option>
          </select>
          <input
            className="customValue"
            aria-label={'信息内容 ' + (i + 1)}
            maxLength={4096}
            autoComplete="off"
            type={type === 'secret' ? 'password' : 'text'}
            value={value ?? ''}
            placeholder={
              type === 'url'
                ? 'https://example.com'
                : type === 'secret' && index !== undefined
                  ? '留空保留原值'
                  : '输入内容'
            }
            onChange={(e) => patch(i, { value: e.target.value })}
          />
          <Btn
            label={'移除信息 ' + (i + 1)}
            i={Trash2}
            onClick={() => change(fields.filter((_, j) => j !== i))}
          />
        </div>
      ))}
    </div>
  )
}

function Value({ project, field }: { project: Project; field: ProjectField }) {
  const [revealed, show] = useState('')
  const toast = useToast()
  async function useValue(copy: boolean) {
    try {
      const v = field.value ?? (await api.projectSecret(project, field.index!)).value
      if (!copy) return show(v)
      if (await copyText(v)) toast.success('已复制' + field.name)
      else toast.error('复制失败')
    } catch {
      toast.error('读取失败，请刷新后重试')
    }
  }
  return (
    <div className="customItem">
      <span className="truncate" title={field.name}>
        {field.name}
      </span>
      {field.type === 'url' ? (
        <Visit url={field.value} label={field.value!} />
      ) : (
        <b className="truncate" title={field.value || revealed}>
          {field.value || revealed || '••••••••'}
        </b>
      )}
      {field.type === 'secret' && (
        <Btn
          i={revealed ? EyeOff : Eye}
          label={(revealed ? '隐藏' : '显示') + field.name}
          onClick={() => (revealed ? show('') : useValue(false))}
          size={15}
        />
      )}
      <Btn i={Copy} label={'复制' + field.name} onClick={() => useValue(true)} size={15} />
    </div>
  )
}

export function ProjectFields({ project }: { project: Project }) {
  const fields = project.fields ?? []
  const [expanded, expand] = useState(false)
  if (!fields.length) return null
  return (
    <div className="customSection">
      <div className="customGrid">
        {fields.slice(0, expanded ? fields.length : 6).map((field) => (
          <Value key={field.index} field={field} project={project} />
        ))}
      </div>
      {fields.length > 6 && (
        <Btn onClick={() => expand(!expanded)}>
          {expanded ? '收起' : '展开其余 ' + (fields.length - 6) + ' 项'}
        </Btn>
      )}
    </div>
  )
}
