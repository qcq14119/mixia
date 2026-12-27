import { ProjectAvatar } from './ProjectAvatar'
import { useState } from 'react'
import {
  ChevronDown,
  ChevronUp,
  ChevronRight,
  Folder,
  FolderOpen,
  Pencil,
  Search,
  X,
  ArrowUpRight,
} from 'lucide-react'
import { useToast } from '../Toast'
import type { Project, Service } from '../types'
import {
  Btn,
  Icon,
  Modal,
  Visit,
  addressCaption,
  directoryPath,
  serviceAddresses,
  triggerDirectoryOpen,
  webAddress,
} from './ui'

type ExpandedEntry = {
  serviceIndex: number
  addrIndex: number
  serviceName: string
  label: string
  url: string
}

function expandEntries(services: Service[]): ExpandedEntry[] {
  return services.flatMap((s) =>
    serviceAddresses(s).map((url, addrIndex) => ({
      serviceIndex: s.index,
      addrIndex,
      serviceName: s.label,
      label: addressCaption(s, addrIndex),
      url,
    })),
  )
}

const matchesEntry = (e: ExpandedEntry, q: string) =>
  (e.serviceName + ' ' + e.label + ' ' + e.url).toLowerCase().includes(q)
type AccessProps = {
  projects: Project[]
  visit: (id: number) => void
  edit: (project: Project) => void
}

function ProjectMenu({ projects, visit, edit, close }: AccessProps & { close: () => void }) {
  const toast = useToast()
  const [value, search] = useState('')
  const [expanded, setExpanded] = useState<number[]>([])
  const [opening, setOpening] = useState<string | null>(null)
  const term = value.trim().toLowerCase()
  const groups = projects
    .map((project) => {
      const all = expandEntries(project.links)
      return {
        project,
        entries: project.name.toLowerCase().includes(term)
          ? all
          : all.filter((e) => matchesEntry(e, term)),
      }
    })
    .filter((row) => row.entries.length || row.project.name.toLowerCase().includes(term))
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
          {groups.map(({ project, entries }) => (
            <div key={project.id} className="linkGroup">
              <div className="between">
                <button
                  className="openProject"
                  title={'进入' + project.name}
                  onClick={() => visit(project.id)}
                >
                  <ProjectAvatar project={project} size={16} />
                  <strong className="truncate">{project.name}</strong>
                  <small>{project.links.length} 个服务</small>
                  <Icon i={ChevronRight} size={15} />
                </button>
                <Btn
                  i={Pencil}
                  label={'编辑' + project.name}
                  title="编辑"
                  size={15}
                  onClick={() => edit(project)}
                />
              </div>
              {(compact && !expanded.includes(project.id) ? entries.slice(0, 2) : entries).map(
                (entry) => {
                  const itemKey = project.id + ':' + entry.serviceIndex + ':' + entry.addrIndex
                  const dir = directoryPath(entry.url)
                  const title = entry.serviceName === entry.label
                    ? entry.label : entry.serviceName + ' · ' + entry.label
                  if (dir) {
                    return (
                      <button
                        type="button"
                        className="quickSite"
                        key={itemKey}
                        disabled={opening === itemKey}
                        title={title + ' · ' + dir}
                        onClick={async () => {
                          if (opening === itemKey) return
                          setOpening(itemKey)
                          try {
                            await triggerDirectoryOpen(
                              project,
                              entry.serviceIndex,
                              dir,
                              toast,
                              entry.addrIndex,
                            )
                          } finally {
                            setOpening(null)
                          }
                        }}
                      >
                        <span className="text">
                          <strong>{title}</strong>
                          <small>{dir}</small>
                        </span>
                        <Icon i={FolderOpen} size={16} />
                      </button>
                    )
                  }
                  const href = webAddress(entry.url)
                  return (
                    href && (
                      <a
                        className="quickSite"
                        key={itemKey}
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        referrerPolicy="no-referrer"
                        title={title + ' · ' + href}
                      >
                        <span className="text">
                          <strong>{title}</strong>
                          <small>{href.replace(/^https?:\/\//, '').replace(/\/$/, '')}</small>
                        </span>
                        <Icon i={ArrowUpRight} size={16} />
                      </a>
                    )
                  )
                },
              )}
              {compact && entries.length > 2 && (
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
                    ? '收起入口'
                    : '展开其余 ' + (entries.length - 2) + ' 个入口'}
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
        {projects.length === 1 ? <ProjectAvatar project={projects[0]} size={16} /> : <Icon i={Folder} size={16} />}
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
  const entries = expandEntries(project.links)
  const ordered = query
    ? [...entries.filter((e) => matchesEntry(e, query)), ...entries.filter((e) => !matchesEntry(e, query))]
    : entries
  const count = entries.length
  if (!count) return null
  return (
    <>
      <div className="quickLinks">
        {ordered.slice(0, 2).map((entry) => (
          <Visit
            key={entry.serviceIndex + ':' + entry.addrIndex}
            project={project}
            index={entry.serviceIndex}
            addrIndex={entry.addrIndex}
            label={entry.label}
            url={entry.url}
          />
        ))}
        <button
          className={'extraLinks' + (count === 2 ? ' narrowOnly' : count === 1 ? ' phoneOnly' : '')}
          aria-haspopup="dialog"
          aria-label={'查看' + project.name + '的全部 ' + count + ' 个入口'}
          title={'全部 ' + count + ' 个入口'}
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
