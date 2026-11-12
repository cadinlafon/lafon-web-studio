import { Boxes, ChevronsUpDown, Globe, Image, LayoutDashboard, LayoutTemplate, LogOut, Plus, Settings, Users, Monitor, Check } from 'lucide-react'
import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '@/app/auth'
import { Dropdown, DropdownContent, DropdownItem, DropdownLabel, DropdownSeparator, DropdownTrigger } from '@/components/ui/dropdown'
import { cn } from '@/lib/utils'
import { USE_EMULATORS } from '@/lib/firebase'
import { Badge } from '@/components/ui/card'
import { useState } from 'react'
import { CreateWorkspaceDialog } from '@/pages/Onboarding'

const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/websites', label: 'My Websites', icon: Monitor },
  { to: '/templates', label: 'Templates', icon: LayoutTemplate },
  { to: '/assets', label: 'Assets', icon: Image },
  { to: '/domains', label: 'Domains', icon: Globe },
  { to: '/team', label: 'Team', icon: Users },
  { to: '/settings', label: 'Settings', icon: Settings },
]

export function AppShell() {
  const { user, workspace, memberships, workspaces, workspaceId, switchWorkspace, signOut, role } = useAuth()
  const [creating, setCreating] = useState(false)
  return (
    <div className="flex h-full">
      <aside className="flex w-60 shrink-0 flex-col border-r border-border bg-panel max-md:w-16">
        <div className="flex h-14 items-center gap-2.5 border-b border-border px-4">
          <img src="/favicon.svg" alt="" className="h-7 w-7" />
          <div className="leading-tight max-md:hidden">
            <div className="text-[13px] font-semibold">LaFon Page Studio</div>
            {USE_EMULATORS && <div className="text-[10px] text-warning">Local emulators</div>}
          </div>
        </div>
        <div className="p-2">
          <Dropdown>
            <DropdownTrigger asChild>
              <button className="flex w-full items-center gap-2 rounded-lg border border-border bg-panel-2 px-2.5 py-2 text-left hover:bg-elevated cursor-pointer">
                <Boxes className="h-4 w-4 shrink-0 text-muted" />
                <span className="flex-1 truncate text-[13px] font-medium max-md:hidden">{workspace?.name || 'Workspace'}</span>
                <ChevronsUpDown className="h-3.5 w-3.5 text-subtle max-md:hidden" />
              </button>
            </DropdownTrigger>
            <DropdownContent align="start" className="w-56">
              <DropdownLabel>Workspaces</DropdownLabel>
              {memberships.map((m) => (
                <DropdownItem key={m.workspaceId} onSelect={() => switchWorkspace(m.workspaceId)} icon={m.workspaceId === workspaceId ? <Check /> : <span className="w-4" />}>
                  <span className="flex-1 truncate">{workspaces[m.workspaceId]?.name || '…'}</span>
                  <span className="text-[11px] capitalize text-subtle">{m.role}</span>
                </DropdownItem>
              ))}
              <DropdownSeparator />
              <DropdownItem icon={<Plus />} onSelect={() => setCreating(true)}>
                New workspace
              </DropdownItem>
            </DropdownContent>
          </Dropdown>
        </div>
        <nav className="flex flex-1 flex-col gap-0.5 px-2">
          {NAV.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.end}
              className={({ isActive }) =>
                cn('flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors', isActive ? 'bg-elevated text-foreground' : 'text-muted hover:bg-panel-2 hover:text-foreground')
              }
            >
              <n.icon className="h-4 w-4 shrink-0" />
              <span className="max-md:hidden">{n.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-border p-2">
          <Dropdown>
            <DropdownTrigger asChild>
              <button className="flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left hover:bg-panel-2 cursor-pointer">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/20 text-xs font-semibold text-primary">{(user?.displayName || user?.email || '?')[0].toUpperCase()}</div>
                <div className="min-w-0 flex-1 max-md:hidden">
                  <div className="truncate text-[13px] font-medium">{user?.displayName || user?.email}</div>
                  <div className="text-[11px] capitalize text-subtle">{role}</div>
                </div>
              </button>
            </DropdownTrigger>
            <DropdownContent align="start">
              <DropdownLabel>{user?.email}</DropdownLabel>
              <DropdownItem icon={<LogOut />} onSelect={() => signOut()}>
                Sign out
              </DropdownItem>
            </DropdownContent>
          </Dropdown>
        </div>
      </aside>
      <main className="min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-6xl px-8 py-8 max-md:px-4">
          {role === 'viewer' && (
            <div className="mb-4">
              <Badge variant="info">View-only access — ask an admin for editor permissions</Badge>
            </div>
          )}
          <Outlet />
        </div>
      </main>
      <CreateWorkspaceDialog open={creating} onOpenChange={setCreating} />
    </div>
  )
}
