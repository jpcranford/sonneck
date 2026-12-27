import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { useForm } from 'react-hook-form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  IconAlertTriangle,
  IconBrandWikipedia,
  IconCameraFilled,
  IconCheck,
  IconCloudDownload,
  IconCloudOff,
  IconExternalLink,
  IconLoader2,
  IconX,
} from '@tabler/icons-react'
import { getPerson, updatePerson } from '../api/people'
import { useFreshOnOpen } from '../hooks/useFreshOnOpen'
import { searchWikipedia, type WikipediaSearchResult } from '../api/wikipedia'
import { ApiError } from '../api/client'
import { afterMinDuration } from '../lib/minDuration'
import type { Person, PersonWriteRequest } from '../api/types'
import { Modal } from './Modal'
import { PersonAvatar } from './PersonAvatar'
import { UploadPortraitModal } from './UploadPortraitModal'
import { useAnchoredPanel } from '../hooks/useAnchorRect'
import { isMultilineField } from '../lib/multilineField'
import { personAutofill, type PersonFill } from '../lib/personAutofill'
import { refreshAfterSave } from '../lib/refreshAfterSave'
import { MarkdownHint } from './MarkdownHint'
import { counted } from '../lib/localeFormat'
import { useResultsPanel } from '../hooks/useResultsPanel'

// The real Edit Person modal (approved mockup: EditPersonModalMockup.tsx,
// /mockup/edit-person-modal, left intact as a standing reference).
// Deliberately minimal — Name/Biography/Birth year/Death year, same 4
// fields as always.
//
// Portrait editing has a second trigger here alongside Person Details'
// own camera badge: `size="lg"` (same as EditBookModal.tsx and
// EditPieceModal.tsx — `xl` leaves zero side margin at iPad portrait's
// 768px viewport), a small `PersonAvatar` pinned to the left with a plain
// "Change Portrait" button underneath opening the already-built
// `UploadPortraitModal` (crop/zoom, real Wikipedia image search) — the
// exact same modal Person Details' own camera badge already opens, just
// nested here too rather than only reachable from the avatar itself.
//
// Wikipedia search-and-pick autofill mirrors the mockup's own interaction
// exactly — NOT a single-click instant fill like ImslpAutofillButton: an
// IMSLP number is a precise identifier resolving to exactly one
// work/file, but a person's *name* searched against Wikipedia is
// inherently ambiguous (the same ambiguity Upload Portrait's own
// Wikipedia search has to solve for the portrait image itself — "Chopin
// (crater)"/"Chopin Airport" alongside the real composer). Clicking the
// cloud icon opens a real disambiguation results panel; the human still
// has to confirm which article is the right person before anything gets
// filled.

interface EditPersonModalProps {
  person: Person
  open: boolean
  onClose: () => void
}

interface FormValues {
  name: string
  bio: string
  birthYear: string
  deathYear: string
}

function personToFormValues(person: Person): FormValues {
  return {
    name: person.name,
    bio: person.bio ?? '',
    birthYear: person.birthYear != null ? String(person.birthYear) : '',
    deathYear: person.deathYear != null ? String(person.deathYear) : '',
  }
}

function toIntOrNull(value: string): number | null {
  if (value.trim() === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

function formValuesToWriteRequest(data: FormValues): PersonWriteRequest {
  return {
    name: data.name,
    bio: data.bio || null,
    birthYear: toIntOrNull(data.birthYear),
    deathYear: toIntOrNull(data.deathYear),
  }
}

type SaveState = 'idle' | 'saving' | 'saved'
// Same fixed "Saved" display window as EditBookModal.tsx's own version of
// this — the PATCH itself isn't on a timer, just this confirmation beat.
const SAVED_DISPLAY_MS = 900
// How long a just-autofilled field's ring stays visible — matches the
// real ImslpAutofillButton callers' own ~2.4s clear.
const HIGHLIGHT_MS = 2400

// Same faint tones as the real ImslpAutofillButton.tsx (ink-faint /
// ink-fainter, never a translucent opacity utility). Sits inside the
// Name field itself — the thing that actually drives the search, since a
// person has no separate numeric identifier the way IMSLP does — same
// right-aligned/vertically-centered placement convention as a password
// field's show/hide toggle. Both the Wikipedia brand mark and the cloud/
// status icon live inside ONE button, a single click target, not a
// decorative icon beside a separate clickable one.
function WikipediaAutofillButton({
  state,
  valid,
  onClick,
}: {
  state: 'idle' | 'searching' | 'open'
  valid: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={(event) => {
        // Safari doesn't focus a button on a click; the keys need it here.
        event.currentTarget.focus()
        onClick()
      }}
      // Not disabled while it searches: that would drop the keyboard focus,
      // which the results' arrow keys start from.
      disabled={!valid}
      aria-busy={state === 'searching'}
      aria-label={
        valid ? 'Search Wikipedia to autofill blank fields' : 'Type a name to search Wikipedia'
      }
      title={
        valid ? 'Search Wikipedia to autofill blank fields' : 'Type a name to search Wikipedia'
      }
      className={`absolute top-1/2 right-2.5 flex -translate-y-1/2 items-center gap-1 ${
        valid ? 'cursor-pointer text-ink-faint hover:text-accent' : 'text-ink-fainter'
      }`}
    >
      <IconBrandWikipedia size={15} className="shrink-0" aria-hidden="true" />
      {!valid && <IconCloudOff size={16} />}
      {valid && state !== 'searching' && <IconCloudDownload size={16} />}
      {valid && state === 'searching' && (
        <IconLoader2 size={16} className="animate-spin text-ink-soft" />
      )}
    </button>
  )
}

export function EditPersonModal({ person, open, onClose }: EditPersonModalProps) {
  const queryClient = useQueryClient()
  const [saveState, setSaveState] = useState<SaveState>('idle')
  const [uploadPortraitOpen, setUploadPortraitOpen] = useState(false)
  // Stable reference, not an inline arrow at the call site below — an
  // inline `() => setUploadPortraitOpen(false)` is a new function every
  // render, and this component re-renders on every Name keystroke
  // (watch('name') for the Wikipedia autofill). That churn made
  // UploadPortraitModal's own internal Modal re-run its Escape-listener
  // effect (deps [open, onClose]) constantly — harmless on its own, but a
  // real, reproducible bug once both modals are open at once: pressing
  // Escape fires this outer Modal's own listener first,
  // whose onClose triggers a synchronous-ish re-render here, which tears
  // down and re-adds UploadPortraitModal's listener *during* the same
  // native event dispatch pass — removing a listener mid-dispatch means
  // the browser never calls it for that event. Net effect: Escape closed
  // the *background* Edit Person modal while the actively-open Upload
  // Portrait modal on top of it stayed open, exactly backwards from what
  // Escape should do. A stable callback stops the effect from churning on
  // unrelated renders, so the listener stays attached and actually fires.
  const closeUploadPortrait = useCallback(() => setUploadPortraitOpen(false), [])
  // Captured right before mutate() fires, read in onSuccess — see
  // lib/minDuration.ts: this app's mutations round-trip in ~1-15ms against
  // the local SQLite backend, faster than a browser paint, so without this
  // the stripe animation below would never actually be seen.
  const saveStartedAtRef = useRef(0)
  // What picking a Wikipedia result last put in each field (lib/personAutofill.ts).
  const lastFillRef = useRef<PersonFill>({})
  const {
    register,
    handleSubmit,
    watch,
    getValues,
    setValue,
    reset,
    formState: { errors },
  } = useForm<FormValues>({ defaultValues: personToFormValues(person) })

  useEffect(() => {
    if (open) {
      reset(personToFormValues(person))
      lastFillRef.current = {}
      // Guards a narrow but real edge case, same as EditBookModal.tsx's
      // own identical effect: closing the modal while a save is genuinely
      // in flight leaves saveState at 'saving', and this component stays
      // mounted across that close — without this, reopening before that
      // earlier request resolves would show a stale "Saving…" animation
      // for a session that hasn't submitted anything yet. This is a real
      // external-trigger sync (the `open` prop toggling), not a same-
      // render feedback loop — see Modal.tsx/EditBookModal.tsx for the
      // same reasoning and precedent. No eslint-disable needed here:
      // adding watch()/getValues()/setValue() above (for the Wikipedia
      // autofill) already puts this component on react-hooks/
      // incompatible-library's bail-out path, which also stops
      // react-hooks/set-state-in-effect from analyzing it — same gotcha
      // already documented for EditBookModal.tsx/EditPieceModal.tsx
      // (CLAUDE.md's own "React lint gotchas" entry).
      setSaveState('idle')
    }
    // Deliberately `person.id`, not `person` itself — the nested
    // UploadPortraitModal's own success handler
    // calls `queryClient.setQueryData(['person', personId], updated)`,
    // which gives PersonDetailsPage's `person` query a new object
    // reference the instant a portrait upload finishes, while this modal
    // is still open. With the full `person` object as a dependency, that
    // reference change alone re-ran this effect and called `reset()` with
    // it — silently discarding whatever the user had already typed into
    // Name/Biography/Birth year/Death year (all still holding the
    // pre-upload DB values, since the portrait endpoint doesn't touch
    // them) mid-edit, purely because the *other* modal succeeded.
    // Depending on `person.id` instead means this only resets on a real
    // "just opened" transition (`open` flips) or a genuinely different
    // person, never on an unrelated cache write to the same person.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, person.id, reset])

  // The form starts from the person as the server has it now, not the
  // opening page's copy (hooks/useFreshOnOpen); fields locked until then.
  // Only on open — a portrait upload's cache write while open still never
  // resets the form (see above).
  const loadingFresh = useFreshOnOpen(
    open,
    ['person', person.id],
    () => getPerson(person.id),
    (fresh) => reset(personToFormValues(fresh)),
  )

  const name = watch('name')
  const isValidName = name.trim() !== ''

  // Anchors the results panel (see the portal below) — the Name field's
  // own wrapper, not the input itself, same reasoning TagComboBox.tsx's
  // own wrapperRef uses.
  const anchorRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const [wikiState, setWikiState] = useState<'idle' | 'searching' | 'open'>('idle')
  const [wikiResults, setWikiResults] = useState<WikipediaSearchResult[]>([])
  const [wikiFilledFields, setWikiFilledFields] = useState<Set<string>>(new Set())

  const wikiSearchMutation = useMutation({
    meta: { readOnly: true },
    mutationFn: (query: string) => searchWikipedia(query),
    onSuccess: (results) => {
      setWikiResults(results)
      setWikiState('open')
    },
    onError: () => setWikiState('idle'),
  })

  // The results panel renders through a portal to document.body with
  // JS-computed position: fixed coordinates — not position: absolute
  // inside the field's own wrapper — for the exact same reason
  // TagComboBox.tsx's own dropdown needed this fix: this modal's dialog
  // has overflow-hidden for its rounded corners, which clips ANY
  // absolutely-positioned descendant regardless of that descendant's own
  // `position` value, unless it's moved out of that DOM subtree
  // entirely. z-[60] for the same reason too — higher than Modal's own
  // z-50, so the results panel isn't painted underneath the dialog's
  // footer.
  const panelStyle = useAnchoredPanel(anchorRef, wikiState === 'open', 'below')

  function handleSearchClick() {
    if (!isValidName || wikiState === 'searching') return
    if (wikiState === 'open') {
      setWikiState('idle')
      return
    }
    setWikiState('searching')
    wikiSearchMutation.mutate(name.trim())
  }

  function pickResult(result: WikipediaSearchResult) {
    // Blank fields, and any still holding what the last pick filled in, so a
    // wrong first pick can be corrected; never one that was typed in.
    const fill = personAutofill(getValues(), lastFillRef.current, result)
    lastFillRef.current = { ...lastFillRef.current, ...fill }
    for (const field of ['bio', 'birthYear', 'deathYear'] as const) {
      const value = fill[field]
      if (value !== undefined) setValue(field, value)
    }
    setWikiFilledFields(new Set(Object.keys(fill)))
    setWikiState('idle')
    window.setTimeout(() => setWikiFilledFields(new Set()), HIGHLIGHT_MS)
  }

  const litResult = useResultsPanel({
    open: wikiState === 'open',
    results: wikiResults,
    within: [anchorRef, panelRef],
    onPick: pickResult,
    onClose: () => setWikiState('idle'),
  })

  const saveMutation = useMutation({
    mutationFn: (data: FormValues) => {
      saveStartedAtRef.current = Date.now()
      return updatePerson(person.id, formValuesToWriteRequest(data))
    },
    onSuccess: (updated) => {
      // Broad invalidation — a name change ripples into every piece/book
      // crediting this person (their credit resolves live, no
      // denormalization, same reasoning as a Book field edit fanning out
      // to its pieces).
      queryClient.invalidateQueries({ queryKey: ['people'] })
      refreshAfterSave(queryClient, 'person', updated)
      queryClient.invalidateQueries({ queryKey: ['pieces'] })
      queryClient.invalidateQueries({ queryKey: ['piece'] })
      queryClient.invalidateQueries({ queryKey: ['books'] })
      afterMinDuration(saveStartedAtRef.current, () => {
        setSaveState('saved')
        setTimeout(() => {
          setSaveState('idle')
          onClose()
        }, SAVED_DISPLAY_MS)
      })
    },
    onError: () => setSaveState('idle'),
  })

  function onSubmit(data: FormValues) {
    if (loadingFresh) return
    setSaveState('saving')
    saveMutation.mutate(data)
  }

  // Shift+Enter saves from anywhere in the form — same convention as every
  // other edit modal in this app.
  function handleFormKeyDown(event: ReactKeyboardEvent<HTMLFormElement>) {
    // A line break in a description/notes field, never a save.
    if (isMultilineField(event.target)) return
    if (event.key === 'Enter' && event.shiftKey) {
      event.preventDefault()
      handleSubmit(onSubmit)()
    }
  }

  const saving = saveState !== 'idle'

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        labelledBy="edit-person-title"
        // lg, not xl — matches EditPieceModal.tsx's own size (see
        // EditBookModal.tsx's identical comment): at exactly
        // iPad-portrait's 768px viewport, an xl (max-w-3xl = 768px) modal
        // has zero margin on either side.
        size="lg"
        header={
          <div className="-mx-6 flex items-start justify-between gap-4 border-b border-border px-6 pb-4">
            <div>
              <h2 id="edit-person-title" className="font-display text-2xl font-medium text-ink">
                Edit person
              </h2>
              <p className="text-sm text-ink-soft">{person.name}</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="mt-1 shrink-0 cursor-pointer text-ink-soft hover:text-accent"
            >
              <IconX size={22} />
            </button>
          </div>
        }
        footer={
          <div className="flex flex-col gap-2">
            {saveMutation.isError && (
              <p className="flex items-center gap-2 text-sm text-danger">
                <IconAlertTriangle size={16} />
                {saveMutation.error instanceof ApiError
                  ? saveMutation.error.message
                  : 'Could not save. Please try again.'}
              </p>
            )}
            {person.pieceCount > 0 && (
              <p
                className={`text-right text-xs text-ink-soft transition-opacity ${saving ? 'opacity-0' : 'opacity-100'}`}
              >
                Saving will update {counted(person.pieceCount, 'piece')}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={saving}
                className="cursor-pointer rounded-md border border-border bg-paper-raised px-4 py-2 font-display font-medium text-ink hover:border-accent disabled:opacity-45"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="edit-person-form"
                disabled={saving || loadingFresh}
                className="relative flex min-w-[130px] shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-md bg-accent-fill px-4 py-2 font-display font-medium whitespace-nowrap text-white"
              >
                {saveState === 'saving' && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-0 -left-14 w-[calc(100%+56px)] animate-stripe-move bg-[length:56px_56px] [background-image:repeating-linear-gradient(45deg,rgba(255,255,255,0.3)_0,rgba(255,255,255,0.3)_10px,transparent_10px,transparent_20px)] will-change-transform motion-reduce:animate-none motion-reduce:opacity-60"
                  />
                )}
                <span className="relative z-10 flex items-center gap-1.5">
                  {saveState === 'idle' && 'Save'}
                  {saveState === 'saving' && 'Saving…'}
                  {saveState === 'saved' && (
                    <>
                      <IconCheck size={15} />
                      Saved
                    </>
                  )}
                </span>
              </button>
            </div>
          </div>
        }
      >
        <form
          id="edit-person-form"
          onSubmit={handleSubmit(onSubmit)}
          onKeyDown={handleFormKeyDown}
          className="flex flex-col gap-7 sm:flex-row sm:items-start"
        >
          {/* Locked while the latest copy loads (useFreshOnOpen); `contents`
              keeps the form's own flex layout. */}
          <fieldset disabled={loadingFresh} className="contents">
            {/* Portrait column — same "small thumb pinned to the side, plain
            trigger button underneath" shape as BookUploadAboutStep.tsx's
            own cover-preview column. Fixed w-[150px] at every breakpoint,
            not just sm: — an oval avatar stretched to a mobile viewport's
            full width looked oversized/orphaned in testing, unlike a 2:3
            page thumb at the same size; centered via mx-auto/sm:mx-0 when
            stacked. Not sticky — this modal's own field list is short
            enough it rarely scrolls. */}
            <div className="mx-auto flex w-[150px] shrink-0 flex-col gap-2.5 sm:mx-0">
              <PersonAvatar person={person} className="w-full shadow-sm" />
              <button
                type="button"
                onClick={() => setUploadPortraitOpen(true)}
                className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border border-border bg-paper-raised px-3 py-2 text-sm text-ink hover:border-accent"
              >
                <IconCameraFilled size={14} />
                Change portrait
              </button>
            </div>

            <div className="flex min-w-0 flex-1 flex-col gap-4">
              <div className="flex min-w-0 flex-col gap-1">
                <label htmlFor="f-name" className="text-sm text-ink-soft">
                  Name <span className="text-ink-faint italic">(Required)</span>
                </label>
                {/* relative + pr-12 reserves room for the button — wider than a
                single-icon autofill button, since this one renders two
                icons (Wikipedia brand mark + cloud/status) side by side. */}
                <div ref={anchorRef} className="relative">
                  <input
                    id="f-name"
                    className="w-full min-w-0 rounded-md border border-border bg-paper-raised px-3 py-2 pr-12 text-ink"
                    {...register('name', {
                      required: 'Name is required.',
                      maxLength: 255,
                      // Results for the name as it was no longer apply.
                      onChange: () => setWikiState((state) => (state === 'open' ? 'idle' : state)),
                    })}
                  />
                  <WikipediaAutofillButton
                    state={wikiState}
                    valid={isValidName}
                    onClick={handleSearchClick}
                  />
                </div>
                {errors.name && <p className="text-sm text-danger">{errors.name.message}</p>}
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="f-bio" className="text-sm text-ink-soft">
                  Biography
                </label>
                <MarkdownHint
                  className={`transition-shadow duration-700 ${
                    wikiFilledFields.has('bio') ? 'ring-2 ring-accent-on-dark' : ''
                  }`}
                >
                  <textarea
                    id="f-bio"
                    rows={5}
                    className="px-3 pt-2 pb-1 text-ink bg-transparent outline-none focus-visible:outline-none"
                    {...register('bio')}
                  />
                </MarkdownHint>
              </div>

              <div className="flex flex-col gap-3 min-[400px]:flex-row">
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <label htmlFor="f-birth-year" className="text-sm text-ink-soft">
                    Birth year
                  </label>
                  <input
                    id="f-birth-year"
                    inputMode="numeric"
                    className={`w-full min-w-0 rounded-md border border-border bg-paper-raised px-3 py-2 text-ink transition-shadow duration-700 ${
                      wikiFilledFields.has('birthYear') ? 'ring-2 ring-accent-on-dark' : ''
                    }`}
                    {...register('birthYear')}
                  />
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <label htmlFor="f-death-year" className="text-sm text-ink-soft">
                    Death year
                  </label>
                  <input
                    id="f-death-year"
                    inputMode="numeric"
                    className={`w-full min-w-0 rounded-md border border-border bg-paper-raised px-3 py-2 text-ink transition-shadow duration-700 ${
                      wikiFilledFields.has('deathYear') ? 'ring-2 ring-accent-on-dark' : ''
                    }`}
                    {...register('deathYear')}
                  />
                </div>
              </div>
            </div>
          </fieldset>
        </form>

        {wikiState === 'open' &&
          panelStyle &&
          createPortal(
            <div
              ref={panelRef}
              style={panelStyle}
              className="z-[60] max-h-72 overflow-y-auto rounded-md border border-border bg-paper-raised py-1 shadow-lg"
            >
              {wikiResults.length === 0 && (
                <p className="px-3 py-2.5 text-sm text-ink-soft italic">
                  No Wikipedia results found.
                </p>
              )}
              {/* No "not this one" hint on a result missing birth/death
                years — the mockup's own fixture data (crater/airport
                noise) made that a reliable signal by construction, but it
                isn't one against real Wikipedia search results: a real,
                legitimate, possibly-correct person can come back with
                birthYear/deathYear both null (e.g. "Randy Hall," a real
                musician/producer, whose own lead paragraph doesn't state a
                year in the parseable format internal/wikipedia's
                heuristic looks for). Flagging a real candidate as "not
                this one" on a parsing miss is actively misleading, not
                merely unhelpful. `result.description` (the actual
                disambiguator, always shown) still does the real work
                here — this hint was always a bonus nudge on top of it,
                never load-bearing. */}
              {wikiResults.map((result, i) => (
                <button
                  key={result.title}
                  type="button"
                  // Keyboard focus stays where it was, as in the other dropdowns.
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => pickResult(result)}
                  ref={
                    i === litResult ? (el) => el?.scrollIntoView({ block: 'nearest' }) : undefined
                  }
                  className={`flex w-full cursor-pointer items-center gap-3 px-3 py-2.5 text-left hover:bg-paper-hover ${
                    i === litResult ? 'bg-paper-hover' : ''
                  }`}
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-ink-soft text-paper">
                    <IconExternalLink size={14} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-display text-sm font-medium text-ink">
                      {result.title}
                    </span>
                    {/* line-clamp-2, not truncate (single line) — one line
                      routinely isn't enough to actually disambiguate two
                      similarly-titled results, and the backend fetches a
                      second sentence specifically to fill this
                      (internal/wikipedia.Search's own exsentences=2). */}
                    <span className="line-clamp-2 text-xs text-ink-soft">{result.description}</span>
                  </span>
                </button>
              ))}
            </div>,
            document.body,
          )}
      </Modal>

      {/* A true sibling, not nested inside the Modal above's own JSX
          children — Modal.tsx's dialog box applies `scale-*` (a CSS
          transform) during its open/close transition, which establishes a
          new containing block for any `position: fixed` descendant. A
          second Modal nested inside would compute its own `fixed inset-0`
          against that transformed box instead of the real viewport — the
          same class of bug CLAUDE.md already documents for a sticky
          ancestor trapping a fixed lightbox. Rendering it here instead
          sidesteps that entirely. */}
      <UploadPortraitModal
        open={uploadPortraitOpen}
        onClose={closeUploadPortrait}
        personId={person.id}
        personName={person.name}
      />
    </>
  )
}
