// What the console works out (facts.ts), pinned on real games: the Burn
// forecast, the mission checklist and Orders.

import { beforeAll, describe, expect, it } from 'vitest'
import type { CardCatalog } from '../engine/setup'
import type { GameState } from '../engine/state'
import { legalIntents } from '../engine/intents'
import { createSession } from '../session/log'
import { SessionAdapter } from '../session/adapter'
import { loadBrowserCatalog } from './browserCatalog'
import { burnForecast, missionView, orderCount, orderGroups } from './facts'

let catalog: CardCatalog

beforeAll(() => {
	catalog = loadBrowserCatalog()
})

function started(seed = 7): GameState {
	const a = new SessionAdapter({
		session: createSession(
			{
				mode: 'TWO_PLAYER',
				players: [
					{ deck: 'PIC', boardSide: 'BASIC' },
					{ deck: 'SHR', boardSide: 'BASIC' },
				],
				seed,
			},
			catalog,
		),
		catalog,
	})
	a.dispatch({ t: 'START' })
	return structuredClone(a.state)
}

describe('forecasts', () => {
	it('the Burn: fewer Incidents wins', () => {
		const s = started()
		const b = burnForecast(s, 0)
		expect(b.left).toBe(s.zones['INCIDENT_DECK']!.length)
		// both starting decks carry the same number of Incidents
		expect(b.mine).toBe(b.theirs)
		expect(b.leader).toBe('tie')
		// hand an Incident from the deck to seat 1
		const inc = s.zones['INCIDENT_DECK']![0]!
		s.cards[inc] = { ...s.cards[inc]!, owner: 1, zone: { k: 'HAND', seat: 1 } }
		expect(burnForecast(s, 0)).toMatchObject({
			mine: b.mine,
			theirs: b.theirs + 1,
			leader: 'you',
		})
		expect(burnForecast(s, 1).leader).toBe('them')
	})

	it('mission goals are a checklist evaluated by the engine', () => {
		const s = started()
		const m = missionView(s, 0, 0)!
		expect(m.title).toBe('1PIC/M1') // no STCC data in tests
		expect(m.goals.length).toBe(2)
		expect(m.goals.every((g) => !g.met)).toBe(true)
		expect(m.goals.every((g) => g.toks.length > 0)).toBe(true)
		expect(m.reward.length).toBeGreaterThan(0)
		s.players[0].specialties.RESEARCH = 4
		s.players[0].specialties.INFLUENCE = 4
		const after = missionView(s, 0, 0)!
		expect(after.goals.map((g) => g.met)).toEqual([false, true])
		expect(after.ready).toBe(false)
	})
})

describe('orders', () => {
	it('groups every legal move by where the card is', () => {
		const s = started()
		const legal = legalIntents(s)
		const groups = orderGroups(legal, s)
		expect(groups.map((g) => g.label)).toEqual(['From hand', 'Fleet'])
		const rows = groups.flatMap((g) => g.rows)
		expect(rows.length).toBe(orderCount(legal))
		expect(rows.every((r) => r.t === 'PLAY_CARD' || r.t === 'ACTIVATE')).toBe(
			true,
		)
	})
})
