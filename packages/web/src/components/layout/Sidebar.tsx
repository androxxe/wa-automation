import { NavLink } from 'react-router-dom'
import {
  LayoutDashboard,
  Upload,
  Users,
  Megaphone,
  MessageSquareText,
  Settings,
  Bot,
  Flame,
  Download,
  MessageSquarePlus,
  LogOut,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useAuth } from '@/lib/auth'
import RestartButton from './RestartButton'

const nav = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/import', label: 'Import', icon: Upload },
  { to: '/contacts', label: 'Contacts', icon: Users },
  { to: '/campaigns', label: 'Campaigns', icon: Megaphone },
  { to: '/agents',    label: 'Agents',    icon: Bot },
  { to: '/warmer',    label: 'Warmer',    icon: Flame },
  { to: '/responses',      label: 'Responses',      icon: MessageSquareText },
  { to: '/replies/new',     label: 'New Reply',      icon: MessageSquarePlus },
  { to: '/export',         label: 'Export',         icon: Download },
  { to: '/settings',  label: 'Settings',  icon: Settings },
]

export default function Sidebar() {
  const { user, logout } = useAuth()

  return (
    <aside className="w-56 shrink-0 border-r bg-card flex flex-col">
      <div className="px-5 py-4 border-b">
        <h1 className="text-sm font-semibold tracking-tight">AICE Automation</h1>
        <p className="text-xs text-muted-foreground">WhatsApp Campaign Manager</p>
      </div>
      <nav className="flex-1 p-2 space-y-0.5 overflow-y-auto">
        {nav.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors',
                isActive
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
              )
            }
          >
            <Icon className="h-4 w-4 shrink-0" />
            {label}
          </NavLink>
        ))}
      </nav>
      <div className="border-t p-2 space-y-0.5">
        {user?.role === 'ADMIN' && <RestartButton />}
        <div className="px-3 py-2">
          <p className="text-xs font-medium truncate">{user?.name ?? user?.username}</p>
          <p className="text-[11px] text-muted-foreground truncate">
            {user?.username} · {user?.role?.toLowerCase()}
          </p>
        </div>
        <button
          type="button"
          onClick={() => { void logout() }}
          className="w-full flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
        >
          <LogOut className="h-4 w-4 shrink-0" />
          Logout
        </button>
      </div>
    </aside>
  )
}
