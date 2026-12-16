import { describe, it, expect } from 'vitest'
import { computeStandings, filterSessions, listGames, type LeagueSession } from './league-stats'

const players = [
  { id: 'a', name: 'Ana' },
  { id: 'b', name: 'Ben' },
  { id: 'c', name: 'Cy' },
]

let counter = 0
/** Session where `order` lists user ids from 1st place down, scored 4-3-2-1. */
function session(gameId: string, order: string[], overrides: Partial<LeagueSession> = {}): LeagueSession {
  counter++
  return {
    id: `s${counter}`,
    groupId: 'g1',
    gameId,
    gameName: gameId.toUpperCase(),
    playedAt: `2026-01-${String(counter).padStart(2, '0')}T20:00:00Z`,
    results: order.map((userId, i) => ({ userId, placement: i + 1, points: 4 - i })),
    ...overrides,
  }
}

describe('computeStandings', () => {
  it('returns a zero row for every player when there are no sessions', () => {
    const table = computeStandings([], players)
    expect(table).toHaveLength(3)
    expect(table.every((r) => r.points === 0 && r.played === 0 && r.series.length === 0)).toBe(true)
  })

  it('sums points, wins, placements and averages', () => {
    const table = computeStandings(
      [session('uno', ['a', 'b', 'c']), session('uno', ['b', 'a', 'c']), session('chess', ['a', 'c', 'b'])],
      players
    )
    const ana = table.find((r) => r.player.id === 'a')!
    expect(table.map((r) => r.player.id)).toEqual(['a', 'b', 'c'])
    expect(ana).toMatchObject({ rank: 1, points: 11, played: 3, wins: 2, placements: [2, 1, 0, 0] })
    expect(ana.averagePlacement).toBeCloseTo(4 / 3)
    expect(ana.pointsPerGame).toBeCloseTo(11 / 3)
    expect(ana.series).toEqual([4, 7, 11])
    expect(ana.byGame.uno).toEqual({ points: 7, wins: 1, played: 2 })
  })

  it('breaks a points tie by wins', () => {
    // Ana: 4 + 2 = 6 with a win. Ben: 3 + 3 = 6 without one.
    const table = computeStandings([session('x', ['a', 'b', 'c']), session('x', ['c', 'b', 'a'])], players)
    expect(table.find((r) => r.player.id === 'a')!.rank).toBeLessThan(table.find((r) => r.player.id === 'b')!.rank)
  })

  it('counts head to head only for sessions both players were in', () => {
    const table = computeStandings([session('x', ['a', 'b', 'c']), session('x', ['b', 'a'])], players)
    const ana = table.find((r) => r.player.id === 'a')!
    expect(ana.ahead).toEqual({ b: 1, c: 1 })
    expect(ana.met).toEqual({ b: 2, c: 1 })
  })

  it('uses the stored placement and points, not the position in the list', () => {
    const odd = session('x', ['a', 'b'])
    odd.results[1] = { userId: 'b', placement: 4, points: 1 }
    const ben = computeStandings([odd], players).find((r) => r.player.id === 'b')!
    expect(ben.points).toBe(1)
    expect(ben.placements).toEqual([0, 0, 0, 1])
  })

  it('orders the running totals by date, not input order', () => {
    const first = session('x', ['a', 'b', 'c'], { playedAt: '2026-03-01T20:00:00Z' })
    const second = session('x', ['b', 'a', 'c'], { playedAt: '2026-03-02T20:00:00Z' })
    const ana = computeStandings([second, first], players).find((r) => r.player.id === 'a')!
    expect(ana.series).toEqual([4, 7])
  })

  it('ranks players without sessions last', () => {
    const table = computeStandings([session('x', ['c', 'b'])], players)
    expect(table.map((r) => r.player.id)).toEqual(['c', 'b', 'a'])
  })
})

describe('filterSessions', () => {
  const all = [
    session('uno', ['a', 'b'], { groupId: 'g1' }),
    session('chess', ['a', 'b'], { groupId: 'g1' }),
    session('uno', ['a', 'b'], { groupId: 'g2' }),
  ]

  it('keeps only the selected groups', () => {
    expect(filterSessions(all, ['g2'])).toHaveLength(1)
    expect(filterSessions(all, ['g1', 'g2'])).toHaveLength(3)
  })

  it('drops excluded games', () => {
    const kept = filterSessions(all, ['g1', 'g2'], ['uno'])
    expect(kept.map((s) => s.gameId)).toEqual(['chess'])
  })

  it('changes the leader when the excluded game decided it', () => {
    const sessions = [session('uno', ['a', 'b']), session('uno', ['a', 'b']), session('chess', ['b', 'a'])]
    expect(computeStandings(filterSessions(sessions, ['g1']), players)[0].player.id).toBe('a')
    expect(computeStandings(filterSessions(sessions, ['g1'], ['uno']), players)[0].player.id).toBe('b')
  })
})

describe('listGames', () => {
  it('lists games most played first', () => {
    const games = listGames([session('chess', ['a', 'b']), session('uno', ['a', 'b']), session('uno', ['a', 'b'])])
    expect(games).toEqual([
      { id: 'uno', name: 'UNO', count: 2 },
      { id: 'chess', name: 'CHESS', count: 1 },
    ])
  })
})
