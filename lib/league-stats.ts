/**
 * League standings across one or more groups ("seasons").
 *
 * Pure functions: the league page loads every session once and recomputes
 * these on the client whenever a group or game is switched on or off.
 */

export interface LeagueResult {
  userId: string
  placement: number
  points: number
}

export interface LeagueSession {
  id: string
  groupId: string
  gameId: string
  gameName: string
  playedAt: string // ISO
  results: LeagueResult[]
}

export interface LeaguePlayer {
  id: string
  name: string
}

export interface LeagueGame {
  id: string
  name: string
  count: number
}

export interface PlayerStanding {
  player: LeaguePlayer
  rank: number
  points: number
  played: number
  wins: number
  /** Finishes in 1st, 2nd, 3rd and 4th-or-lower. */
  placements: [number, number, number, number]
  averagePlacement: number
  pointsPerGame: number
  /** Running points total after each counted session, in the order played. */
  series: number[]
  byGame: Record<string, { points: number; wins: number; played: number }>
  /** Per opponent: sessions finished ahead of them, and sessions played together. */
  ahead: Record<string, number>
  met: Record<string, number>
}

export function sortSessions(sessions: LeagueSession[]): LeagueSession[] {
  return [...sessions].sort((a, b) => a.playedAt.localeCompare(b.playedAt))
}

/** Games in the given sessions, most played first. */
export function listGames(sessions: LeagueSession[]): LeagueGame[] {
  const games = new Map<string, LeagueGame>()
  for (const s of sessions) {
    const game = games.get(s.gameId)
    if (game) game.count++
    else games.set(s.gameId, { id: s.gameId, name: s.gameName, count: 1 })
  }
  return [...games.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
}

export function filterSessions(
  sessions: LeagueSession[],
  groupIds: Iterable<string>,
  excludedGameIds: Iterable<string> = []
): LeagueSession[] {
  const groups = new Set(groupIds)
  const excluded = new Set(excludedGameIds)
  return sessions.filter((s) => groups.has(s.groupId) && !excluded.has(s.gameId))
}

/**
 * Standings for the given sessions. Every player in `players` gets a row,
 * even with no sessions, so the table keeps its shape while games are toggled.
 * Ranked by points, then wins, then average placement, then name.
 */
export function computeStandings(sessions: LeagueSession[], players: LeaguePlayer[]): PlayerStanding[] {
  const rows = new Map<string, PlayerStanding & { placementSum: number }>()
  for (const player of players) {
    rows.set(player.id, {
      player,
      rank: 0,
      points: 0,
      played: 0,
      wins: 0,
      placements: [0, 0, 0, 0],
      placementSum: 0,
      averagePlacement: 0,
      pointsPerGame: 0,
      series: [],
      byGame: {},
      ahead: {},
      met: {},
    })
  }

  for (const session of sortSessions(sessions)) {
    for (const result of session.results) {
      const row = rows.get(result.userId)
      if (!row) continue
      row.points += result.points
      row.played++
      row.placementSum += result.placement
      row.placements[Math.min(Math.max(result.placement, 1), 4) - 1]++
      if (result.placement === 1) row.wins++

      const game = (row.byGame[session.gameId] ??= { points: 0, wins: 0, played: 0 })
      game.points += result.points
      game.played++
      if (result.placement === 1) game.wins++

      for (const other of session.results) {
        if (other.userId === result.userId) continue
        row.met[other.userId] = (row.met[other.userId] ?? 0) + 1
        if (result.placement < other.placement) {
          row.ahead[other.userId] = (row.ahead[other.userId] ?? 0) + 1
        }
      }
    }
    for (const row of rows.values()) row.series.push(row.points)
  }

  const table = [...rows.values()].map(({ placementSum, ...row }) => ({
    ...row,
    averagePlacement: row.played ? placementSum / row.played : 0,
    pointsPerGame: row.played ? row.points / row.played : 0,
  }))

  table.sort(
    (a, b) =>
      b.points - a.points ||
      b.wins - a.wins ||
      // Players with no sessions go last instead of winning on a 0 average.
      (a.played ? a.averagePlacement : Infinity) - (b.played ? b.averagePlacement : Infinity) ||
      a.player.name.localeCompare(b.player.name)
  )
  table.forEach((row, index) => (row.rank = index + 1))
  return table
}
