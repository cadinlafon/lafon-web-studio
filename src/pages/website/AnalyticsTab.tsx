import { BarChart3 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '@/app/auth'
import { Card, CardContent, CardHeader, CardTitle, EmptyState } from '@/components/ui/card'
import { NativeSelect } from '@/components/ui/input'
import { loadAnalytics, type DailyStats } from '@/services/workspace'
import type { Page, Website } from '@/shared/types'

function isoDay(d: Date) {
  return d.toISOString().slice(0, 10)
}

function merge(rows: DailyStats[], key: 'pages' | 'referrers' | 'devices') {
  const out: Record<string, number> = {}
  for (const r of rows) for (const [k, v] of Object.entries(r[key] || {})) out[k] = (out[k] || 0) + (v as number)
  return Object.entries(out).sort((a, b) => b[1] - a[1])
}

function decodeKey(k: string) {
  try {
    return decodeURIComponent(k.replace(/~/g, '%'))
  } catch {
    return k
  }
}

function Table({ title, rows, empty }: { title: string; rows: [string, number][]; empty: string }) {
  const max = Math.max(1, ...rows.map((r) => r[1]))
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-1.5">
        {rows.length === 0 && <p className="text-sm text-muted">{empty}</p>}
        {rows.slice(0, 10).map(([k, v]) => (
          <div key={k} className="relative flex items-center justify-between overflow-hidden rounded-md px-2 py-1.5 text-[13px]">
            <div className="absolute inset-y-0 left-0 bg-primary/10" style={{ width: `${(v / max) * 100}%` }} />
            <span className="relative truncate">{decodeKey(k)}</span>
            <span className="relative tabular-nums text-muted">{v.toLocaleString()}</span>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

export function AnalyticsTab({ site }: { site: Website; pages: Page[] }) {
  const { workspaceId } = useAuth()
  const [days, setDays] = useState(30)
  const [rows, setRows] = useState<DailyStats[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!workspaceId) return
    setRows(null)
    loadAnalytics(workspaceId, site.id, isoDay(new Date(Date.now() - (days - 1) * 86400000)))
      .then(setRows)
      .catch((e) => {
        setError(e.message)
        setRows([])
      })
  }, [workspaceId, site.id, days])
  const series = useMemo(() => {
    const byDate = new Map((rows || []).map((r) => [r.date, r]))
    return Array.from({ length: days }, (_, i) => {
      const d = isoDay(new Date(Date.now() - (days - 1 - i) * 86400000))
      return { date: d, views: byDate.get(d)?.views || 0, visitors: byDate.get(d)?.visitors || 0 }
    })
  }, [rows, days])
  const totals = series.reduce((a, s) => ({ views: a.views + s.views, visitors: a.visitors + s.visitors }), { views: 0, visitors: 0 })
  const max = Math.max(1, ...series.map((s) => s.views))
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <p className="text-[13px] text-muted">Server-side counts from the published site. No cookies or personal data; visitors are approximated with a daily-rotating hash.</p>
        <NativeSelect className="w-36" value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Date range">
          <option value={7}>Last 7 days</option>
          <option value={30}>Last 30 days</option>
          <option value={90}>Last 90 days</option>
        </NativeSelect>
      </div>
      {error && <p className="text-xs text-danger">{error}</p>}
      {rows && rows.length === 0 && !site.currentDeploymentId ? (
        <EmptyState icon={<BarChart3 />} title="No traffic yet" description="Publish the website to start collecting page views." />
      ) : (
        <>
          <Card>
            <CardContent className="pt-5">
              <div className="mb-4 flex gap-8">
                <div>
                  <div className="text-2xl font-semibold tabular-nums">{totals.views.toLocaleString()}</div>
                  <div className="text-xs text-muted">Page views</div>
                </div>
                <div>
                  <div className="text-2xl font-semibold tabular-nums">{totals.visitors.toLocaleString()}</div>
                  <div className="text-xs text-muted">Visitors (approx.)</div>
                </div>
              </div>
              <div className="flex h-32 items-end gap-[2px]" role="img" aria-label={`Page views per day, last ${days} days`}>
                {series.map((s) => (
                  <div key={s.date} className="group relative flex-1">
                    <div className="w-full rounded-t-sm bg-primary/70 transition-colors group-hover:bg-primary" style={{ height: `${Math.max(2, (s.views / max) * 128)}px` }} />
                    <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded bg-elevated px-2 py-1 text-[11px] group-hover:block">
                      {s.date}: {s.views} views
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
          <div className="grid grid-cols-3 gap-4 max-lg:grid-cols-1">
            <Table title="Popular pages" rows={merge(rows || [], 'pages')} empty="No page views yet." />
            <Table title="Referrers" rows={merge(rows || [], 'referrers')} empty="No referrers yet." />
            <Table title="Devices" rows={merge(rows || [], 'devices')} empty="No data yet." />
          </div>
        </>
      )}
    </div>
  )
}
