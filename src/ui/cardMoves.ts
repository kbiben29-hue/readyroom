// Which cards one dispatch moved (docs/ui-lcars.md §1): the difference between
// the viewer's view before and after it, as moves from zone to zone. Pure
// data → data; cardFlight.tsx draws them.
//
// It reads only the projected state, so it never knows more than the screen
// does: a face is given only when the viewer saw it at one end of the move.
// Online the hidden cards carry positional aliases (seatView.ts), so a card
// that turns face up changes its id; what vanished is then paired with what
// appeared.

import { zoneKey } from '../engine/state'
import type { CardInstance } from '../engine/state'
import type { Seat, ZoneRef } from '../engine/resolver/queries'
import { HIDDEN_DEF, type ProjectedState } from './projection'

/** One dispatch's before and after, captured by the store (`cardMotion`). */
export interface CardMotion {
	before: ProjectedState
	after: ProjectedState
}

export interface CardMove {
	/** the card's id before and after (they differ only online) */
	fromIid: string | null
	toIid: string
	/** null: it came from nowhere the viewer knows of */
	from: ZoneRef | null
	to: ZoneRef
	owner: Seat | null
	/** the face to show, or null for a card the viewer never saw */
	def: string | null
	/** face down at that end */
	downFrom: boolean
	downTo: boolean
}

export interface PieceMove {
	piece: 'TEAM' | 'SHIP'
	seat: Seat
	n: number
	/** the ship's own iid (null for Away Teams) */
	ship: string | null
	/** card iids: a Location, the ship's own card, or the Captain */
	from: string
	to: string
}

type Card = Pick<CardInstance, 'def' | 'owner'> & { zone: ZoneRef }
type Cards = Record<string, Card | undefined>

const DECKS = new Set([
	'DRAW',
	'MARKET_DECK',
	'ENCOUNTER_DECK',
	'INCIDENT_DECK',
	'LOCATION_DECK',
	'REWARD_PILE',
	'BOX',
])

/** Leaving play first, then plays, then what comes off a deck. */
function rank(m: CardMove): number {
	if (m.from === null || DECKS.has(m.from.k)) return 2
	return m.to.k === 'DISCARD' || m.to.k === 'JUNK' || DECKS.has(m.to.k) ? 0 : 1
}

function suitOf(z: ZoneRef): string | null {
	return 'suit' in z ? z.suit : null
}

export function planCardMoves({ before, after }: CardMotion): CardMove[] {
	const old = before.cards as unknown as Cards
	const now = after.cards as unknown as Cards
	const gone = Object.keys(old).filter((iid) => now[iid] === undefined)
	const moves: CardMove[] = []
	const add = (fromIid: string | null, toIid: string) => {
		const a = fromIid === null ? undefined : old[fromIid]
		const b = now[toIid]!
		if (a !== undefined && zoneKey(a.zone) === zoneKey(b.zone)) return
		const downFrom = a === undefined || a.def === HIDDEN_DEF
		const downTo = b.def === HIDDEN_DEF
		moves.push({
			fromIid,
			toIid,
			from: a?.zone ?? null,
			to: b.zone,
			owner: b.owner ?? a?.owner ?? null,
			def: !downTo ? b.def : !downFrom ? a!.def : null,
			downFrom,
			downTo,
		})
	}
	const fresh: [string, Card][] = []
	for (const [iid, card] of Object.entries(now)) {
		if (card === undefined) continue
		if (old[iid] !== undefined) {
			add(iid, iid)
			continue
		}
		// only turned over where it lies (a look at the top of a deck)
		const key = zoneKey(card.zone)
		const same = gone.findIndex((g) => zoneKey(old[g]!.zone) === key)
		if (same < 0) fresh.push([iid, card])
		else gone.splice(same, 1)
	}
	for (const [iid, card] of fresh) {
		let best = -1
		let bestScore = -1
		gone.forEach((g, i) => {
			const c = old[g]!
			const suit = suitOf(card.zone)
			if (suit !== null && suitOf(c.zone) !== suit) return
			const score = c.owner === card.owner ? 1 : 0
			if (score > bestScore) {
				best = i
				bestScore = score
			}
		})
		add(best < 0 ? null : gone.splice(best, 1)[0]!, iid)
	}
	return moves
		.map((m, i) => ({ m, i }))
		.sort((a, b) => rank(a.m) - rank(b.m) || a.i - b.i)
		.map(({ m }) => m)
}

/** Away Teams and ships that changed place. A team in the pool stands on its
 *  Captain; a ship at home stands on its own card. */
export function planPieceMoves({ before, after }: CardMotion): PieceMove[] {
	const moves: PieceMove[] = []
	const places = new Set([
		...Object.keys(before.awayTeamsAt),
		...Object.keys(after.awayTeamsAt),
	])
	for (const seat of [0, 1] as const) {
		const captain = after.zones[zoneKey({ k: 'CAPTAIN', seat })]?.[0]
		const losses: { at: string; n: number }[] = []
		const gains: { at: string; n: number }[] = []
		for (const at of places) {
			const d =
				(after.awayTeamsAt[at]?.[seat] ?? 0) -
				(before.awayTeamsAt[at]?.[seat] ?? 0)
			if (d < 0) losses.push({ at, n: -d })
			else if (d > 0) gains.push({ at, n: d })
		}
		// one Location to another, the rest to and from the Captain
		while (losses.length > 0 || gains.length > 0) {
			const l = losses[0]
			const g = gains[0]
			const n = Math.min(l?.n ?? Infinity, g?.n ?? Infinity)
			const from = l?.at ?? captain
			const to = g?.at ?? captain
			if (from !== undefined && to !== undefined)
				moves.push({ piece: 'TEAM', seat, n, ship: null, from, to })
			if (l !== undefined && (l.n -= n) === 0) losses.shift()
			if (g !== undefined && (g.n -= n) === 0) gains.shift()
		}
	}
	for (const [iid, card] of Object.entries(after.cards)) {
		const was = before.cards[iid]
		if (was === undefined || card.owner === null) continue
		const place = (at: string | null) =>
			at === null || at === 'SUPPLY' ? iid : at
		const from = place(was.shipTokenAt)
		const to = place(card.shipTokenAt)
		if (from !== to)
			moves.push({ piece: 'SHIP', seat: card.owner, n: 1, ship: iid, from, to })
	}
	return moves
}
