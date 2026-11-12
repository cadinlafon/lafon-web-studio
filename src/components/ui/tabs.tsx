import * as T from '@radix-ui/react-tabs'
import * as React from 'react'
import { cn } from '@/lib/utils'

export const Tabs = T.Root
export function TabsList({ className, ...p }: T.TabsListProps) {
  return <T.List className={cn('inline-flex items-center gap-1 rounded-lg border border-border bg-panel p-1', className)} {...p} />
}
export function TabsTrigger({ className, ...p }: T.TabsTriggerProps) {
  return <T.Trigger className={cn('rounded-md px-3 py-1.5 text-[13px] font-medium text-muted transition-colors data-[state=active]:bg-elevated data-[state=active]:text-foreground cursor-pointer', className)} {...p} />
}
export function TabsContent({ className, ...p }: T.TabsContentProps & { children?: React.ReactNode }) {
  return <T.Content className={cn('mt-4 outline-none', className)} {...p} />
}
