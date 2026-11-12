import { Mail, Trash2, UserPlus, Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { useAuth } from '@/app/auth'
import { Button } from '@/components/ui/button'
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, PageHeader } from '@/components/ui/card'
import { confirm } from '@/components/ui/dialog'
import { Input, NativeSelect } from '@/components/ui/input'
import { errorMessage, timeAgo } from '@/lib/utils'
import { changeMemberRole, inviteMember, removeMember, revokeInvitation, subscribeInvitations, subscribeMembers } from '@/services/workspace'
import type { Invitation, Role, WorkspaceMember } from '@/shared/types'

const ROLE_HELP: Record<Role, string> = {
  owner: 'Full access, domains, deleting websites, managing people',
  admin: 'Manage websites, pages, assets and publish',
  editor: 'Edit pages, upload assets, save and preview',
  viewer: 'View websites and previews only',
}

export function Team() {
  const { workspaceId, workspace, user, can } = useAuth()
  const [members, setMembers] = useState<WorkspaceMember[]>([])
  const [invites, setInvites] = useState<Invitation[]>([])
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<Exclude<Role, 'owner'>>('editor')
  const [busy, setBusy] = useState(false)
  useEffect(() => (workspaceId ? subscribeMembers(workspaceId, setMembers) : undefined), [workspaceId])
  useEffect(() => (workspaceId && can('owner') ? subscribeInvitations(workspaceId, setInvites) : undefined), [workspaceId, can])
  const owner = can('owner')
  return (
    <>
      <PageHeader title="Team" description={`People with access to “${workspace?.name || 'this workspace'}”.`} />
      {owner && (
        <Card className="mb-5">
          <CardHeader>
            <CardTitle>Invite a collaborator</CardTitle>
            <CardDescription>They sign in with the Google account for this email address and the invitation appears for them to accept. No email service is required — share the app link with them yourself.</CardDescription>
          </CardHeader>
          <CardContent>
            <form
              className="flex flex-wrap gap-2"
              onSubmit={async (e) => {
                e.preventDefault()
                setBusy(true)
                try {
                  if (members.some((m) => m.email === email.trim().toLowerCase())) throw new Error('That person is already a member')
                  await inviteMember({ workspaceId: workspaceId!, workspaceName: workspace?.name || '', email, role, uid: user!.uid, inviterName: user!.displayName || user!.email || '' })
                  toast.success(`Invitation created for ${email}`)
                  setEmail('')
                } catch (er) {
                  toast.error(errorMessage(er))
                } finally {
                  setBusy(false)
                }
              }}
            >
              <Input type="email" required placeholder="teammate@example.com" value={email} onChange={(e) => setEmail(e.target.value)} className="min-w-64 flex-1" />
              <NativeSelect className="w-36" value={role} onChange={(e) => setRole(e.target.value as never)}>
                <option value="admin">Admin</option>
                <option value="editor">Editor</option>
                <option value="viewer">Viewer</option>
              </NativeSelect>
              <Button type="submit" loading={busy}>
                <UserPlus /> Invite
              </Button>
            </form>
            <p className="mt-2 text-xs text-subtle">{ROLE_HELP[role]}</p>
          </CardContent>
        </Card>
      )}
      <Card className="mb-5">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-4 w-4" /> Members ({members.length})
          </CardTitle>
        </CardHeader>
        <div className="divide-y divide-border border-t border-border">
          {members.map((m) => (
            <div key={m.id} className="flex items-center gap-3 px-5 py-3">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-elevated text-xs font-semibold">{(m.displayName || m.email || '?')[0].toUpperCase()}</div>
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-medium">
                  {m.displayName || m.email} {m.userId === user?.uid && <span className="text-subtle">(you)</span>}
                </div>
                <div className="text-xs text-subtle">
                  {m.email} · joined {timeAgo(m.acceptedAt)}
                </div>
              </div>
              {owner && m.role !== 'owner' ? (
                <>
                  <NativeSelect className="h-8 w-32" value={m.role} onChange={(e) => changeMemberRole(m.id, e.target.value as Role).then(() => toast.success('Role updated')).catch((er) => toast.error(errorMessage(er)))} aria-label={`Role for ${m.email}`}>
                    <option value="admin">Admin</option>
                    <option value="editor">Editor</option>
                    <option value="viewer">Viewer</option>
                  </NativeSelect>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Remove ${m.email}`}
                    onClick={async () => (await confirm({ title: `Remove ${m.email}?`, description: 'They immediately lose access to this workspace.', danger: true, confirmLabel: 'Remove' })) && removeMember(m.id).catch((er) => toast.error(errorMessage(er)))}
                  >
                    <Trash2 />
                  </Button>
                </>
              ) : (
                <Badge variant={m.role === 'owner' ? 'primary' : 'default'}>{m.role}</Badge>
              )}
            </div>
          ))}
        </div>
      </Card>
      {owner && invites.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Mail className="h-4 w-4" /> Pending invitations
            </CardTitle>
          </CardHeader>
          <div className="divide-y divide-border border-t border-border">
            {invites.map((i) => (
              <div key={i.id} className="flex items-center gap-3 px-5 py-3">
                <div className="flex-1 text-[13px]">
                  {i.email} <Badge>{i.role}</Badge>
                  <div className="text-xs text-subtle">Invited {timeAgo(i.createdAt)}</div>
                </div>
                <Button size="sm" variant="ghost" onClick={() => revokeInvitation(i.id).then(() => toast.success('Invitation revoked'))}>
                  Revoke
                </Button>
              </div>
            ))}
          </div>
        </Card>
      )}
    </>
  )
}
