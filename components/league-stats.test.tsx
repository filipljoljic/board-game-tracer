import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LeagueStats } from './league-stats'
import type { LeagueSession } from '@/lib/league-stats'

const players = [
  { id: 'a', name: 'Ana' },
  { id: 'b', name: 'Ben' },
]
const groups = [
  { id: 'g1', name: 'Season 1', sessionCount: 3 },
  { id: 'g2', name: 'Season 2', sessionCount: 1 },
]

let day = 0
function session(groupId: string, gameId: string, order: string[]): LeagueSession {
  day++
  return {
    id: `s${day}`,
    groupId,
    gameId,
    gameName: gameId === 'uno' ? 'Uno' : 'Scythe',
    playedAt: `2026-02-${String(day).padStart(2, '0')}T20:00:00Z`,
    results: order.map((userId, i) => ({ userId, placement: i + 1, points: 4 - i })),
  }
}

// Season 1: Ana wins both Uno games, Ben wins Scythe. Season 2: Ben wins Scythe.
const sessions = [
  session('g1', 'uno', ['a', 'b']),
  session('g1', 'uno', ['a', 'b']),
  session('g1', 'scythe', ['b', 'a']),
  session('g2', 'scythe', ['b', 'a']),
]

function setup(initialGroupIds = ['g1'], initialExcludedGameIds: string[] = []) {
  render(
    <LeagueStats
      groups={groups}
      players={players}
      sessions={sessions}
      initialGroupIds={initialGroupIds}
      initialExcludedGameIds={initialExcludedGameIds}
    />
  )
  return userEvent.setup()
}

const firstRow = () => within(screen.getByTestId('league-standings')).getAllByRole('row')[1]

describe('LeagueStats', () => {
  it('shows the standings for the selected group', () => {
    setup()
    expect(screen.getByTestId('league-status')).toHaveTextContent('3 of 3 sessions counted. Ana leads with 11 points, 1 ahead of Ben.')
    expect(firstRow()).toHaveTextContent('Ana')
  })

  it('changes the leader when a game is switched off', async () => {
    const user = setup()
    await user.click(screen.getByTestId('league-game-uno'))
    expect(screen.getByTestId('league-status')).toHaveTextContent('1 of 3 sessions counted. Ben leads with 4 points, 1 ahead of Ana.')
    expect(firstRow()).toHaveTextContent('Ben')
    expect(window.location.search).toBe('?groups=g1&exclude=uno')
  })

  it('combines groups and breaks the points down per group', async () => {
    const user = setup()
    expect(screen.queryByTestId('league-by-group')).not.toBeInTheDocument()
    await user.click(screen.getByTestId('league-group-g2'))
    expect(screen.getByTestId('league-status')).toHaveTextContent('4 of 4 sessions counted. Ana and Ben are level on 14 points.')
    const byGroup = within(screen.getByTestId('league-by-group'))
    expect(byGroup.getByText(/Season 1/)).toBeInTheDocument()
    expect(byGroup.getByText(/Season 2/)).toBeInTheDocument()
  })

  it('starts from the excluded games given in the link', () => {
    setup(['g1', 'g2'], ['uno'])
    expect(screen.getByTestId('league-status')).toHaveTextContent('2 of 4 sessions counted. Ben leads with 8 points, 2 ahead of Ana.')
    expect(screen.getByTestId('league-game-uno')).toHaveAttribute('aria-pressed', 'false')
  })

  it('asks for a game when everything is switched off', async () => {
    const user = setup(['g2'])
    await user.click(screen.getByTestId('league-game-scythe'))
    expect(screen.getByTestId('league-status')).toHaveTextContent('No sessions counted. Switch a game back on.')
    expect(screen.queryByTestId('league-standings')).not.toBeInTheDocument()
  })

  it('shows an empty state when there are no groups with sessions', () => {
    render(<LeagueStats groups={[]} players={[]} sessions={[]} initialGroupIds={[]} initialExcludedGameIds={[]} />)
    expect(screen.getByTestId('league-empty')).toBeInTheDocument()
  })
})
