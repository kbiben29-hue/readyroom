// What the console works out about a game, kept as plain functions so tests can
// pin it: who the Burn favours, a mission as a checklist, and every legal move
// grouped by where its card is (the Orders panel).

import type { GameState } from '../engine/state'
import { otherSeat } from '../engine/state'
import type { CardInstanceId } from '../engine/ids'
import type { Intent } from '../engine/intents'
import type { Predicate, Seat, ZoneRef } from '../engine/resolver/queries'
import { evalPredicate } from '../engine/queries/resolveQuery'
import { countIncidents } from '../engine/endgame'
import {
	describe as describeEffect,
	describePredicate,
} from '../engine/describe'
import { shorthand, shorthandCondition, type Tok } from '../engine/shorthand'
import { missionTitle } from '../data/cardNames'

// ---------------------------------------------------------------------------
// The Burn: fewer Incidents wins (rules/03 §3.1)
// ---------------------------------------------------------------------------

export interface BurnForecast {
	/** cards left in the Incident deck */
	left: number
	mine: number
	theirs: number
	leader: 'you' | 'them' | 'tie'
}

/** Needs the real state: countIncidents reads every owned card, and the
 *  count is public (every Incident is taken in the open). */
export function burnForecast(state: GameState, viewer: Seat): BurnForecast {
	const mine = countIncidents(state, viewer)
	const theirs = countIncidents(state, otherSeat(viewer))
	return {
		left: state.zones['INCIDENT_DECK']?.length ?? 0,
		mine,
		theirs,
		leader: mine < theirs ? 'you' : theirs < mine ? 'them' : 'tie',
	}
}

// ---------------------------------------------------------------------------
// Missions as a checklist
// ---------------------------------------------------------------------------

export interface GoalItem {
	toks: Tok[]
	english: string
	met: boolean
}

export interface MissionView {
	index: number
	title: string
	completed: boolean
	/** legal to complete right now: a COMPLETE_MISSION intent is listed */
	ready: boolean
	goals: GoalItem[]
	reward: Tok[]
	rewardEnglish: string
	vp: number
}

function safe<T>(fn: () => T, fallback: T): T {
	try {
		return fn()
	} catch {
		return fallback
	}
}

/** One row per top-level AND term of the goal predicate, each evaluated by
 *  the engine's own evalPredicate on the view the viewer is shown (goals read
 *  specialties and cards in play, which the view keeps) — the checklist
 *  cannot drift from the rules. Whether it can be completed now is the legal
 *  list's to say. */
export function missionView(
	state: GameState,
	seat: Seat,
	index: number,
	legal: readonly Intent[] = [],
): MissionView | null {
	const m = state.players[seat].missions[index]
	if (m === undefined) return null
	const terms: Predicate[] = m.goal.k === 'AND' ? m.goal.terms : [m.goal]
	const ctx = { actor: seat, source: '' as CardInstanceId, bindings: {} }
	const goals = terms.map((t) => ({
		toks: safe(() => shorthandCondition(t), []),
		english: safe(() => describePredicate(t), ''),
		met: safe(() => evalPredicate(state, t, ctx), false),
	}))
	return {
		index,
		title: missionTitle(m),
		completed: m.completed,
		ready:
			!m.completed &&
			legal.some((it) => it.t === 'COMPLETE_MISSION' && it.index === index),
		goals,
		reward: safe(() => shorthand(m.reward), []),
		rewardEnglish: safe(() => describeEffect(m.reward), ''),
		vp: m.vp,
	}
}

// ---------------------------------------------------------------------------
// Orders: every legal move right now, grouped by where the card is
// ---------------------------------------------------------------------------

export interface OrderGroup {
	label: string
	rows: Intent[]
}

const ZONE_GROUP: Partial<Record<ZoneRef['k'], string>> = {
	HAND: 'From hand',
	CAPTAIN: 'Captain',
	DUTY_OFFICER: 'Duty Officer',
	FLEET: 'Fleet',
	LOCATION_AREA: 'Locations',
	STATUS: 'Status',
}

/** PLAY / ACTIVATE / COMPLETE_MISSION rows from legalIntents; the step
 *  boundary (PASS / END_TURN) is the head bar's primary button, not a row. */
export function orderGroups(
	legal: readonly Intent[],
	state: GameState,
): OrderGroup[] {
	const groups = new Map<string, Intent[]>()
	const push = (label: string, it: Intent) => {
		const arr = groups.get(label) ?? []
		arr.push(it)
		groups.set(label, arr)
	}
	for (const it of legal) {
		if (it.t === 'PLAY_CARD' || it.t === 'ACTIVATE') {
			const z = state.cards[it.iid]?.zone
			push(
				(z !== undefined ? ZONE_GROUP[z.k] : undefined) ?? 'On the table',
				it,
			)
		} else if (it.t === 'COMPLETE_MISSION') {
			push('Missions', it)
		}
	}
	const order = [
		'From hand',
		'Captain',
		'Duty Officer',
		'Fleet',
		'Locations',
		'Status',
		'On the table',
		'Missions',
	]
	return order
		.filter((l) => groups.has(l))
		.map((label) => ({ label, rows: groups.get(label)! }))
}

export function orderCount(legal: readonly Intent[]): number {
	return legal.filter(
		(it) =>
			it.t === 'PLAY_CARD' ||
			it.t === 'ACTIVATE' ||
			it.t === 'COMPLETE_MISSION',
	).length
}
