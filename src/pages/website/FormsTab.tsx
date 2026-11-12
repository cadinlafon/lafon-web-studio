import { Download, Inbox, Mail, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { useAuth } from '@/app/auth'
import { Button } from '@/components/ui/button'
import { Badge, Card, EmptyState } from '@/components/ui/card'
import { confirm, Dialog, DialogContent } from '@/components/ui/dialog'
import { NativeSelect } from '@/components/ui/input'
import { cn, errorMessage, timeAgo, toDate } from '@/lib/utils'
import { deleteSubmission, setSubmissionStatus, subscribeSubmissions } from '@/services/workspace'
import type { FormSubmission, Website } from '@/shared/types'

export function FormsTab({ site }: { site: Website }) {
  const { workspaceId, can } = useAuth()
  const [rows, setRows] = useState<FormSubmission[] | null>(null)
  const [filter, setFilter] = useState<'inbox' | 'all' | 'spam' | 'archived'>('inbox')
  const [open, setOpen] = useState<FormSubmission | null>(null)
  useEffect(() => (workspaceId ? subscribeSubmissions(workspaceId, site.id, setRows) : undefined), [workspaceId, site.id])
  const list = useMemo(
    () => (rows || []).filter((r) => (filter === 'all' ? true : filter === 'inbox' ? r.status === 'new' || r.status === 'read' : r.status === filter)),
    [rows, filter],
  )
  const exportCsv = () => {
    const keys = [...new Set(list.flatMap((r) => Object.keys(r.data || {})))]
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`
    const csv = [['submittedAt', 'form', 'page', 'status', ...keys].map(esc).join(','), ...list.map((r) => [toDate(r.submittedAt)?.toISOString(), r.formId, r.pagePath, r.status, ...keys.map((k) => r.data?.[k])].map(esc).join(','))].join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    a.download = `${site.slug}-submissions.csv`
    a.click()
  }
  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-2">
        <NativeSelect className="w-40" value={filter} onChange={(e) => setFilter(e.target.value as never)} aria-label="Filter submissions">
          <option value="inbox">Inbox</option>
          <option value="archived">Archived</option>
          <option value="spam">Spam</option>
          <option value="all">All</option>
        </NativeSelect>
        <Button size="sm" variant="outline" onClick={exportCsv} disabled={!list.length}>
          <Download /> Export CSV
        </Button>
      </div>
      {!rows ? null : list.length === 0 ? (
        <EmptyState icon={<Inbox />} title="No submissions" description="Add a Contact or Signup form to a page and publish. Submissions from the live site appear here." />
      ) : (
        <Card className="divide-y divide-border">
          {list.map((r) => {
            const email = Object.entries(r.data || {}).find(([k]) => /email/i.test(k))?.[1]
            const summary = Object.values(r.data || {}).filter((v) => typeof v === 'string').join(' · ')
            return (
              <button
                key={r.id}
                onClick={() => {
                  setOpen(r)
                  if (r.status === 'new' && can('editor')) setSubmissionStatus(r.id, 'read').catch(() => {})
                }}
                className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-panel-2 cursor-pointer"
              >
                <span className={cn('h-2 w-2 shrink-0 rounded-full', r.status === 'new' ? 'bg-primary' : 'bg-transparent')} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-[13px] font-medium">
                    {String(email || 'Submission')}
                    <Badge>{r.formId.split('-')[0]}</Badge>
                    {r.status === 'spam' && <Badge variant="danger">spam</Badge>}
                  </div>
                  <div className="truncate text-xs text-muted">{summary}</div>
                </div>
                <span className="text-xs text-subtle">{timeAgo(r.submittedAt)}</span>
              </button>
            )
          })}
        </Card>
      )}
      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        {open && (
          <DialogContent title="Form submission" description={`${toDate(open.submittedAt)?.toLocaleString() || ''} · ${open.pagePath}`}>
            <dl className="flex flex-col gap-3">
              {Object.entries(open.data || {}).map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs uppercase tracking-wide text-subtle">{k}</dt>
                  <dd className="whitespace-pre-wrap text-sm">{String(v)}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-5 flex flex-wrap gap-2">
              {Object.entries(open.data || {}).find(([k]) => /email/i.test(k)) && (
                <Button size="sm" variant="outline" asChild>
                  <a href={`mailto:${String(Object.entries(open.data).find(([k]) => /email/i.test(k))![1])}`}>
                    <Mail /> Reply by email
                  </a>
                </Button>
              )}
              {can('editor') && (
                <>
                  <Button size="sm" variant="outline" onClick={() => setSubmissionStatus(open.id, open.status === 'archived' ? 'read' : 'archived').then(() => setOpen(null))}>
                    {open.status === 'archived' ? 'Move to inbox' : 'Archive'}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setSubmissionStatus(open.id, open.status === 'spam' ? 'read' : 'spam').then(() => setOpen(null))}>
                    {open.status === 'spam' ? 'Not spam' : 'Mark as spam'}
                  </Button>
                </>
              )}
              {can('admin') && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-danger"
                  onClick={async () => {
                    if (await confirm({ title: 'Delete this submission permanently?', danger: true, confirmLabel: 'Delete' }))
                      deleteSubmission(open.id).then(() => setOpen(null)).catch((e) => toast.error(errorMessage(e)))
                  }}
                >
                  <Trash2 /> Delete
                </Button>
              )}
            </div>
          </DialogContent>
        )}
      </Dialog>
    </>
  )
}
