import { useCallback } from 'react'
import { Navigate, Routes, Route } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getConfig, type AppConfig } from './api/config'
import { getMe } from './api/auth'
import { ApiError } from './api/client'
import { AuthContext } from './lib/AuthContext'
import { FirstLaunchFlow } from './routes/FirstLaunchFlow'
import { AuthChangeFlow } from './routes/AuthChangeFlow'
import { LoginScreen } from './routes/LoginScreen'
import { UserSettingsPage } from './routes/UserSettingsPage'
import { AdminPage } from './routes/AdminPage'
import { AppShell } from './components/AppShell'
import { ServerUnreachable } from './components/ServerUnreachable'
import { LibraryPage } from './routes/LibraryPage'
import { BooksPage } from './routes/BooksPage'
import { UploadPage } from './routes/UploadPage'
import { PiecePage } from './routes/PiecePage'
import { BookDetailsPage } from './routes/BookDetailsPage'
import { MockupIndexPage } from './routes/MockupIndexPage'
import { PieceDetailsSample } from './routes/PieceDetailsSample'
import { EditPieceModalMockup } from './routes/EditPieceModalMockup'
import { PieceLibrarySample } from './routes/PieceLibrarySample'
import { AddToSetlistMockup } from './routes/AddToSetlistMockup'
import { DropToUploadMockup } from './routes/DropToUploadMockup'
import { SetlistDetailsMockup } from './routes/SetlistDetailsMockup'
import { EditSetlistMockup } from './routes/EditSetlistMockup'
import { EditEntryMockup } from './routes/EditEntryMockup'
import { SetlistsLibraryMockup } from './routes/SetlistsLibraryMockup'
import { PracticeDashboardMockup } from './routes/PracticeDashboardMockup'
import { PracticeHistoryMockup } from './routes/PracticeHistoryMockup'
import { PenPlaygroundMockup } from './routes/PenPlaygroundMockup'
import { PracticeDashboardPage } from './routes/PracticeDashboardPage'
import { PracticeHistoryPage } from './routes/PracticeHistoryPage'
import { SetlistProgramPageMockup } from './routes/SetlistProgramPageMockup'
import { BooksLibrarySample } from './routes/BooksLibrarySample'
import { PeopleLibrarySample } from './routes/PeopleLibrarySample'
import { PersonDetailsSample } from './routes/PersonDetailsSample'
import { EditPersonModalMockup } from './routes/EditPersonModalMockup'
import { BookDetailsSample } from './routes/BookDetailsSample'
import { BinderDetailsMockup } from './routes/BinderDetailsMockup'
import { BindersLibraryMockup } from './routes/BindersLibraryMockup'
import { EditBookModalMockup } from './routes/EditBookModalMockup'
import { UploadPieceAboutMockup } from './routes/UploadPieceAboutMockup'
import { UploadBookAboutMockup } from './routes/UploadBookAboutMockup'
import { UploadBookSplitMockup } from './routes/UploadBookSplitMockup'
import { UploadBookTitlesMockup } from './routes/UploadBookTitlesMockup'
import { UploadBookConfirmMockup } from './routes/UploadBookConfirmMockup'
import { MobileNavDrawerMockup } from './routes/MobileNavDrawerMockup'
import { SidebarMockup } from './routes/SidebarMockup'
import { UserSettingsMockup } from './routes/UserSettingsMockup'
import { AdminSettingsMockup } from './routes/AdminSettingsMockup'
import { AuthChangeFlowMockup } from './routes/AuthChangeFlowMockup'
import { LoginScreenMockup } from './routes/LoginScreenMockup'
import { SheetViewerMockup } from './routes/SheetViewerMockup'
import { PracticeListPlayPage, SetlistPlayPage, SheetViewerPage } from './routes/SheetViewerPage'
import { CitationLogicMockup } from './routes/CitationLogicMockup'
import { DeviceInfoMockup } from './routes/DeviceInfoMockup'
import { FirstLaunchMockup } from './routes/FirstLaunchMockup'
import { StatesMockup } from './routes/StatesMockup'
import { ShortcutHelpMockup } from './routes/ShortcutHelpMockup'
import { StyleSamplerMockup } from './routes/StyleSamplerMockup'
import { PeopleLibraryPage } from './routes/PeopleLibraryPage'
import { PersonDetailsPage } from './routes/PersonDetailsPage'
import { FavoritesPage } from './routes/FavoritesPage'
import { SetlistPage } from './routes/SetlistPage'
import { SetlistsLibraryPage } from './routes/SetlistsLibraryPage'
import { BindersLibraryPage } from './routes/BindersLibraryPage'
import { BinderPage } from './routes/BinderPage'
import { NotFoundPage } from './routes/NotFoundPage'
import { libraryByStatusKeys, PRACTICING_KEYS } from './lib/practiceStatusLink'

function App() {
  // First-time launch flow — gates the entire app behind setup completion,
  // not just a route, since nothing else is meant to be reachable until
  // it's done. Same ['config'] query key FirstLaunchFlow
  // itself invalidates on a successful Finish Setup, so completing it
  // swaps this component out automatically once the refetch lands.
  //
  // Fails open on a loading/error config (renders AuthGate either way) —
  // this gate is a first-run UX nicety, not a security boundary. Real
  // login-wall enforcement is AuthGate's job, right below.
  const { data: config, isLoading } = useQuery({ queryKey: ['config'], queryFn: getConfig })

  if (isLoading) {
    return <div className="min-h-dvh bg-paper" />
  }

  if (config && !config.firstLaunchCompleted) {
    return <FirstLaunchFlow config={config} />
  }

  // Auth Change flow — checked after firstLaunchCompleted (a fresh
  // install's very first boot has no
  // prior last_active_auth_method to mismatch against, so that path always
  // goes through FirstLaunchFlow above instead, never this). A non-null
  // authChangePending means the resolved AUTH_METHOD no longer matches
  // what the app last ran under — gates the whole app the same way
  // FirstLaunchFlow does above, just for a different condition.
  if (config?.authChangePending) {
    return <AuthChangeFlow pending={config.authChangePending} />
  }

  return (
    <AuthGate
      authMethod={config?.authMethod ?? 'none'}
      oidcProviderName={config?.oidcProviderName}
    />
  )
}

// AuthGate — the real login-wall counterpart to FirstLaunchFlow's own gate
// above, reached only once first-launch is already done. Resolves GET
// /api/auth/me before rendering anything real:
// `none` mode always resolves (authMiddleware's implicit id=1 user, no
// session needed), so this never shows LoginScreen there; `singlepass`/
// `oidc` get a genuine 401 straight from authMiddleware when there's no
// valid session cookie, which is what actually triggers it. A successful
// resolution is threaded down via AuthContext rather than re-fetched by
// each consumer — Sidebar/MobileNav's user menu (UserMenuButton) and the
// Admin route guard below both read it from there via useAuth().
function AuthGate({
  authMethod,
  oidcProviderName,
}: {
  authMethod: AppConfig['authMethod']
  oidcProviderName?: string
}) {
  const meQuery = useQuery({ queryKey: ['auth', 'me'], queryFn: getMe, retry: false })
  const queryClient = useQueryClient()
  const { refetch: refetchMe } = meQuery
  // Tries the server once directly, and only when it answers asks again for
  // both start-up answers: the app's settings (whose own failure falls
  // through to here) and the sign-in. Refetching first would put both
  // never-loaded queries back to "loading", swapping ServerUnreachable for
  // the blank start-up screen (and resetting its countdown) on every try.
  const retryStartup = useCallback(async () => {
    await getConfig()
    await Promise.all([queryClient.refetchQueries({ queryKey: ['config'] }), refetchMe()])
  }, [queryClient, refetchMe])

  if (meQuery.isLoading) {
    return <div className="min-h-dvh bg-paper" />
  }

  if (meQuery.isError) {
    if (meQuery.error instanceof ApiError && meQuery.error.status === 401) {
      return <LoginScreen authMethod={authMethod} oidcProviderName={oidcProviderName} />
    }
    // A non-401 failure (network error, 500) isn't a "please log in" case —
    // the rest of the app depends on this same backend anyway, so there's
    // nothing useful to render behind it but a way to try again.
    return <ServerUnreachable onRetry={retryStartup} />
  }

  return (
    <AuthContext.Provider value={meQuery.data ?? null}>
      <AppRoutes />
    </AuthContext.Provider>
  )
}

function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<LibraryPage />} />
        <Route path="books" element={<BooksPage />} />
        <Route path="upload" element={<UploadPage />} />
        <Route path="pieces/:id" element={<PiecePage />} />
        <Route path="books/:id" element={<BookDetailsPage />} />
        <Route path="people" element={<PeopleLibraryPage />} />
        <Route path="people/:id" element={<PersonDetailsPage />} />
        {/* Settings and Admin routes, linked from the sidebar user menu —
            both real, matching their /mockup/user-settings and
            /mockup/admin-settings counterparts. */}
        <Route path="settings" element={<UserSettingsPage />} />
        <Route path="admin" element={<AdminPage />} />
        {/* Design mockups and reference samples — unlinked from the main
            nav, browsable via the /mockup index below. Kept intentionally
            for future reference/experimentation, not deleted once whatever
            they were mocking is locked in and built for real. */}
        <Route path="mockup" element={<MockupIndexPage />} />
        <Route path="mockup/piece-details" element={<PieceDetailsSample />} />
        <Route path="mockup/edit-piece-modal" element={<EditPieceModalMockup />} />
        <Route path="mockup/piece-library" element={<PieceLibrarySample />} />
        <Route path="mockup/add-to-setlist" element={<AddToSetlistMockup />} />
        <Route path="mockup/drop-to-upload" element={<DropToUploadMockup />} />
        <Route path="mockup/setlist-details" element={<SetlistDetailsMockup />} />
        <Route path="mockup/edit-setlist" element={<EditSetlistMockup />} />
        <Route path="mockup/edit-entry" element={<EditEntryMockup />} />
        <Route path="mockup/setlists-library" element={<SetlistsLibraryMockup />} />
        <Route path="mockup/practice-dashboard" element={<PracticeDashboardMockup />} />
        <Route path="mockup/practice-history" element={<PracticeHistoryMockup />} />
        <Route path="mockup/pen-playground" element={<PenPlaygroundMockup />} />
        <Route path="mockup/setlist-program-page" element={<SetlistProgramPageMockup />} />
        <Route path="mockup/books-library" element={<BooksLibrarySample />} />
        <Route path="mockup/people-library" element={<PeopleLibrarySample />} />
        <Route path="mockup/person-details" element={<PersonDetailsSample />} />
        <Route path="mockup/edit-person-modal" element={<EditPersonModalMockup />} />
        <Route path="mockup/book-details" element={<BookDetailsSample />} />
        <Route path="mockup/binder-details" element={<BinderDetailsMockup />} />
        <Route path="mockup/binders-library" element={<BindersLibraryMockup />} />
        <Route path="mockup/edit-book-modal" element={<EditBookModalMockup />} />
        <Route path="mockup/upload-piece-about" element={<UploadPieceAboutMockup />} />
        <Route path="mockup/upload-book-about" element={<UploadBookAboutMockup />} />
        <Route path="mockup/upload-book-split" element={<UploadBookSplitMockup />} />
        <Route path="mockup/upload-book-titles" element={<UploadBookTitlesMockup />} />
        <Route path="mockup/upload-book-confirm" element={<UploadBookConfirmMockup />} />
        <Route path="mockup/citation-logic" element={<CitationLogicMockup />} />
        <Route path="mockup/device-info" element={<DeviceInfoMockup />} />
        <Route path="mockup/user-settings" element={<UserSettingsMockup />} />
        <Route path="mockup/admin-settings" element={<AdminSettingsMockup />} />
        <Route path="mockup/style-sampler" element={<StyleSamplerMockup />} />
        <Route path="mockup/states" element={<StatesMockup />} />
        <Route path="mockup/shortcut-help" element={<ShortcutHelpMockup />} />
        <Route path="favorites" element={<FavoritesPage />} />
        {/* The practice-status views left for the Library, filtered by status
            key (lib/practiceStatusLink.ts); old addresses forward there. */}
        <Route
          path="want-to-learn"
          element={<Navigate to={libraryByStatusKeys(['want_to_learn'])} replace />}
        />
        <Route
          path="practicing"
          element={<Navigate to={libraryByStatusKeys(PRACTICING_KEYS)} replace />}
        />
        <Route path="practice" element={<PracticeDashboardPage />} />
        <Route path="practice/history" element={<PracticeHistoryPage />} />
        <Route
          path="learned"
          element={<Navigate to={libraryByStatusKeys(['learned'])} replace />}
        />
        <Route path="setlists" element={<SetlistsLibraryPage />} />
        <Route path="setlists/:id" element={<SetlistPage />} />
        <Route path="binders" element={<BindersLibraryPage />} />
        <Route path="binders/:id" element={<BinderPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
      {/* Not nested inside <AppShell /> — this mockup replaces AppShell's
          own mobile chrome (the sidebar rail), so nesting it inside the
          real AppShell would show the old rail wrapped around it. It
          renders the real <Sidebar /> itself for desktop, so nothing about
          desktop rendering is duplicated or at risk of drifting. */}
      <Route path="mockup/mobile-nav-drawer" element={<MobileNavDrawerMockup />} />
      {/* Also not nested inside <AppShell /> — the real first-launch flow
          is a full-page takeover shown before there's any sidebar/nav to
          speak of (no library confirmed yet, no auth resolved yet), so the
          mockup needs to be reachable without AppShell's sidebar wrapped
          around it, same reasoning as mobile-nav-drawer above. */}
      <Route path="mockup/first-launch" element={<FirstLaunchMockup />} />
      {/* Not nested inside <AppShell /> either — it draws its own whole
          sidebar (desktop rail and phone drawer), so nesting it inside the
          real shell would show two. The two older addresses, from when the
          account menu and the setlists had a mockup each, lead here. */}
      <Route path="mockup/sidebar" element={<SidebarMockup />} />
      <Route path="mockup/sidebar-user-menu" element={<Navigate to="/mockup/sidebar" replace />} />
      <Route path="mockup/sidebar-setlists" element={<Navigate to="/mockup/sidebar" replace />} />
      {/* Also not nested inside <AppShell /> — a full-page boot-time gate,
          same reasoning as first-launch above (reached before the real app
          — sidebar included — is ever shown). */}
      <Route path="mockup/auth-change-flow" element={<AuthChangeFlowMockup />} />
      {/* Also not nested inside <AppShell /> — same reasoning as
          auth-change-flow above (a full-page boot-time gate). */}
      <Route path="mockup/login-screen" element={<LoginScreenMockup />} />
      {/* Also not nested inside <AppShell /> — the Sheet Viewer is a
          full-screen mode with its own toolbar and no sidebar. */}
      <Route path="pieces/:id/play" element={<SheetViewerPage />} />
      <Route path="practice-list/play" element={<PracticeListPlayPage />} />
      <Route path="setlists/:id/play" element={<SetlistPlayPage />} />
      <Route path="mockup/sheet-viewer" element={<SheetViewerMockup />} />
    </Routes>
  )
}

export default App
