import {
  BookOpen, Monitor, UserRound, Box, Folder, Server, Cloud, Database, Code2, Terminal,
  Mail, Globe2, Bot, Rocket, Shield, Network, type LucideIcon,
} from 'lucide-react'
import type { Project } from '../types'
import { Brand, Icon } from './ui'

// The first five entries are the original project icons, in saved slot order.
export const projectIcons: [string, string, LucideIcon][] = [
  ['book', '书本', BookOpen],
  ['monitor', '显示器', Monitor],
  ['user', '人物', UserRound],
  ['box', '方块', Box],
  ['folder', '文件夹', Folder],
  ['server', '服务器', Server],
  ['cloud', '云服务', Cloud],
  ['database', '数据库', Database],
  ['code', '代码', Code2],
  ['terminal', '终端', Terminal],
  ['mail', '邮件', Mail],
  ['globe', '网站', Globe2],
  ['bot', '机器人', Bot],
  ['rocket', '火箭', Rocket],
  ['shield', '盾牌', Shield],
  ['network', '网络', Network],
]

export function projectGlyph(slot: number, avatar?: string | null) {
  if (avatar && avatar !== 'auto') return projectIcons.find(([id]) => avatar === 'icon:' + id)
  return projectIcons[slot] ?? projectIcons[4]
}

export function ProjectAvatar({ project, size }: {
  project: Pick<Project, 'name' | 'avatar' | 'icon_slot'>
  size: number
}) {
  const glyph = projectGlyph(project.icon_slot, project.avatar)
  if (!glyph) return <Brand p={{ name: project.name }} override={project.avatar ?? 'initial'} size={size} />
  return size < 27 ? (
    <Icon i={glyph[2]} size={size} />
  ) : (
    <span className="brand projectGlyph" aria-hidden="true" style={{ fontSize: size }}>
      <Icon i={glyph[2]} />
    </span>
  )
}
