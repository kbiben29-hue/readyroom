// Every choice is cards (LOOK-TODO step 8): ordering is tapping the cards, a
// CONFIRM's card is its yes, a placement is the pile itself, a suit is its
// Market cards, and any choice tucks away without losing what was picked.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react'
import type { PendingChoice } from '../engine/resolver/choices'
import { zoneKey } from '../engine/state'
import { createSession } from '../session/log'
import { SessionAdapter } from '../session/adapter'
import { loadBrowserCatalog } from './browserCatalog'
import { useGameStore } from './store'
import { ChoicePanel } from './choice'

const realConfirm = useGameStore.getState().settle
let sent: unknown[] = []
let root: Root | null = null

beforeEach(() => {
	document.body.innerHTML = ''
	sent = []
	const catalog = loadBrowserCatalog()
	const adapter = new SessionAdapter({
		session: createSession(
			{
				mode: 'TWO_PLAYER' as const,
				players: [
					{ deck: 'PIC', boardSide: 'BASIC' },
					{ deck: 'SHR', boardSide: 'BASIC' },
				],
				seed: 25,
			},
			catalog,
		),
		catalog,
	})
	adapter.dispatch({ t: 'START' })
	act(() => {
		useGameStore.getState().newGame()
		useGameStore.getState().resumeGame(adapter.session)
		useGameStore.setState({ settle: (s: unknown) => sent.push(s) })
	})
})

afterEach(() => {
	act(() => root?.unmount())
	useGameStore.setState({ settle: realConfirm })
})

const zone = (ref: Parameters<typeof zoneKey>[0]) =>
	useGameStore.getState().projected!.zones[zoneKey(ref)]!

function show(choice: Record<string, unknown>): HTMLElement {
	act(() => {
		useGameStore.setState({
			pendingChoice: {
				id: 'c-test',
				seat: 0,
				prompt: 'Test?',
				sourceCard: zone({ k: 'CAPTAIN', seat: 0 })[0]!,
				...choice,
			} as unknown as PendingChoice,
			botToMove: null,
		})
	})
	const host = document.createElement('div')
	document.body.appendChild(host)
	root = createRoot(host)
	act(() => root!.render(<ChoicePanel />))
	return host
}

const click = (el: Element | null | undefined) =>
	act(() => (el as HTMLElement).click())
const button = (host: HTMLElement, label: RegExp) =>
	[...host.querySelectorAll('button')].find((b) =>
		label.test(b.textContent ?? ''),
	)!

describe('choices are cards', () => {
	it('orders cards by tapping them; the last one places itself', () => {
		const cards = zone({ k: 'HAND', seat: 0 }).slice(0, 3)
		const host = show({ k: 'ORDER_CARDS', cards })
		const tiles = [...host.querySelectorAll('.order-tile')]
		const tap = (i: number) => click(tiles[i]!.querySelector('.card-inner'))
		const places = () =>
			tiles.map((t) => t.querySelector('.order-place')?.textContent ?? '')
		const confirm = button(host, /^Confirm order/)
		expect(confirm.disabled).toBe(true)
		tap(2)
		expect(places()).toEqual(['', '', '1'])
		tap(0)
		expect(places()).toEqual(['2', '3', '1'])
		tap(2)
		expect(places()).toEqual(['1', '', ''])
		tap(2)
		click(confirm)
		expect(sent).toEqual([[cards[0], cards[2], cards[1]]])
	})

	it('the card of a CONFIRM is its yes', () => {
		const host = show({ k: 'CONFIRM' })
		click(host.querySelector('.choice-beside-card .card-inner'))
		click(button(host, /^No$/))
		expect(sent).toEqual([true, false])
	})

	it('a placement is the pile itself', () => {
		const host = show({
			k: 'CHOOSE_DESTINATION',
			card: zone({ k: 'HAND', seat: 0 })[0]!,
			options: ['DECK_TOP', 'DISCARD'],
		})
		const piles = host.querySelectorAll('.pile-pick')
		expect(piles).toHaveLength(2)
		click(piles[1])
		expect(sent).toEqual(['DISCARD'])
	})

	it('a suit is its deck and its face-up card', () => {
		const host = show({ k: 'CHOOSE_SUIT', suits: ['PERSON', 'SHIP'] })
		const slots = host.querySelectorAll('.market-slot')
		expect(slots).toHaveLength(2)
		click(slots[0]!.querySelector('.deck-pick button'))
		click(slots[1]!.querySelector('.market-slot-card .card-inner'))
		expect(sent).toEqual(['PERSON', 'SHIP'])
	})

	it('tucks away and keeps what was picked', () => {
		const cards = zone({ k: 'HAND', seat: 0 }).slice(0, 3)
		const host = show({ k: 'ORDER_CARDS', cards })
		click(host.querySelector('.order-tile .card-inner'))
		const panel = host.querySelector('.choice-panel')!
		click(host.querySelector('.choice-tuck'))
		expect(panel.classList.contains('choice-tucked')).toBe(true)
		click(host.querySelector('.choice-tuck'))
		expect(panel.classList.contains('choice-tucked')).toBe(false)
		expect(host.querySelector('.order-place')?.textContent).toBe('1')
	})
})
