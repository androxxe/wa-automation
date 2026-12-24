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
  X,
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

interface SidebarProps {
  mobileOpen: boolean
  onClose: () => void
}

export default function Sidebar({ mobileOpen, onClose }: SidebarProps) {
  const { user, logout } = useAuth()

  return (
    <>
      {mobileOpen && (
        <button
          type="button"
          aria-label="Close navigation"
          className="fixed inset-0 z-40 bg-black/40 md:hidden"
          onClick={onClose}
        />
      )}
      <aside
        id="app-sidebar"
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-64 max-w-[85vw] shrink-0 flex-col border-r bg-card transition-transform duration-200 md:static md:z-auto md:w-56 md:max-w-none md:translate-x-0 md:visible md:transition-none',
          mobileOpen ? 'translate-x-0 visible' : '-translate-x-full invisible',
        )}
      >
        <div className="flex items-start justify-between gap-2 border-b px-5 py-4">
          <div className="min-w-0">
            <h1 className="text-sm font-semibold tracking-tight">AICE Automation</h1>
            <p className="text-xs text-muted-foreground">WhatsApp Campaign Manager</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation"
            className="-mr-1 -mt-1 rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-accent-foreground md:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <nav className="flex-1 overflow-y-auto p-2 space-y-0.5">
          {nav.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={onClose}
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
          {user?.role === 'ADMIN' && <RestartButton onActivate={onClose} />}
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
    </>
  )
}
