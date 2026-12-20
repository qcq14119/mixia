import { useState } from 'react'
import {
  ChevronDown,
  ChevronUp,
  ChevronRight,
  Folder,
  Pencil,
  Search,
  X,
  ArrowUpRight,
} from 'lucide-react'
import type { Project, Service } from '../types'
import { Btn, Icon, Modal, Visit, webAddress } from './ui'

const matches = (s: Service, q: string) => (s.label + ' ' + s.url).toLowerCase().includes(q)
type AccessProps = {
  projects: Project[]
  visit: (id: number) => void
  edit: (project: Project) => void
}

function ProjectMenu({ projects, visit, edit, close }: AccessProps & { close: () => void }) {
  const [value, search] = useState('')
  const [expanded, setExpanded] = useState<number[]>([])
  const term = value.trim().toLowerCase()
  const groups = projects
    .map((project) => ({
      project,
      links: project.name.toLowerCase().includes(term)
        ? project.links
        : project.links.filter((s) => matches(s, term)),
    }))
    .filter((row) => row.links.length || row.project.name.toLowerCase().includes(term))
  const compact = groups.length > 1 && !term
  return (
    <Modal title={projects.length > 1 ? '关联项目' : '项目服务'} close={close}>
      <div className="projectMenu">
        <div className="searchbox">
          <Icon i={Search} size={16} />
          <input
            type="search"
            data-focus=""
            value={value}
            onChange={(e) => search(e.target.value)}
            aria-label="查找项目服务"
            placeholder="搜索项目、服务或地址"
          />
          {value && <Btn i={X} label="清空搜索" onClick={() => search('')} />}
        </div>
        <div className="scroll linkResults">
          {groups.map(({ project, links }) => (
            <div key={project.id} className="linkGroup">
              <div className="between">
                <button
                  className="openProject"
                  title={'进入' + project.name}
                  onClick={() => visit(project.id)}
                >
                  <Icon i={Folder} size={16} />
                  <strong className="truncate">{project.name}</strong>
                  <small>{links.length} 个服务</small>
                  <Icon i={ChevronRight} size={15} />
                </button>
                <Btn
                  i={Pencil}
                  label={'编辑' + project.name + '网址'}
                  size={15}
                  onClick={() => edit(project)}
                />
              </div>
              {(compact && !expanded.includes(project.id) ? links.slice(0, 2) : links).map((link) => {
                const href = webAddress(link.url)
                return (
                  href && (
                    <a
                      className="quickSite"
                      key={link.index}
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      referrerPolicy="no-referrer"
                      title={link.label + ' · ' + href}
                    >
                      <span className="text">
                        <strong>{link.label}</strong>
                        <small>{href.replace(/^https?:\/\//, '').replace(/\/$/, '')}</small>
                      </span>
                      <Icon i={ArrowUpRight} size={16} />
                    </a>
                  )
                )
              })}
              {compact && links.length > 2 && (
                <button
                  className="showServices"
                  aria-expanded={expanded.includes(project.id)}
                  onClick={() =>
                    setExpanded(
                      expanded.includes(project.id)
                        ? expanded.filter((id) => id !== project.id)
                        : [...expanded, project.id],
                    )
                  }
                >
                  <Icon i={expanded.includes(project.id) ? ChevronUp : ChevronDown} size={14} />
                  {expanded.includes(project.id)
                    ? '收起服务'
                    : '展开其余 ' + (links.length - 2) + ' 个服务'}
                </button>
              )}
            </div>
          ))}
          {!groups.length && <p className="muted">没有匹配的项目或服务</p>}
        </div>
      </div>
    </Modal>
  )
}

export function ProjectAccess({ projects, visit, edit }: AccessProps) {
  const [show, setShow] = useState(false)
  if (!projects.length) return null
  const title = projects.length === 1 ? projects[0].name : projects.length + ' 个关联项目'
  const total = projects.reduce((sum, p) => sum + p.links.length, 0)
  return (
    <>
      <button className="accountProjects" onClick={() => setShow(true)} aria-haspopup="dialog">
        <Icon i={Folder} size={16} />
        <strong className="truncate">{title}</strong>
        <span>{total} 个服务</span>
        <Icon i={ChevronRight} size={16} />
      </button>
      {show && (
        <ProjectMenu projects={projects} visit={visit} edit={edit} close={() => setShow(false)} />
      )}
    </>
  )
}

export function QuickLinks({
  project,
  query,
  open,
  edit,
}: {
  project: Project
  query: string
  open: () => void
  edit: () => void
}) {
  const [show, setShow] = useState(false)
  const links = project.links
  const ordered = query
    ? [...links.filter((l) => matches(l, query)), ...links.filter((l) => !matches(l, query))]
    : links
  const count = links.length
  if (!count) return null
  return (
    <>
      <div className="quickLinks">
        {ordered.slice(0, 2).map((link) => (
          <Visit key={link.index} label={link.label} url={link.url} />
        ))}
        <button
          className={'extraLinks' + (count === 2 ? ' narrowOnly' : count === 1 ? ' phoneOnly' : '')}
          aria-haspopup="dialog"
          aria-label={'查看' + project.name + '的全部 ' + count + ' 个服务'}
          title={'全部 ' + count + ' 个服务'}
          onClick={() => setShow(true)}
        >
          <span>+{Math.max(count - 2, 0)}</span>
          <span>+{count - 1}</span>
          <span>服务</span>
        </button>
      </div>
      {show && (
        <ProjectMenu projects={[project]} visit={open} edit={edit} close={() => setShow(false)} />
      )}
    </>
  )
}
