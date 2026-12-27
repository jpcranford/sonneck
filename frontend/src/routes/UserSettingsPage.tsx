import { useRef, useState, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  IconBan,
  IconCircleCheckFilled,
  IconCircleDashed,
  IconCircleDashedPlus,
  IconCircleHalf2,
  IconDeviceDesktop,
  IconEye,
  IconEyeOff,
  IconHourglassEmpty,
  IconMoon,
  IconSun,
  IconTrash,
} from '@tabler/icons-react'
import { Modal } from '../components/Modal'
import { Radio } from '../components/Radio'
import { SingleSelect } from '../components/SingleSelect'
import { Toggle } from '../components/Toggle'
import { sortPracticeStatuses } from '../lib/practiceStatusOrder'
import { LEARNING_PACES, type LearningPace } from '../lib/learningPace'
import { resetTips } from '../lib/sheetViewerTips'
import { usePageTitle } from '../lib/usePageTitle'
import { hasPermission, useAuth } from '../lib/AuthContext'
import { ApiError } from '../api/client'
import { updateMe, changePassword } from '../api/auth'
import {
  getUserSettings,
  TURN_GUARD_DEFAULT,
  TURN_GUARD_OPTIONS,
  updateUserSettings,
  type BinderSidebarMode,
  type TurnGuardMs,
  type UserSettings,
} from '../api/userSettings'
import { setThemePreference, useThemePreference, type ThemePreference } from '../lib/theme'
import { atLeast } from '../lib/minDuration'
import {
  listPracticeStatuses,
  listUserTags,
  createUserListItem,
  renameUserListItem,
  deleteUserListItem,
} from '../api/lookups'
import type { PracticeStatusItem, Tag } from '../api/types'

// User Settings — real build of the approved mockup (Option 2, "separate
// cards per section" — /mockup/user-settings), wired to the real
// endpoints: PATCH /api/auth/me (self-rename), POST /api/auth/change-password
// (self-service, singlepass only), GET/PATCH /api/user-settings
// (Appearance/Library), and PATCH .../{id} rename routes for Tags/Practice
// Status. Reached from the sidebar's account menu (UserMenuButton).
//
// Practice Status creation stays muted + "Soon" here, matching the mockup:
// each row renders a fixed hardcoded icon (icon_key, migration 00026,
// matched against PRACTICE_STATUS_ICON_COMPONENTS below), and creating a
// genuinely new status has no icon-assignment UX decided yet — a fresh row
// would just have icon_key NULL, same as it does today. Rename/delete/merge
// on the 5 existing rows are unaffected; only *create* is blocked, and only
// for Practice Status — Your Tags has no such icon and stays fully creatable.
//
// The Appearance card's Theme control and the sidebar's own ThemeSwitcher
// (UserMenuButton.tsx) now share one persisted source — the same
// ['user-settings'] query/mutation — rather than each holding independent
// local state, so changing either one updates the other immediately and
// survives a reload.

// Keyed by the real, durable icon_key column (migration 00026) — not by
// name. A rename only ever changes `name` server-side, never `icon_key`,
// so this now matches the mockup's own rename-proof guarantee ("keyed by
// the fixed row id, not the live text value") exactly, instead of the
// client-side original-name heuristic this used before — which held only
// within one component mount and lost the icon the moment you navigated
// away and back, since the heuristic itself never survived a remount.
const PRACTICE_STATUS_ICON_COMPONENTS: Record<string, typeof IconCircleDashed> = {
  want_to_learn: IconCircleDashed,
  learning: IconCircleHalf2,
  learned: IconCircleCheckFilled,
  stalled: IconHourglassEmpty,
  dropped: IconBan,
}

function SettingsCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-4 rounded-lg border border-border bg-paper-raised p-5">
      <h2 className="font-display text-base font-medium text-ink">{title}</h2>
      {children}
    </div>
  )
}

function SettingsRow({
  label,
  help,
  control,
  soon,
}: {
  label: string
  help: string
  control: ReactNode
  // Hide Books/Paginated views: the preference itself now genuinely
  // persists (GET/PATCH /api/user-settings), but nothing else in the app
  // consumes it yet (Sidebar.tsx doesn't conditionally hide Books,
  // PieceBrowseView.tsx has no pagination mode) — "Soon" communicates that
  // the toggle is real but not yet consequential, same as the mockup.
  soon?: boolean
}) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
      <div className="min-w-0">
        <p className="flex items-center gap-2 text-sm font-medium text-ink">
          {label}
          {soon && (
            <span className="shrink-0 rounded-full bg-ink-soft px-1.5 py-px text-[0.6rem] tracking-wide text-paper uppercase">
              Soon
            </span>
          )}
        </p>
        <p className="mt-0.5 text-xs text-ink-soft">{help}</p>
      </div>
      <div className="shrink-0 self-end sm:self-auto">{control}</div>
    </div>
  )
}

// When practice moves a piece to Learning by itself (lib/learningPace.ts).
function LearningPaceRow({
  pace,
  onChange,
  tracking,
  disabled,
}: {
  pace: LearningPace
  onChange: (pace: LearningPace) => void
  /** Track practice: off, no practice is counted, so the rule is paused. */
  tracking: boolean
  disabled: boolean
}) {
  const current = LEARNING_PACES.find((p) => p.key === pace)!
  return (
    <div className={`flex flex-col gap-2 ${tracking ? '' : 'opacity-50'}`}>
      <div>
        <p className="text-sm font-medium text-ink">Move pieces to Learning</p>
        <p className="mt-0.5 text-xs text-ink-soft">
          When you keep practicing a piece with no status, or Want to Learn, it moves to Learning.
        </p>
        <p className="mt-0.5 text-xs text-ink-soft">
          <strong className="font-bold text-ink">Current rule:</strong>{' '}
          {tracking ? current.rule : 'paused while Track practice is off.'}
        </p>
      </div>
      <div
        role="group"
        aria-label="Move pieces to Learning"
        className="grid grid-cols-4 rounded-md border border-border"
      >
        {LEARNING_PACES.map(({ key, label }, index) => (
          <button
            key={key}
            type="button"
            aria-pressed={pace === key}
            disabled={!tracking || disabled}
            onClick={() => onChange(key)}
            className={`cursor-pointer px-2.5 py-1.5 text-sm ${index === 0 ? 'rounded-l-md' : ''} ${
              index === LEARNING_PACES.length - 1 ? 'rounded-r-md' : 'border-r border-border'
            } ${
              pace === key
                ? 'bg-accent-fill text-white'
                : 'bg-paper-raised text-ink-soft hover:bg-paper-hover'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  )
}

const THEME_OPTIONS: {
  key: ThemePreference
  label: string
  icon: typeof IconSun
}[] = [
  { key: 'light', label: 'Light', icon: IconSun },
  { key: 'dark', label: 'Dark', icon: IconMoon },
  { key: 'system', label: 'System', icon: IconDeviceDesktop },
]

function ThemeControl({
  theme,
  onChange,
}: {
  theme: ThemePreference
  onChange: (theme: ThemePreference) => void
}) {
  return (
    <div className="flex rounded-md border border-border">
      {THEME_OPTIONS.map(({ key, label, icon: Icon }, index) => (
        <button
          key={key}
          type="button"
          aria-pressed={theme === key}
          onClick={() => onChange(key)}
          className={`flex cursor-pointer items-center gap-1.5 px-2.5 py-1.5 text-sm disabled:opacity-50 ${
            index === 0 ? 'rounded-l-md' : ''
          } ${index === THEME_OPTIONS.length - 1 ? 'rounded-r-md' : 'border-r border-border'} ${
            theme === key
              ? 'bg-accent-fill text-white'
              : 'bg-paper-raised text-ink-soft hover:bg-paper-hover'
          }`}
        >
          <Icon size={14} />
          {label}
        </button>
      ))}
    </div>
  )
}

type UserListResource = 'tags' | 'practice-statuses'

interface DeleteTarget {
  resource: UserListResource
  id: number
  name: string
}

// A pending, not-yet-created row — no real id yet, tracked by a local
// negative tempId so it can key/focus like any other row until the create
// mutation resolves and the list query brings in the real one.
interface PendingItem {
  tempId: number
}

function EditableUserList({
  resource,
  items,
  onOpenDelete,
  canAdd = true,
}: {
  resource: UserListResource
  items: (Tag & { iconKey?: PracticeStatusItem['iconKey'] })[]
  onOpenDelete: (target: DeleteTarget) => void
  // Practice Status only, for now — each row has a fixed hardcoded icon
  // (icon_key, matched against PRACTICE_STATUS_ICON_COMPONENTS above), and
  // creating a genuinely new status has no icon-assignment UX decided yet,
  // so the add control is muted + tagged "Soon" rather than removed
  // (matches /mockup/user-settings' identical `canAdd` prop).
  canAdd?: boolean
}) {
  const queryClient = useQueryClient()
  const queryKey = [resource === 'tags' ? 'user-tags' : 'practice-statuses']
  const [pending, setPending] = useState<PendingItem[]>([])
  const nextTempIdRef = useRef(-1)
  const lastFocusRef = useRef<number | null>(null)
  const noun = resource === 'tags' ? 'tag' : 'status'

  const createMutation = useMutation({
    mutationFn: (name: string) => createUserListItem(resource, name),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey }),
  })
  const renameMutation = useMutation({
    mutationFn: (vars: { id: number; name: string }) =>
      renameUserListItem(resource, vars.id, vars.name),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey }),
  })

  function addPending() {
    const tempId = nextTempIdRef.current--
    lastFocusRef.current = tempId
    setPending((prev) => [...prev, { tempId }])
  }

  function handleBlur(id: number, rawValue: string) {
    const value = rawValue.trim()
    const isPending = pending.some((p) => p.tempId === id)
    if (isPending) {
      setPending((prev) => prev.filter((p) => p.tempId !== id))
      if (value) createMutation.mutate(value)
      return
    }
    const existing = items.find((item) => item.id === id)
    if (!existing || !value || value === existing.name) return
    renameMutation.mutate({ id, name: value })
  }

  // Enter commits (blur triggers the real onBlur save/create logic above);
  // Escape reverts the DOM value to revertValue first — these inputs are
  // uncontrolled (defaultValue, not value), and handleBlur reads
  // event.target.value directly, so writing the DOM value before blurring
  // is enough to make Escape a genuine no-op rename (value === item.name,
  // handleBlur's own early-return) or a genuine cancel for a pending
  // not-yet-created row (blank value, same as blurring away from an empty
  // new row today).
  function handleEditKeyDown(event: React.KeyboardEvent<HTMLInputElement>, revertValue: string) {
    if (event.key === 'Enter') {
      event.currentTarget.blur()
    } else if (event.key === 'Escape') {
      event.currentTarget.value = revertValue
      event.currentTarget.blur()
    }
  }

  return (
    <div className="flex flex-col">
      {items.map((item) => {
        const Icon = item.iconKey ? PRACTICE_STATUS_ICON_COMPONENTS[item.iconKey] : undefined
        return (
          <div key={item.id} className="flex items-center gap-1">
            {Icon && <Icon size={16} className="shrink-0 text-ink-soft" />}
            <input
              defaultValue={item.name}
              placeholder={`New ${noun}`}
              onKeyDown={(event) => handleEditKeyDown(event, item.name)}
              onBlur={(event) => handleBlur(item.id, event.target.value)}
              className="min-w-0 flex-1 rounded-md border border-transparent px-2 py-1.5 text-sm text-ink hover:border-border focus:border-border focus:bg-paper-raised focus:outline-none"
            />
            <button
              type="button"
              onClick={() =>
                onOpenDelete({
                  resource,
                  id: item.id,
                  name: item.name || '(untitled)',
                })
              }
              aria-label={`Delete ${item.name || 'this entry'}`}
              className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-ink-soft hover:bg-danger-soft hover:text-danger"
            >
              <IconTrash size={14} />
            </button>
          </div>
        )
      })}
      {pending.map((p) => (
        <div key={p.tempId} className="flex items-center gap-1">
          <input
            defaultValue=""
            placeholder={`New ${noun}`}
            ref={(el) => {
              if (el && lastFocusRef.current === p.tempId) {
                el.focus()
                lastFocusRef.current = null
              }
            }}
            onKeyDown={(event) => handleEditKeyDown(event, '')}
            onBlur={(event) => handleBlur(p.tempId, event.target.value)}
            className="min-w-0 flex-1 rounded-md border border-transparent px-2 py-1.5 text-sm text-ink hover:border-border focus:border-border focus:bg-paper-raised focus:outline-none"
          />
        </div>
      ))}
      {canAdd ? (
        <button
          type="button"
          onClick={addPending}
          aria-label={`Add ${noun}`}
          title={`Add ${noun}`}
          className="mt-3 flex w-full cursor-pointer items-center justify-center text-ink-faint hover:text-accent"
        >
          <IconCircleDashedPlus size={22} />
        </button>
      ) : (
        <div
          className="mt-3 flex w-full items-center justify-center gap-2"
          title={`Adding a new ${noun} is coming soon`}
        >
          <IconCircleDashedPlus size={22} className="text-ink-fainter" />
          <span className="rounded-full bg-ink-soft px-1.5 py-px text-[0.6rem] tracking-wide text-paper uppercase">
            Soon
          </span>
        </div>
      )}
    </div>
  )
}

function PasswordFields({
  password,
  onChange,
  showPassword,
  onToggleShowPassword,
  placeholder,
}: {
  password: string
  onChange: (v: string) => void
  showPassword: boolean
  onToggleShowPassword: () => void
  placeholder: string
}) {
  return (
    <div className="relative">
      <input
        type={showPassword ? 'text' : 'password'}
        value={password}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-md border border-border bg-paper-raised px-3 py-2 pr-9 text-sm text-ink"
      />
      <button
        type="button"
        onClick={onToggleShowPassword}
        aria-label={showPassword ? 'Hide password' : 'Show password'}
        className="absolute top-1/2 right-2 flex -translate-y-1/2 cursor-pointer items-center text-ink-soft hover:text-ink"
      >
        {showPassword ? <IconEyeOff size={16} /> : <IconEye size={16} />}
      </button>
    </div>
  )
}

function ChangePasswordModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)

  const mutation = useMutation({
    mutationFn: () => atLeast(changePassword(currentPassword, newPassword)),
    onSuccess: () => {
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      onClose()
    },
  })

  const passwordsMatch = newPassword.length >= 8 && newPassword === confirmPassword
  const canSubmit = currentPassword.length > 0 && passwordsMatch && !mutation.isPending

  return (
    <Modal open={open} onClose={onClose} labelledBy="change-password-title">
      <h2 id="change-password-title" className="font-display text-lg font-medium text-ink">
        Change password
      </h2>
      <div className="mt-4 flex flex-col gap-2.5">
        <PasswordFields
          password={currentPassword}
          onChange={setCurrentPassword}
          showPassword={showPassword}
          onToggleShowPassword={() => setShowPassword((v) => !v)}
          placeholder="Current password"
        />
        <PasswordFields
          password={newPassword}
          onChange={setNewPassword}
          showPassword={showPassword}
          onToggleShowPassword={() => setShowPassword((v) => !v)}
          placeholder="New password (min. 8 characters)"
        />
        <PasswordFields
          password={confirmPassword}
          onChange={setConfirmPassword}
          showPassword={showPassword}
          onToggleShowPassword={() => setShowPassword((v) => !v)}
          placeholder="Confirm new password"
        />
        {confirmPassword.length > 0 && !passwordsMatch && (
          <p className="text-xs text-danger">
            {newPassword.length < 8 ? 'At least 8 characters.' : 'Passwords don’t match.'}
          </p>
        )}
        {mutation.isError && (
          <p className="text-xs text-danger">
            {mutation.error instanceof ApiError ? mutation.error.message : 'Something went wrong.'}
          </p>
        )}
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          className="cursor-pointer rounded-md border border-border bg-paper-raised px-4 py-2 text-sm text-ink hover:border-accent"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={!canSubmit}
          onClick={() => mutation.mutate()}
          className="cursor-pointer rounded-md bg-accent-fill px-4 py-2 text-sm text-white hover:bg-accent-fill/90 disabled:opacity-50"
        >
          {mutation.isPending ? 'Saving…' : 'Change password'}
        </button>
      </div>
    </Modal>
  )
}

export function UserSettingsPage() {
  usePageTitle('User Settings')
  const me = useAuth()
  const queryClient = useQueryClient()

  const [name, setName] = useState(me.displayName)
  // Sheet Viewer › Tips: set once "Show tips again" has been pressed here.
  const [tipsReset, setTipsReset] = useState(false)
  // Enter/Escape on the name field both end in a blur (the actual save
  // trigger — see that input's own onBlur) — Escape needs blur to run
  // without saving the just-reverted text. Since `name` is controlled
  // React state, the onBlur closure captured at render time won't see a
  // same-tick setName() before the synchronous blur event fires, so a
  // plain "revert then blur" would still save the stale (pre-revert) text.
  // This ref sidesteps that race: Escape sets it before blurring, onBlur
  // checks it first and skips the save/revert logic it would otherwise run.
  const skipNameSaveRef = useRef(false)
  const [changePasswordOpen, setChangePasswordOpen] = useState(false)

  const renameMutation = useMutation({
    mutationFn: updateMe,
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['auth', 'me'] }),
  })

  const { data: settings, isLoading: settingsLoading } = useQuery({
    queryKey: ['user-settings'],
    queryFn: getUserSettings,
  })
  const updateSettingsMutation = useMutation({
    mutationFn: updateUserSettings,
    onSuccess: (updated) => queryClient.setQueryData(['user-settings'], updated),
  })
  const themePreference = useThemePreference()

  function patchSettings(partial: Partial<UserSettings>) {
    if (!settings) return
    updateSettingsMutation.mutate({ ...settings, ...partial })
  }

  const { data: tags = [] } = useQuery({ queryKey: ['user-tags'], queryFn: listUserTags })
  const { data: practiceStatuses = [] } = useQuery({
    queryKey: ['practice-statuses'],
    queryFn: listPracticeStatuses,
    // Practice order (Want to Learn → Dropped), as everywhere else statuses
    // are listed — also the order of the delete dialog's merge targets.
    select: sortPracticeStatuses,
  })

  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null)
  const [deleteMode, setDeleteMode] = useState<'merge' | 'outright'>('merge')
  const [mergeTargetId, setMergeTargetId] = useState<number | null>(null)

  const listsByResource: Record<UserListResource, Tag[]> = {
    tags,
    'practice-statuses': practiceStatuses,
  }
  const otherItems = deleteTarget
    ? listsByResource[deleteTarget.resource].filter((item) => item.id !== deleteTarget.id)
    : []

  const deleteMutation = useMutation({
    mutationFn: (target: DeleteTarget) =>
      atLeast(deleteUserListItem(target.resource, target.id, mergeTargetId ?? undefined)),
    onSuccess: (_result, target) => {
      const queryKey = target.resource === 'tags' ? ['user-tags'] : ['practice-statuses']
      void queryClient.invalidateQueries({ queryKey })
      setDeleteTarget(null)
    },
  })

  function openDelete(target: DeleteTarget) {
    const others = listsByResource[target.resource].filter((item) => item.id !== target.id)
    setDeleteTarget(target)
    setDeleteMode(others.length > 0 ? 'merge' : 'outright')
    setMergeTargetId(others[0]?.id ?? null)
  }

  return (
    <div className="flex flex-1 flex-col gap-4 p-6 md:px-8">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
        <h1 className="font-display text-xl font-medium text-ink">User Settings</h1>

        <SettingsCard title="Account">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.currentTarget.blur()
                  } else if (event.key === 'Escape') {
                    skipNameSaveRef.current = true
                    setName(me.displayName)
                    event.currentTarget.blur()
                  }
                }}
                onBlur={() => {
                  if (skipNameSaveRef.current) {
                    skipNameSaveRef.current = false
                    return
                  }
                  const trimmed = name.trim()
                  if (trimmed && trimmed !== me.displayName) renameMutation.mutate(trimmed)
                  else setName(me.displayName)
                }}
                // Disabled for OIDC — that identity's name is the IdP's to
                // own and gets re-synced on every login
                // (ClaimOrProvisionOIDCUser), so a local edit here would
                // just be silently overwritten next login; PATCH
                // /api/auth/me rejects it server-side too.
                disabled={me.authMethod === 'oidc'}
                className="w-full rounded-md border border-border bg-paper-raised px-2.5 py-1.5 text-sm text-ink disabled:cursor-not-allowed disabled:bg-paper-sunken disabled:text-ink-soft"
              />
              <p className="mt-1.5 text-xs text-ink-soft">
                {me.authMethod === 'none'
                  ? 'No login required for this server.'
                  : me.authMethod === 'singlepass'
                    ? 'Shared password'
                    : 'Signed in via identity provider'}
              </p>
            </div>
            {me.authMethod === 'singlepass' && (
              <button
                type="button"
                onClick={() => setChangePasswordOpen(true)}
                className="shrink-0 cursor-pointer rounded-md border border-border bg-paper-raised px-3 py-1.5 text-sm whitespace-nowrap text-ink hover:border-accent"
              >
                Change password
              </button>
            )}
          </div>
        </SettingsCard>

        <SettingsCard title="Appearance">
          <SettingsRow
            label="Theme"
            help="Saved on this device only. System follows the device’s own light/dark setting."
            control={<ThemeControl theme={themePreference} onChange={setThemePreference} />}
          />
          <SettingsRow
            label="Dark Mode Scores"
            help="While the dark theme is on, show sheet music as light notes on a dark page, easier on the eyes in a dim room."
            control={
              <Toggle
                checked={settings?.darkModeScores ?? false}
                onChange={(checked) => patchSettings({ darkModeScores: checked })}
                label=""
                id="dark-mode-scores"
                disabled={settingsLoading}
              />
            }
          />
        </SettingsCard>

        <SettingsCard title="Library">
          <SettingsRow
            label="Hide “Books” in sidebar"
            help="Books stay editable and browsable from the Source book link on a piece’s own details page even when hidden here."
            control={
              // Inverse polarity, deliberately: the stored field is
              // showBooksInSidebar (default true — books shown), but this
              // control's own label is the opt-in "Hide" action (default
              // unchecked), same convention "Paginated views" below
              // follows for its own field. Binding `checked` to the raw
              // field directly, without inverting, was a real bug caught
              // via live verification — CLAUDE.md's own forward note on
              // this exact field already flagged the risk.
              <Toggle
                checked={!(settings?.showBooksInSidebar ?? true)}
                onChange={(hidden) => patchSettings({ showBooksInSidebar: !hidden })}
                label=""
                id="hide-books"
              />
            }
          />
          {/* The same setting the sidebar Binders section's ⋯ switches. */}
          <SettingsRow
            label="Binders in sidebar"
            help="Which binders the sidebar’s Binders section lists, at most five: your pinned ones and then the rest by when you last opened them, or only your pinned ones. The section’s ⋯ menu switches it too."
            control={
              <SingleSelect
                ariaLabel="Binders in sidebar"
                size="sm"
                value={settings?.binderSidebarMode ?? 'pinnedFirst'}
                onChange={(next) => patchSettings({ binderSidebarMode: next as BinderSidebarMode })}
                options={[
                  { value: 'pinnedFirst', label: 'Pinned first (default)' },
                  { value: 'onlyPinned', label: 'Only pinned' },
                ]}
              />
            }
          />
          <SettingsRow
            label="Paginated views"
            help="When off, library views scroll continuously instead of using page controls."
            soon
            control={
              <Toggle
                checked={(settings?.contentViewMode ?? 'infinite') === 'paginated'}
                onChange={(checked) =>
                  patchSettings({ contentViewMode: checked ? 'paginated' : 'infinite' })
                }
                label=""
                id="paginated-views"
                disabled
                title="Coming soon — nothing in the app reads this yet"
              />
            }
          />
        </SettingsCard>

        {/* The Sheet Viewer's settings — hidden without the practice
            permission, which is the only way into the viewer. */}
        {hasPermission(me, 'practice') && (
          <SettingsCard title="Sheet Viewer">
            {/* Practice tracking: the viewer's practiced-today marks and
                the record of practiced days. On by default. */}
            <SettingsRow
              label="Track practice"
              help="Mark pieces as practiced today once you’ve spent 30 seconds on them in the Sheet Viewer, and keep a record of the days you practiced each one. Turned off, nothing is marked or recorded, and the Practice page leaves out your week and practiced marks."
              control={
                <Toggle
                  checked={settings?.trackPractice ?? true}
                  onChange={(checked) => patchSettings({ trackPractice: checked })}
                  label=""
                  id="track-practice"
                  disabled={settingsLoading}
                />
              }
            />
            <LearningPaceRow
              pace={settings?.learningPace ?? 'steady'}
              onChange={(learningPace) => patchSettings({ learningPace })}
              tracking={settings?.trackPractice ?? true}
              disabled={settingsLoading}
            />
            <SettingsRow
              label="Ignore double page turns"
              help="A second turn the same way this soon after the last one is ignored, so a double tap or a bouncing pedal doesn’t skip a page. Turning back always works."
              control={
                <SingleSelect
                  ariaLabel="Ignore double page turns"
                  size="sm"
                  value={String(settings?.turnGuardMs ?? TURN_GUARD_DEFAULT)}
                  onChange={(next) => patchSettings({ turnGuardMs: Number(next) as TurnGuardMs })}
                  options={TURN_GUARD_OPTIONS.map((o) => ({
                    value: String(o.value),
                    label: o.value === TURN_GUARD_DEFAULT ? `${o.label} (default)` : o.label,
                  }))}
                />
              }
            />
            {/* Display's page layout defaults; a piece set its own way keeps it. */}
            <SettingsRow
              label="Pages on screen"
              help="On a screen big enough for more than one page, show as many as fit, or one at a time. A piece set its own way in the Sheet Viewer’s Display panel keeps it."
              control={
                <SingleSelect
                  ariaLabel="Pages on screen"
                  size="sm"
                  value={settings?.sheetViewerPages ?? 'auto'}
                  onChange={(next) => patchSettings({ sheetViewerPages: next as 'auto' | 'one' })}
                  options={[
                    { value: 'auto', label: 'As many as fit (default)' },
                    { value: 'one', label: 'One' },
                  ]}
                />
              }
            />
            <SettingsRow
              label="Default page turn"
              help="With more than one page showing, turn by spread or slide one page at a time. A piece set its own way keeps it."
              control={
                <SingleSelect
                  ariaLabel="Turn pages"
                  size="sm"
                  value={settings?.sheetViewerTurn ?? 'spread'}
                  onChange={(next) =>
                    patchSettings({ sheetViewerTurn: next as 'spread' | 'slide' })
                  }
                  options={[
                    { value: 'spread', label: 'By spread (default)' },
                    { value: 'slide', label: 'Slide' },
                  ]}
                />
              }
            />
            {/* The notes banner's default; a piece's own Info switch
                overrides it for that piece. */}
            <SettingsRow
              label="Show practice notes as banner"
              help="For pieces you haven’t set yourself."
              control={
                <Toggle
                  checked={settings?.notesBarDefault ?? false}
                  onChange={(checked) => patchSettings({ notesBarDefault: checked })}
                  label=""
                  id="notes-bar-default"
                  disabled={settingsLoading}
                />
              }
            />
            <SettingsRow
              label="Show hidden colors faintly"
              help="When you hide a color in Annotate, its marks stay on the page as faint gray ghosts, so you can tell something is there; show it again from Annotate’s Layers menu. Turned off, hidden marks don’t show at all."
              control={
                <Toggle
                  checked={settings?.ghostMarks ?? true}
                  onChange={(checked) => patchSettings({ ghostMarks: checked })}
                  label=""
                  id="ghost-marks"
                  disabled={settingsLoading}
                />
              }
            />
            <SettingsRow
              label="Keep the screen awake"
              help="While a piece is open, your device’s screen won’t dim or go to sleep. Turn off to save battery."
              control={
                <Toggle
                  checked={settings?.keepAwake ?? true}
                  onChange={(checked) => patchSettings({ keepAwake: checked })}
                  label=""
                  id="keep-awake"
                  disabled={settingsLoading}
                />
              }
            />
            {/* Tips are counted in this browser (lib/sheetViewerTips.ts):
                they're about this device's taps and gestures. */}
            <SettingsRow
              label="Tips"
              help="The Sheet Viewer explains its taps and tools the first few times you use them, and the Practice page shows where your Practice List is. Show them again from the start, on this device."
              control={
                <button
                  type="button"
                  onClick={() => {
                    resetTips()
                    setTipsReset(true)
                  }}
                  disabled={tipsReset}
                  className="cursor-pointer rounded-lg border border-border bg-paper-raised px-3 py-1.5 text-sm font-medium whitespace-nowrap text-ink hover:border-accent disabled:opacity-50"
                >
                  {tipsReset ? 'Tips will show again' : 'Show tips again'}
                </button>
              }
            />
          </SettingsCard>
        )}

        <SettingsCard title="Your Tags and Practice Status">
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
            <div>
              <p className="mb-1.5 text-xs font-semibold tracking-wide text-ink-soft uppercase">
                Tags
              </p>
              <p className="mb-3 text-xs text-ink-soft">
                Private to your account — not shared with anyone else, even other people using this
                library.
              </p>
              <EditableUserList resource="tags" items={tags} onOpenDelete={openDelete} />
            </div>
            <div>
              <p className="mb-1.5 text-xs font-semibold tracking-wide text-ink-soft uppercase">
                Practice Status
              </p>
              <p className="mb-3 text-xs text-ink-soft">
                The stages a piece moves through as you learn it. Sonneck ships with these five by
                default — rename them to fit your own workflow. Adding your own statuses is coming
                soon.
              </p>
              <EditableUserList
                resource="practice-statuses"
                items={practiceStatuses}
                onOpenDelete={openDelete}
                canAdd={false}
              />
            </div>
          </div>
        </SettingsCard>
      </div>

      <ChangePasswordModal open={changePasswordOpen} onClose={() => setChangePasswordOpen(false)} />

      <Modal
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        labelledBy="list-delete-title"
        footer={
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              className="cursor-pointer rounded-md border border-border bg-paper-raised px-4 py-2 text-sm text-ink hover:border-accent"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={
                (deleteMode === 'merge' && mergeTargetId === null) || deleteMutation.isPending
              }
              onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget)}
              className="cursor-pointer rounded-md bg-danger-fill px-4 py-2 text-sm text-white hover:bg-danger-fill-strong disabled:opacity-40"
            >
              {deleteMutation.isPending
                ? 'Working…'
                : deleteMode === 'merge'
                  ? 'Merge and delete'
                  : 'Delete outright'}
            </button>
          </div>
        }
      >
        {deleteTarget && (
          <>
            <h2 id="list-delete-title" className="font-display text-lg font-medium text-ink">
              Delete “{deleteTarget.name}”?
            </h2>
            <p className="mt-1 text-sm text-ink-soft">
              {deleteTarget.resource === 'tags'
                ? 'Choose what happens to pieces already tagged with it.'
                : 'Choose what happens to pieces already set to this status.'}
            </p>

            <div
              className="mt-4 flex flex-col gap-3"
              role="radiogroup"
              aria-label="Delete or merge"
            >
              {otherItems.length > 0 && (
                <label
                  className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3.5 ${
                    deleteMode === 'merge'
                      ? 'border-accent bg-accent-soft'
                      : 'border-border bg-paper-raised hover:border-accent/50'
                  }`}
                >
                  <Radio
                    checked={deleteMode === 'merge'}
                    onChange={() => setDeleteMode('merge')}
                    className="mt-1"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="font-display font-medium text-ink">
                      Merge into another {deleteTarget.resource === 'tags' ? 'tag' : 'status'}
                    </p>
                    <p className="text-sm text-ink-soft">
                      Every piece {deleteTarget.resource === 'tags' ? 'tagged' : 'set to'} “
                      {deleteTarget.name}” will be moved to this one instead.
                    </p>
                    {deleteMode === 'merge' && (
                      <SingleSelect
                        ariaLabel="Merge into"
                        size="sm"
                        className="mt-2 max-w-xs"
                        value={mergeTargetId == null ? '' : String(mergeTargetId)}
                        onChange={(next) => setMergeTargetId(Number(next))}
                        options={otherItems.map((item) => ({
                          value: String(item.id),
                          label: item.name || '(untitled)',
                        }))}
                      />
                    )}
                  </div>
                </label>
              )}
              <label
                className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3.5 ${
                  deleteMode === 'outright'
                    ? 'border-accent bg-accent-soft'
                    : 'border-border bg-paper-raised hover:border-accent/50'
                }`}
              >
                <Radio
                  checked={deleteMode === 'outright'}
                  onChange={() => setDeleteMode('outright')}
                  className="mt-1"
                />
                <div className="min-w-0 flex-1">
                  <p className="font-display font-medium text-ink">Delete outright</p>
                  <p className="text-sm text-ink-soft">
                    {deleteTarget.resource === 'tags'
                      ? `Pieces tagged “${deleteTarget.name}” will just lose that tag — nothing else is affected.`
                      : `Pieces set to “${deleteTarget.name}” will just have no practice status — nothing else is affected.`}
                  </p>
                </div>
              </label>
            </div>
          </>
        )}
      </Modal>
    </div>
  )
}
