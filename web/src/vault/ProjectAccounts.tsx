import { useState } from 'react'
import { Link2, Plus, Search, X } from 'lucide-react'
import { Btn, Brand, Icon, Modal } from './ui'
import type { Account, Platform, Project } from '../types'

type Props = {
  project: Project
  projects: Map<number, Project>
  accounts: Account[]
  platforms: Map<number, Platform>
  busy: boolean
  close: () => void
  create: () => void
  submit: (ids: number[]) => void
}

export function ProjectAccounts({
  project,
  projects,
  accounts,
  platforms,
  busy,
  close,
  create,
  submit,
}: Props) {
  const [query, setQuery] = useState('')
  const [platform, setPlatform] = useState(0)
  const [chosen, choose] = useState<number[]>([])
  const term = query.trim().toLowerCase()
  const available = accounts.filter(
    (a) => !a.project_ids.includes(project.id) && platforms.has(a.platform_id),
  )
  const names = (a: Account) => a.project_ids.map((id) => projects.get(id)?.name).join('、')
  const matches = available.filter(
    (a) =>
      (!platform || a.platform_id === platform) &&
      [platforms.get(a.platform_id)?.name, a.account, a.purpose, a.note, names(a)]
        .join(' ')
        .toLowerCase()
        .includes(term),
  )
  return (
    <Modal
      title="关联已有账号"
      close={() => !busy && close()}
      actions={
        <>
          <small>已选 {chosen.length} 个</small>
          <span className="spacer" />
          <Btn onClick={close} disabled={busy}>
            取消
          </Btn>
          <Btn cls="primary" i={Link2} onClick={() => submit(chosen)} disabled={busy || !chosen.length}>
            确认关联
          </Btn>
        </>
      }
    >
      <div className="projectAccounts">
        <p>关联到「{project.name}」。已有的其他项目关联会保留。</p>
        <div className="accountFilters">
          <select
            aria-label="筛选平台"
            value={platform}
            onChange={(e) => setPlatform(Number(e.target.value))}
          >
            <option value={0}>全部平台</option>
            {[...platforms.values()].map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <div className="searchbox">
            <Icon i={Search} size={16} />
            <input
              type="search"
              data-focus=""
              value={query}
              aria-label="搜索可关联账号"
              placeholder="搜索账号、用途或备注"
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && <Btn i={X} label="清空搜索" onClick={() => setQuery('')} />}
          </div>
        </div>
        <div className="scroll accountMatches">
          {matches.map((a) => {
            const pl = platforms.get(a.platform_id)!
            return (
              <label key={a.id}>
                <Brand p={pl} size={32} />
                <span className="text">
                  <strong>
                    {pl.name} <span className="purpose">{a.purpose}</span>
                  </strong>
                  <small>{a.account || '未填写账号'}</small>
                  {!!a.project_ids.length && <small title={names(a)}>已关联 · {names(a)}</small>}
                </span>
                <input
                  type="checkbox"
                  disabled={busy}
                  checked={chosen.includes(a.id)}
                  onChange={(e) =>
                    choose(e.target.checked ? [...chosen, a.id] : chosen.filter((id) => id !== a.id))
                  }
                />
              </label>
            )
          })}
          {!matches.length && (
            <p>{term ? '没有匹配的账号' : '暂无可添加的账号，已关联的账号不会重复列出。'}</p>
          )}
        </div>
        <Btn i={Plus} cls="createLinked" onClick={create} disabled={busy}>
          新增平台账号
        </Btn>
      </div>
    </Modal>
  )
}
