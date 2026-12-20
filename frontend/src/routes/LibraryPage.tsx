import { PieceBrowseView } from '../components/PieceBrowseView'
import { hasPermission, useAuth } from '../lib/AuthContext'

export function LibraryPage() {
  // Save as binder makes a binder, so it needs `create` (hidden without).
  const canCreate = hasPermission(useAuth(), 'create')
  return (
    <PieceBrowseView
      empty={{
        title: 'Your library is empty',
        detail: 'Drop a PDF anywhere on this page, or choose Upload in the sidebar.',
      }}
      gridCardSize="compact"
      backLabel="Library"
      canSaveAsBinder={canCreate}
    />
  )
}
