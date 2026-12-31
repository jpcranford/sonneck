import type { ReactNode } from 'react'
import { IconHeartFilled } from '@tabler/icons-react'
import { splitLastWord } from '../lib/splitLastWord'

// A title that can wrap, with its favorite heart (and a badge) after it. They
// share a box with the title's last word, so they stay beside it when the
// title takes a second line, rather than dropping to a line of their own.
export function TitleWithMarks({
  title,
  favorite,
  badge,
}: {
  title: string
  favorite: boolean
  badge?: ReactNode
}) {
  if (!favorite && !badge) return title
  const [start, lastWord] = splitLastWord(title)
  return (
    <>
      {start}
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        {lastWord}
        {favorite && (
          <span className="text-accent" title="Favorite">
            <IconHeartFilled size={13} />
          </span>
        )}
        {badge}
      </span>
    </>
  )
}
