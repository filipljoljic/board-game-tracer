'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Trophy } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { cn } from '@/lib/utils'
import {
  computeStandings,
  filterSessions,
  listGames,
  sortSessions,
  type LeaguePlayer,
  type LeagueSession,
  type PlayerStanding,
} from '@/lib/league-stats'

interface LeagueGroup {
  id: string
  name: string
  sessionCount: number
}

interface LeagueStatsProps {
  groups: LeagueGroup[]
  players: LeaguePlayer[]
  sessions: LeagueSession[]
  initialGroupIds: string[]
  initialExcludedGameIds: string[]
}

const PLAYER_COLORS = ['#2f6fde', '#d9661a', '#b93d8c', '#a9820a', '#1b9a6c', '#7a55d6', '#d14343', '#4a8fa8']
const PLACE_STYLES = ['bg-yellow-400 text-black', 'bg-slate-300 text-black', 'bg-amber-600 text-white', 'bg-muted text-muted-foreground']
const PLACE_LABELS = ['1st', '2nd', '3rd', '4th+']

// Fixed locale and time zone so the server and the browser render the same text.
const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

function toggle(set: Set<string>, id: string): Set<string> {
  const next = new Set(set)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  return next
}

function Chip({ pressed, onClick, children, testId }: { pressed: boolean; onClick: () => void; children: React.ReactNode; testId?: string }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      data-testid={testId}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        pressed ? 'bg-primary text-primary-foreground border-primary' : 'text-muted-foreground line-through hover:bg-accent'
      )}
    >
      {children}
    </button>
  )
}

function PlayerName({ player, color }: { player: LeaguePlayer; color: string }) {
  return (
    <Link href={`/players/${player.id}`} className="inline-flex items-center gap-2 font-medium hover:underline">
      <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: color }} />
      {player.name}
    </Link>
  )
}

export function LeagueStats({ groups, players, sessions, initialGroupIds, initialExcludedGameIds }: LeagueStatsProps) {
  const [groupIds, setGroupIds] = useState(() => new Set(initialGroupIds))
  const [excluded, setExcluded] = useState(() => new Set(initialExcludedGameIds))

  // Keep the selection in the address bar so a view can be bookmarked or sent to the group.
  useEffect(() => {
    const params = new URLSearchParams()
    if (groupIds.size) params.set('groups', [...groupIds].join(','))
    if (excluded.size) params.set('exclude', [...excluded].join(','))
    const query = params.toString()
    window.history.replaceState(null, '', query ? `/league?${query}` : '/league')
  }, [groupIds, excluded])

  const view = useMemo(() => {
    const inGroups = sortSessions(filterSessions(sessions, groupIds))
    const counted = inGroups.filter((s) => !excluded.has(s.gameId))
    // Only people who played in the selected groups get a row.
    const playerIds = new Set(inGroups.flatMap((s) => s.results.map((r) => r.userId)))
    const viewPlayers = players.filter((p) => playerIds.has(p.id))
    const selectedGroups = groups.filter((g) => groupIds.has(g.id))
    return {
      inGroups,
      counted,
      games: listGames(inGroups),
      selectedGroups,
      standings: computeStandings(counted, viewPlayers),
      allGamesStandings: computeStandings(inGroups, viewPlayers),
      perGroup: selectedGroups.map((group) => {
        const groupSessions = counted.filter((s) => s.groupId === group.id)
        return { group, count: groupSessions.length, standings: computeStandings(groupSessions, viewPlayers) }
      }),
    }
  }, [groups, players, sessions, groupIds, excluded])

  const colors = useMemo(() => {
    const sorted = [...players].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
    return Object.fromEntries(sorted.map((p, i) => [p.id, PLAYER_COLORS[i % PLAYER_COLORS.length]]))
  }, [players])

  if (groups.length === 0) {
    return (
      <div className="text-center py-12" data-testid="league-empty">
        <div className="mx-auto w-16 h-16 rounded-full bg-muted flex items-center justify-center mb-4">
          <Trophy className="h-8 w-8 text-muted-foreground" />
        </div>
        <h1 className="text-lg font-semibold mb-2">No sessions yet</h1>
        <p className="text-sm text-muted-foreground mb-6">Record a game session in one of your groups to see league standings.</p>
        <Button asChild>
          <Link href="/sessions/new">Record Session</Link>
        </Button>
      </div>
    )
  }

  const { inGroups, counted, games, selectedGroups, standings, allGamesStandings, perGroup } = view
  const groupName = Object.fromEntries(groups.map((g) => [g.id, g.name]))
  const playerName = Object.fromEntries(players.map((p) => [p.id, p.name]))
  const activeExcluded = games.filter((g) => excluded.has(g.id))
  const filtered = activeExcluded.length > 0
  const leader = standings[0]
  const runnerUp = standings[1]

  let status = 'Pick at least one group.'
  if (groupIds.size > 0 && counted.length === 0) status = 'No sessions counted. Switch a game back on.'
  else if (leader && counted.length > 0) {
    status = `${counted.length} of ${inGroups.length} sessions counted. `
    status +=
      runnerUp && runnerUp.points === leader.points
        ? `${leader.player.name} and ${runnerUp.player.name} are level on ${leader.points} points.`
        : `${leader.player.name} leads with ${leader.points} points${runnerUp ? `, ${leader.points - runnerUp.points} ahead of ${runnerUp.player.name}` : ''}.`
  }

  // Points race: one row per counted session, plus a zero row to start from.
  const raceData = [
    Object.fromEntries([['step', 0], ...standings.map((r) => [r.player.id, 0])]),
    ...counted.map((s, i) => ({
      step: i + 1,
      label: `${s.gameName}, ${formatDate(s.playedAt)}`,
      ...Object.fromEntries(standings.map((r) => [r.player.id, r.series[i]])),
    })),
  ]
  // Where each group starts on the chart, when more than one is shown.
  const groupStarts = selectedGroups.length > 1
    ? counted.flatMap((s, i) => (i === 0 || counted[i - 1].groupId !== s.groupId ? [{ step: i, name: groupName[s.groupId] }] : []))
    : []
  const countedGames = games.filter((g) => !excluded.has(g.id))

  return (
    <div className="space-y-6 md:space-y-8" data-testid="league-stats">
      <div>
        <h1 className="text-2xl md:text-3xl font-bold">League Standings</h1>
        <p className="text-muted-foreground mt-1">
          Combine groups into one table and leave out the games that should not count.
        </p>
      </div>

      <Card>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Groups</h2>
              {groups.length > 1 && (
                <Button variant="ghost" size="sm" onClick={() => setGroupIds(new Set(groups.map((g) => g.id)))}>
                  Select all
                </Button>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {groups.map((g) => (
                <Chip key={g.id} pressed={groupIds.has(g.id)} onClick={() => setGroupIds((s) => toggle(s, g.id))} testId={`league-group-${g.id}`}>
                  {g.name} <span className="text-xs opacity-75 tabular-nums">{g.sessionCount}</span>
                </Chip>
              ))}
            </div>
          </div>

          {games.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Games counted</h2>
                {filtered && (
                  <Button variant="ghost" size="sm" onClick={() => setExcluded(new Set())}>
                    Count all games
                  </Button>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {games.map((g) => (
                  <Chip key={g.id} pressed={!excluded.has(g.id)} onClick={() => setExcluded((s) => toggle(s, g.id))} testId={`league-game-${g.id}`}>
                    {g.name} <span className="text-xs opacity-75 tabular-nums">{g.count}</span>
                  </Chip>
                ))}
              </div>
            </div>
          )}

          <p className="text-sm font-medium" aria-live="polite" data-testid="league-status">{status}</p>
        </CardContent>
      </Card>

      {counted.length > 0 && (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Standings</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto -mx-6 px-6">
                <Table data-testid="league-standings" className="min-w-[680px]">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Rank</TableHead>
                      <TableHead>Player</TableHead>
                      <TableHead className="text-right">Points</TableHead>
                      <TableHead className="text-right">Gap</TableHead>
                      <TableHead className="text-right">Played</TableHead>
                      <TableHead className="text-right">Wins</TableHead>
                      <TableHead className="text-right">Pts / game</TableHead>
                      <TableHead className="text-right">Avg place</TableHead>
                      <TableHead>Finishes</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {standings.map((row) => {
                      const move = (allGamesStandings.find((r) => r.player.id === row.player.id)?.rank ?? row.rank) - row.rank
                      return (
                        <TableRow key={row.player.id} className={cn(row.rank === 1 && 'bg-yellow-400/10')}>
                          <TableCell className="font-medium tabular-nums">
                            #{row.rank}
                            {filtered && move !== 0 && (
                              <span className={cn('ml-1.5 text-xs font-semibold', move > 0 ? 'text-green-600' : 'text-red-600')}
                                title={`${Math.abs(move)} ${move > 0 ? 'higher' : 'lower'} than with all games`}>
                                {move > 0 ? '▲' : '▼'}{Math.abs(move)}
                              </span>
                            )}
                          </TableCell>
                          <TableCell><PlayerName player={row.player} color={colors[row.player.id]} /></TableCell>
                          <TableCell className="text-right text-base font-bold tabular-nums">{row.points}</TableCell>
                          <TableCell className="text-right text-muted-foreground tabular-nums">{row.rank === 1 ? '' : `−${leader.points - row.points}`}</TableCell>
                          <TableCell className="text-right tabular-nums">{row.played}</TableCell>
                          <TableCell className="text-right tabular-nums">{row.wins}</TableCell>
                          <TableCell className="text-right tabular-nums">{row.played ? row.pointsPerGame.toFixed(2) : ''}</TableCell>
                          <TableCell className="text-right tabular-nums">{row.played ? row.averagePlacement.toFixed(2) : ''}</TableCell>
                          <TableCell>
                            <div className="flex h-5 w-32 overflow-hidden rounded" title={row.placements.map((n, i) => `${PLACE_LABELS[i]} ${n}`).join(', ')}>
                              {row.placements.map((n, i) => n > 0 && (
                                <span key={i} className={cn('flex items-center justify-center text-[11px] font-semibold', PLACE_STYLES[i])} style={{ flexGrow: n, flexBasis: 0 }}>
                                  {n}
                                </span>
                              ))}
                            </div>
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>
              <p className="text-xs text-muted-foreground mt-3">
                Ties are broken by wins, then by average placement. Finishes show 1st, 2nd, 3rd and 4th or lower.
                {filtered && ' Arrows compare the rank with the table that counts all games.'}
              </p>
            </CardContent>
          </Card>

          {perGroup.length > 1 && (
            <Card>
              <CardHeader>
                <CardTitle>Points by group</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto -mx-6 px-6">
                  <Table data-testid="league-by-group">
                    <TableHeader>
                      <TableRow>
                        <TableHead>Player</TableHead>
                        {perGroup.map(({ group, count }) => (
                          <TableHead key={group.id} className="text-right">
                            {group.name} <span className="font-normal text-muted-foreground">({count})</span>
                          </TableHead>
                        ))}
                        <TableHead className="text-right">Total</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {standings.map((row) => (
                        <TableRow key={row.player.id}>
                          <TableCell><PlayerName player={row.player} color={colors[row.player.id]} /></TableCell>
                          {perGroup.map(({ group, count, standings: groupStandings }) => {
                            const cell = groupStandings.find((r) => r.player.id === row.player.id)
                            return (
                              <TableCell key={group.id} className="text-right tabular-nums">
                                <span className={cn(count > 0 && cell?.rank === 1 && 'font-bold')}>{cell?.points ?? 0}</span>
                                {count > 0 && cell && <span className="ml-1.5 text-xs text-muted-foreground">#{cell.rank}</span>}
                              </TableCell>
                            )
                          })}
                          <TableCell className="text-right font-bold tabular-nums">{row.points}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Points race</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="h-[320px]" data-testid="league-race">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={raceData} margin={{ top: 20, right: 16, bottom: 4, left: -16 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} className="stroke-border" />
                    <XAxis dataKey="step" type="number" domain={[0, counted.length]} allowDecimals={false} tickLine={false} fontSize={12} />
                    <YAxis allowDecimals={false} tickLine={false} axisLine={false} fontSize={12} />
                    <Tooltip
                      labelFormatter={(_, payload) => payload?.[0]?.payload?.label ?? 'Start'}
                      itemSorter={(item) => -(Number(item.value) || 0)}
                    />
                    {groupStarts.map((g) => (
                      <ReferenceLine key={g.step} x={g.step} strokeDasharray="3 4" className="stroke-muted-foreground"
                        label={{ value: g.name, position: 'insideTopLeft', fontSize: 11, dy: -18 }} />
                    ))}
                    {standings.map((row) => (
                      <Line key={row.player.id} type="linear" dataKey={row.player.id} name={row.player.name}
                        stroke={colors[row.player.id]} strokeWidth={2.5} dot={false} isAnimationActive={false} />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 mt-3 text-sm">
                {standings.map((row) => (
                  <span key={row.player.id} className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: colors[row.player.id] }} />
                    {row.player.name} <span className="font-semibold tabular-nums">{row.points}</span>
                  </span>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Points by game</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto -mx-6 px-6">
                <Table data-testid="league-by-game">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Player</TableHead>
                      {countedGames.map((g) => (
                        <TableHead key={g.id} className="text-right">
                          {g.name} <span className="font-normal text-muted-foreground">({g.count})</span>
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {standings.map((row) => (
                      <TableRow key={row.player.id}>
                        <TableCell><PlayerName player={row.player} color={colors[row.player.id]} /></TableCell>
                        {countedGames.map((g) => {
                          const cell = row.byGame[g.id] ?? { points: 0, wins: 0 }
                          const best = Math.max(...standings.map((r) => r.byGame[g.id]?.points ?? 0))
                          return (
                            <TableCell key={g.id} className="text-right tabular-nums">
                              <span className={cn(cell.points === best && 'font-bold')}>{cell.points}</span>
                              <span className="block text-xs text-muted-foreground">{cell.wins} {cell.wins === 1 ? 'win' : 'wins'}</span>
                            </TableCell>
                          )
                        })}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Head to head</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto -mx-6 px-6">
                <Table data-testid="league-head-to-head">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Finished ahead of</TableHead>
                      {standings.map((row) => <TableHead key={row.player.id} className="text-right">{row.player.name}</TableHead>)}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {standings.map((row) => (
                      <TableRow key={row.player.id}>
                        <TableCell><PlayerName player={row.player} color={colors[row.player.id]} /></TableCell>
                        {standings.map((other: PlayerStanding) => {
                          if (other.player.id === row.player.id) return <TableCell key={other.player.id} className="text-right text-muted-foreground">·</TableCell>
                          const won = row.ahead[other.player.id] ?? 0
                          const met = row.met[other.player.id] ?? 0
                          return (
                            <TableCell key={other.player.id} className="text-right tabular-nums">
                              <span className={cn(won * 2 > met && 'font-bold')}>{won}</span>
                              <span className="text-muted-foreground"> of {met}</span>
                            </TableCell>
                          )
                        })}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <p className="text-xs text-muted-foreground mt-3">
                How often the player in the row finished ahead of the player in the column, out of the sessions they both played.
              </p>
            </CardContent>
          </Card>
        </>
      )}

      {inGroups.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Sessions</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2" data-testid="league-sessions">
              {[...inGroups].reverse().map((s) => {
                const off = excluded.has(s.gameId)
                return (
                  <Link key={s.id} href={`/sessions/${s.id}`} className={cn('block rounded border p-3 hover:bg-accent transition-colors', off && 'opacity-50')}>
                    <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium truncate">{s.gameName}</p>
                        <p className="text-sm text-muted-foreground">
                          {formatDate(s.playedAt)}
                          {selectedGroups.length > 1 && ` · ${groupName[s.groupId]}`}
                          {off && ' · not counted'}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {[...s.results].sort((a, b) => a.placement - b.placement).map((r) => (
                          <span key={r.userId} className="inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-sm">
                            <span className={cn('flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold', PLACE_STYLES[Math.min(r.placement, 4) - 1])}>
                              {r.placement}
                            </span>
                            {playerName[r.userId] ?? 'Unknown'}
                          </span>
                        ))}
                      </div>
                    </div>
                  </Link>
                )
              })}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
