import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Toaster } from 'sonner'
import { ConfirmHost } from '@/components/ui/dialog'
import { Spinner } from '@/components/ui/card'
import { AppShell } from '@/components/layout/AppShell'
import { AuthProvider, useAuth } from './auth'
import { AuthPage } from '@/pages/AuthPage'
import { Onboarding } from '@/pages/Onboarding'
import { Dashboard } from '@/pages/Dashboard'
import { Websites } from '@/pages/Websites'
import { WebsiteDetail } from '@/pages/WebsiteDetail'
import { Templates } from '@/pages/Templates'
import { Assets } from '@/pages/Assets'
import { Domains } from '@/pages/Domains'
import { Team } from '@/pages/Team'
import { Settings } from '@/pages/Settings'

const EditorPage = lazy(() => import('@/editor/EditorPage'))

function FullScreenSpinner() {
  return (
    <div className="flex h-full items-center justify-center">
      <Spinner className="h-6 w-6" />
    </div>
  )
}

function Protected({ children }: { children: React.ReactNode }) {
  const { user, loading, workspaceId, memberships } = useAuth()
  const loc = useLocation()
  if (loading) return <FullScreenSpinner />
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />
  if (!user.emailVerified) return <UnverifiedAccount />
  if (!workspaceId || memberships.length === 0) return <Onboarding />
  return <>{children}</>
}

/** Google accounts are always verified; this only guards against unexpected providers. */
function UnverifiedAccount() {
  const { user, signOut } = useAuth()
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 px-4 text-center text-sm text-muted">
      <p>{user?.email || 'This account'} has no verified email address, so it can’t access LaFon Page Studio.</p>
      <button className="text-primary hover:underline cursor-pointer" onClick={() => signOut()}>
        Sign out and use a Google account
      </button>
    </div>
  )
}

function PublicOnly({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth()
  const loc = useLocation()
  if (loading) return <FullScreenSpinner />
  if (user) return <Navigate to={new URLSearchParams(loc.search).get('next') || '/'} replace />
  return <>{children}</>
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<PublicOnly><AuthPage /></PublicOnly>} />
          <Route path="/signup" element={<Navigate to="/login" replace />} />
          <Route
            path="/editor/:websiteId/:pageId"
            element={
              <Protected>
                <Suspense fallback={<FullScreenSpinner />}>
                  <EditorPage />
                </Suspense>
              </Protected>
            }
          />
          <Route
            path="/component/:componentId"
            element={
              <Protected>
                <Suspense fallback={<FullScreenSpinner />}>
                  <EditorPage />
                </Suspense>
              </Protected>
            }
          />
          <Route element={<Protected><AppShell /></Protected>}>
            <Route index element={<Dashboard />} />
            <Route path="websites" element={<Websites />} />
            <Route path="websites/:websiteId" element={<WebsiteDetail />} />
            <Route path="websites/:websiteId/:tab" element={<WebsiteDetail />} />
            <Route path="templates" element={<Templates />} />
            <Route path="assets" element={<Assets />} />
            <Route path="domains" element={<Domains />} />
            <Route path="team" element={<Team />} />
            <Route path="settings" element={<Settings />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
      <ConfirmHost />
      <Toaster theme="dark" position="bottom-right" richColors closeButton />
    </AuthProvider>
  )
}
