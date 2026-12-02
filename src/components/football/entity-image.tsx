import { useState } from 'react'
import { Shield, Trophy, UserRound } from 'lucide-react'
import type { FootballRow } from '@/hooks/use-football'

type EntityKind = 'leagues' | 'teams' | 'players'
const icons = { players: UserRound, teams: Shield, leagues: Trophy }

export function EntityImage({ kind, row }: { kind: EntityKind; row: FootballRow }) {
  const [failedUrl, setFailedUrl] = useState<string>()
  const Icon = icons[kind]
  const image = typeof row.image_url === 'string' &&
    /^https:\/\/(upload|thumb)\.wikimedia\.org\/wikipedia\/commons\//.test(row.image_url)
    ? row.image_url : undefined
  const ready = image && image !== failedUrl && row.file_page && row.license_url && row.license_name

  return <figure className="w-24 shrink-0 sm:w-28">
    <div className="grid aspect-square w-full place-items-center overflow-hidden rounded-lg border bg-muted text-muted-foreground">
      {ready
        ? <img src={image} width={112} height={112} loading="lazy" decoding="async" referrerPolicy="no-referrer"
            alt="" className="size-full object-contain" onError={() => setFailedUrl(image)} />
        : <Icon aria-hidden="true" className="size-10" />}
    </div>
    {ready && <figcaption className="mt-1 break-words text-[11px] leading-tight text-muted-foreground">
      <a className="underline" href={String(row.file_page)}>{row.artist || 'Wikimedia Commons'}</a>
      {' · '}<a className="underline" href={String(row.license_url)}>{row.license_name}</a>
    </figcaption>}
  </figure>
}
