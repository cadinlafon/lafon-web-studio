import * as DM from '@radix-ui/react-dropdown-menu'
import * as React from 'react'
import { cn } from '@/lib/utils'

export const Dropdown = DM.Root
export const DropdownTrigger = DM.Trigger

export function DropdownContent({ children, align = 'end', className }: { children: React.ReactNode; align?: 'start' | 'end' | 'center'; className?: string }) {
  return (
    <DM.Portal>
      <DM.Content align={align} sideOffset={6} className={cn('z-50 min-w-44 rounded-lg border border-border bg-panel-2 p-1 shadow-xl', className)}>
        {children}
      </DM.Content>
    </DM.Portal>
  )
}

export function DropdownItem({ children, onSelect, danger, disabled, icon }: { children: React.ReactNode; onSelect?: () => void; danger?: boolean; disabled?: boolean; icon?: React.ReactNode }) {
  return (
    <DM.Item
      disabled={disabled}
      onSelect={onSelect}
      className={cn(
        'flex cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1.5 text-[13px] outline-none data-[disabled]:pointer-events-none data-[disabled]:opacity-40 [&_svg]:size-4',
        danger ? 'text-danger data-[highlighted]:bg-danger/10' : 'text-foreground data-[highlighted]:bg-elevated',
      )}
    >
      {icon}
      {children}
    </DM.Item>
  )
}

export function DropdownSeparator() {
  return <DM.Separator className="my-1 h-px bg-border" />
}

export function DropdownLabel({ children }: { children: React.ReactNode }) {
  return <DM.Label className="px-2 py-1 text-[11px] font-medium uppercase tracking-wide text-subtle">{children}</DM.Label>
}
