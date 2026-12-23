import { CalendarClock } from 'lucide-react'
import { formatDate, formatExpiryCountdown, getExpiryState } from '../utils'
import { Icon, cn } from './ui'
import './projectExpiry.css'

export function ProjectDeadline({ value }: { value: number | null }) {
  const expiry = getExpiryState(value)
  if (!expiry) return null
  return (
    <span
      className={cn(
        'projectDeadline',
        expiry.state === 'soon' ? 'wait' : expiry.state === 'expired' ? 'bad' : 'muted',
      )}
    >
      <Icon i={CalendarClock} size={14} />
      <time dateTime={formatDate(value)}>{formatDate(value)}</time>
      <span>{formatExpiryCountdown(value)}</span>
    </span>
  )
}
