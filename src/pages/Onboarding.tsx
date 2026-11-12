import { Boxes, Mail } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { useAuth } from '@/app/auth'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Field, Input } from '@/components/ui/input'
import { errorMessage } from '@/lib/utils'

export function Onboarding() {
  const { user, invites, acceptInvite, createWorkspace, signOut } = useAuth()
  const [name, setName] = useState(user?.displayName ? `${user.displayName.split(' ')[0]}'s workspace` : 'My workspace')
  const [busy, setBusy] = useState(false)
  return (
    <div className="flex min-h-full items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <img src="/favicon.svg" className="mx-auto mb-3 h-10 w-10" alt="" />
          <h1 className="text-lg font-semibold">Welcome to LaFon Page Studio</h1>
          <p className="mt-1 text-sm text-muted">Create a workspace to hold your websites, or join one you were invited to.</p>
        </div>
        {invites.length > 0 && (
          <div className="mb-4 rounded-xl border border-border bg-panel p-4">
            <div className="mb-3 flex items-center gap-2 text-sm font-medium">
              <Mail className="h-4 w-4 text-primary" /> Invitations
            </div>
            {invites.map((inv) => (
              <div key={inv.id} className="flex items-center justify-between gap-3 border-t border-border py-2.5 first:border-0">
                <div className="text-sm">
                  <div className="font-medium">{inv.workspaceName}</div>
                  <div className="text-xs capitalize text-muted">
                    {inv.role} · from {inv.invitedByName || 'a teammate'}
                  </div>
                </div>
                <Button size="sm" onClick={() => acceptInvite(inv).catch((e) => toast.error(errorMessage(e)))}>
                  Accept
                </Button>
              </div>
            ))}
          </div>
        )}
        <form
          className="flex flex-col gap-4 rounded-xl border border-border bg-panel p-5"
          onSubmit={async (e) => {
            e.preventDefault()
            setBusy(true)
            try {
              await createWorkspace(name)
            } catch (err) {
              toast.error(errorMessage(err))
            } finally {
              setBusy(false)
            }
          }}
        >
          <div className="flex items-center gap-2 text-sm font-medium">
            <Boxes className="h-4 w-4 text-primary" /> New workspace
          </div>
          <Field label="Workspace name">
            <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required />
          </Field>
          <Button type="submit" loading={busy}>
            Create workspace
          </Button>
        </form>
        <div className="mt-4 text-center">
          <Button variant="ghost" size="sm" onClick={() => signOut()}>
            Sign out
          </Button>
        </div>
      </div>
    </div>
  )
}

export function CreateWorkspaceDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { createWorkspace } = useAuth()
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="New workspace" description="Workspaces keep websites, assets, domains and teammates separate.">
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            setBusy(true)
            try {
              await createWorkspace(name)
              onOpenChange(false)
              setName('')
            } catch (err) {
              toast.error(errorMessage(err))
            } finally {
              setBusy(false)
            }
          }}
        >
          <Field label="Name">
            <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} />
          </Field>
          <DialogFooter>
            <Button type="submit" loading={busy}>
              Create
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
