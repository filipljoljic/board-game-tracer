import { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { auth } from '@/auth'
import { prisma } from '@/lib/db'
import { LeagueStats } from '@/components/league-stats'
import type { LeaguePlayer, LeagueSession } from '@/lib/league-stats'

export const metadata: Metadata = {
  title: 'League Standings',
  description: 'Standings across your groups, with the option to leave games out of the count.',
}

const parseIds = (value: string | string[] | undefined) =>
  (Array.isArray(value) ? value.join(',') : value ?? '').split(',').filter(Boolean)

export default async function LeaguePage({
  searchParams,
}: {
  searchParams: Promise<{ groups?: string | string[]; exclude?: string | string[] }>
}) {
  const session = await auth()
  if (!session?.user?.id) redirect('/login')

  const [params, groups] = await Promise.all([
    searchParams,
    // Only groups the signed-in user belongs to, with every session they hold.
    prisma.group.findMany({
      where: { members: { some: { userId: session.user.id } } },
      select: {
        id: true,
        name: true,
        sessions: {
          select: {
            id: true,
            playedAt: true,
            game: { select: { id: true, name: true } },
            players: {
              select: {
                userId: true,
                placement: true,
                pointsAwarded: true,
                user: { select: { name: true, username: true } },
              },
            },
          },
        },
      },
    }),
  ])

  const players = new Map<string, LeaguePlayer>()
  const sessions: LeagueSession[] = []
  for (const group of groups) {
    for (const s of group.sessions) {
      for (const p of s.players) {
        if (!players.has(p.userId)) players.set(p.userId, { id: p.userId, name: p.user.name || p.user.username })
      }
      sessions.push({
        id: s.id,
        groupId: group.id,
        gameId: s.game.id,
        gameName: s.game.name,
        playedAt: s.playedAt.toISOString(),
        results: s.players.map((p) => ({ userId: p.userId, placement: p.placement, points: p.pointsAwarded })),
      })
    }
  }

  // Groups in the order they were played, so seasons read left to right.
  const firstPlayed = (groupId: string) =>
    sessions.filter((s) => s.groupId === groupId).reduce((min, s) => (s.playedAt < min ? s.playedAt : min), '9999')
  const leagueGroups = groups
    .filter((g) => g.sessions.length > 0)
    .sort((a, b) => firstPlayed(a.id).localeCompare(firstPlayed(b.id)))
    .map((g) => ({ id: g.id, name: g.name, sessionCount: g.sessions.length }))

  // Start on the groups in the link, or else on the group played most recently.
  const requested = parseIds(params.groups).filter((id) => leagueGroups.some((g) => g.id === id))
  const latest = [...sessions].sort((a, b) => b.playedAt.localeCompare(a.playedAt))[0]
  const initialGroupIds = requested.length ? requested : latest ? [latest.groupId] : []

  return (
    <main className="container mx-auto px-4 md:px-6 py-6 md:py-10">
      <LeagueStats
        groups={leagueGroups}
        players={[...players.values()]}
        sessions={sessions}
        initialGroupIds={initialGroupIds}
        initialExcludedGameIds={parseIds(params.exclude)}
      />
    </main>
  )
}
