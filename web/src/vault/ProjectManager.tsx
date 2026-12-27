import { useState } from 'react'
import { useFolders, GroupedManager } from './ProjectGroups'
import { Pencil, Plus, Search, X, FolderPlus } from 'lucide-react'
import type { Project } from '../types'
import { ProjectAvatar } from './ProjectAvatar'
import { SortList } from './SortList'
import { Btn, Icon, Modal } from './ui'

export function ProjectManager({
  projects,
  close,
  edit,
  changed,
}: {
  projects: Project[]
  close: () => void
  edit: (p?: Project) => void
  changed: () => Promise<void>
}) {
  const folders = useFolders()
  const [query, set] = useState('')
  const text = query.trim().toLowerCase()
  const items = projects.filter((p) =>
    [p.name, p.description, p.directory, folders.groups.find((g) => g.id === p.group_id)?.name]
      .join(' ')
      .toLowerCase()
      .includes(text),
  )
  return (
    <Modal title="管理项目" close={close}>
      <div className="managePlatforms">
        <div className="between managementTop">
          <div className="searchbox">
            <Icon i={Search} size={16} />
            <input
              type="search"
              aria-label="搜索项目"
              placeholder={folders.groups.length ? '搜索项目、分组、说明或目录' : '搜索项目、说明或目录'}
              value={query}
              onChange={(e) => set(e.target.value)}
            />
            {query && <Btn i={X} label="清空搜索" onClick={() => set('')} />}
          </div>
          <Btn i={FolderPlus} label="新建分组" onClick={() => folders.edit({ type: 'edit' })} />
          <Btn i={Plus} cls="primary" onClick={() => edit()}>
            新建项目
          </Btn>
        </div>
        {folders.groups.length ? (
          <GroupedManager actions={folders} items={items} query={text} render={(p, move) => (
            <>
              <ProjectAvatar project={p} size={36} />
              <button type="button" className="truncate projectSortName" onClick={() => edit(p)}>
                {p.name}
              </button>
              <small>{p.links.length} 个服务</small>
              {move}
              <Btn label={'编辑' + p.name} title="编辑" i={Pencil} size={16} onClick={() => edit(p)} />
            </>
          )} />
        ) : (
          <SortList items={items} kind="projects" changed={changed} disabled={!!text}>
            {(p) => (
              <>
                <ProjectAvatar project={p} size={36} />
                <button type="button" className="truncate projectSortName" onClick={() => edit(p)}>
                  {p.name}
                </button>
                <small>{p.links.length} 个服务</small>
                <Btn label={'编辑' + p.name} title="编辑" i={Pencil} size={16} onClick={() => edit(p)} />
              </>
            )}
          </SortList>
        )}
        <small>
          {text
            ? items.length
              ? '清空搜索后可调整顺序。'
              : '没有匹配的项目。'
            : items.length
              ? folders.groups.length
                ? '长按项目拖入其他分组，或长按分组名称调整顺序。'
                : '长按项目行上下拖动，松开自动保存。'
              : '还没有项目。'}
        </small>
      </div>
    </Modal>
  )
}
