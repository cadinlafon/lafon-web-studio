import * as D from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import * as React from 'react'
import { cn } from '@/lib/utils'
import { Button } from './button'

export const Dialog = D.Root
export const DialogTrigger = D.Trigger
export const DialogClose = D.Close

export function DialogContent({ className, children, title, description, wide }: { className?: string; children: React.ReactNode; title: string; description?: React.ReactNode; wide?: boolean }) {
  return (
    <D.Portal>
      <D.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] data-[state=open]:animate-in" />
      <D.Content
        className={cn(
          'fixed left-1/2 top-1/2 z-50 flex max-h-[90vh] w-[calc(100vw-32px)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-xl border border-border bg-panel shadow-2xl',
          wide ? 'max-w-3xl' : 'max-w-lg',
          className,
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
          <div>
            <D.Title className="text-[15px] font-semibold">{title}</D.Title>
            {description ? <D.Description className="mt-1 text-sm text-muted">{description}</D.Description> : <D.Description className="sr-only">{title}</D.Description>}
          </div>
          <D.Close asChild>
            <Button variant="ghost" size="icon-sm" aria-label="Close">
              <X />
            </Button>
          </D.Close>
        </div>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
      </D.Content>
    </D.Portal>
  )
}

export function DialogFooter({ children }: { children: React.ReactNode }) {
  return <div className="-mx-5 -mb-4 mt-5 flex justify-end gap-2 border-t border-border px-5 py-3">{children}</div>
}

/** Promise-based confirmation dialog. */
type ConfirmOpts = { title: string; description?: React.ReactNode; confirmLabel?: string; danger?: boolean; requireText?: string }
let openConfirm: ((o: ConfirmOpts) => Promise<boolean>) | null = null
export function confirm(o: ConfirmOpts): Promise<boolean> {
  return openConfirm ? openConfirm(o) : Promise.resolve(window.confirm(o.title))
}

export function ConfirmHost() {
  const [state, setState] = React.useState<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null)
  const [typed, setTyped] = React.useState('')
  React.useEffect(() => {
    openConfirm = (o) =>
      new Promise((resolve) => {
        setTyped('')
        setState({ ...o, resolve })
      })
    return () => {
      openConfirm = null
    }
  }, [])
  const close = (v: boolean) => {
    state?.resolve(v)
    setState(null)
  }
  return (
    <Dialog open={!!state} onOpenChange={(o) => !o && close(false)}>
      {state && (
        <DialogContent title={state.title} description={state.description}>
          {state.requireText && (
            <div className="flex flex-col gap-2">
              <p className="text-sm text-muted">
                Type <span className="font-mono text-foreground">{state.requireText}</span> to confirm.
              </p>
              <input autoFocus className="h-9 rounded-lg border border-border bg-panel-2 px-3 text-sm" value={typed} onChange={(e) => setTyped(e.target.value)} />
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => close(false)}>
              Cancel
            </Button>
            <Button variant={state.danger ? 'danger' : 'default'} disabled={!!state.requireText && typed !== state.requireText} onClick={() => close(true)}>
              {state.confirmLabel || 'Confirm'}
            </Button>
          </DialogFooter>
        </DialogContent>
      )}
    </Dialog>
  )
}
