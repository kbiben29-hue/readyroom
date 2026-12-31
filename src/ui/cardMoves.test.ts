import { describe, expect, it } from 'vitest'
import { zoneKey } from '../engine/state'
import type { ZoneRef } from '../engine/resolver/queries'
import { planCardMoves, planPieceMoves } from './cardMoves'
import { HIDDEN_DEF, type ProjectedState } from './projection'

type C = [
	iid: string,
	def: string,
	owner: 0 | 1 | null,
	zone: ZoneRef,
	at?: string,
]

function view(
	cards: C[],
	awayTeamsAt: Record<string, [number, number]> = {},
): ProjectedState {
	const zones: Record<string, string[]> = {}
	for (const [iid, , , zone] of cards) (zones[zoneKey(zone)] ??= []).push(iid)
	return {
		cards: Object.fromEntries(
			cards.map(([iid, def, owner, zone, at]) => [
				iid,
				{ iid, def, owner, zone, shipTokenAt: at ?? null },
			]),
		),
		zones,
		awayTeamsAt,
	} as unknown as ProjectedState
}

const hand: ZoneRef = { k: 'HAND', seat: 0 }
const draw: ZoneRef = { k: 'DRAW', seat: 0 }
const discard: ZoneRef = { k: 'DISCARD', seat: 0 }
const theirHand: ZoneRef = { k: 'HAND', seat: 1 }
const theirDraw: ZoneRef = { k: 'DRAW', seat: 1 }

describe('planCardMoves', () => {
	it('discards before it draws, and turns a drawn card over', () => {
		const moves = planCardMoves({
			before: view([
				['a', HIDDEN_DEF, 0, draw],
				['b', 'B', 0, hand],
				['c', 'C', 0, hand],
			]),
			after: view([
				['a', 'A', 0, hand],
				['b', 'B', 0, discard],
				['c', 'C', 0, hand],
			]),
		})
		expect(moves.map((m) => [m.toIid, m.def, m.downFrom, m.downTo])).toEqual([
			['b', 'B', false, false],
			['a', 'A', true, false],
		])
	})

	it('never names a card the viewer has not seen', () => {
		const [m] = planCardMoves({
			before: view([['x', HIDDEN_DEF, 1, theirDraw]]),
			after: view([['x', HIDDEN_DEF, 1, theirHand]]),
		})
		expect(m).toMatchObject({ def: null, downFrom: true, downTo: true })
	})

	it('online: pairs a vanished alias with the card that appeared', () => {
		const moves = planCardMoves({
			before: view([
				['hidden:HAND:1:0', HIDDEN_DEF, 1, theirHand],
				['hidden:HAND:1:1', HIDDEN_DEF, 1, theirHand],
				[
					'hidden:MARKET_DECK:SHIP:0',
					HIDDEN_DEF,
					null,
					{ k: 'MARKET_DECK', suit: 'SHIP' },
				],
			]),
			after: view([
				['hidden:HAND:1:0', HIDDEN_DEF, 1, theirHand],
				['m', 'M', null, { k: 'MARKET_OFFER', suit: 'SHIP' }],
				['x', 'X', 1, { k: 'STAGING', seat: 1 }],
			]),
		})
		expect(moves.map((m) => [m.fromIid, m.toIid])).toEqual([
			['hidden:HAND:1:1', 'x'],
			['hidden:MARKET_DECK:SHIP:0', 'm'],
		])
	})

	it('online: a card only turned over in its deck does not move', () => {
		expect(
			planCardMoves({
				before: view([['hidden:DRAW:0:0', HIDDEN_DEF, 0, draw]]),
				after: view([['a', 'A', 0, draw]]),
			}),
		).toEqual([])
	})
})

describe('planPieceMoves', () => {
	const cards: C[] = [
		['cap', 'CAP', 0, { k: 'CAPTAIN', seat: 0 }],
		['L1', 'L', null, { k: 'NEUTRAL_ZONE', slot: 0 }],
		['L2', 'L', null, { k: 'NEUTRAL_ZONE', slot: 1 }],
	]
	it('beams teams between Locations, the rest from the Captain', () => {
		const moves = planPieceMoves({
			before: view(cards, { L1: [1, 0] }),
			after: view(cards, { L1: [0, 0], L2: [3, 0] }),
		})
		expect(moves.map((m) => [m.from, m.to, m.n])).toEqual([
			['L1', 'L2', 1],
			['cap', 'L2', 2],
		])
	})
	it('sends a ship from its card to its Location', () => {
		const fleet: ZoneRef = { k: 'FLEET', seat: 0 }
		const [m] = planPieceMoves({
			before: view([...cards, ['s', 'S', 0, fleet]]),
			after: view([...cards, ['s', 'S', 0, fleet, 'L2']]),
		})
		expect(m).toMatchObject({ piece: 'SHIP', from: 's', to: 'L2' })
	})
})
