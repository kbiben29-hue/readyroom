// The console laid out across the table (docs/ui-lcars.md §4): the opponent
// band, the decks on the table, the hand dock, and the layers that open only
// on request — the viewscreen (V), the log drawer (L), the menu.

import { describe, expect, it, beforeEach, vi } from 'vitest'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react'
import type { SetupConfig } from '../../engine/setup'
import { zoneKey } from '../../engine/state'
import App from '../App'
import { SOUND_KEY, type SoundSettings } from '../sound'
import { useGameStore } from '../store'
import { useConsoleUi } from './consoleUi'
import { HOLD_MS } from '../look'

function config(): SetupConfig {
	return {
		mode: 'TWO_PLAYER',
		players: [
			{ deck: 'PIC', boardSide: 'BASIC' },
			{ deck: 'SHR', boardSide: 'BASIC' },
		],
		seed: 7,
	}
}

// unmounted between tests: a live root keeps its window shortcuts
const roots: Root[] = []

function renderGame(): HTMLElement {
	act(() => {
		useGameStore.getState().loadCatalog()
		useGameStore.getState().startGame(config())
	})
	const host = document.createElement('div')
	document.body.appendChild(host)
	const root = createRoot(host)
	roots.push(root)
	act(() => {
		root.render(<App />)
	})
	return host
}

function key(k: string, init: KeyboardEventInit = {}, target?: Element) {
	act(() => {
		;(target ?? window).dispatchEvent(
			new KeyboardEvent('keydown', { key: k, bubbles: true, ...init }),
		)
	})
}

beforeEach(() => {
	act(() => {
		for (const root of roots.splice(0)) root.unmount()
	})
	document.body.innerHTML = ''
	useGameStore.getState().newGame()
	useConsoleUi.getState().reset(0)
})

describe('console across the table', () => {
	it('is the one layout: an old saved layout choice is ignored', () => {
		for (const old of ['phone', 'tablet', 'console', 'nonsense']) {
			localStorage.setItem('ready-room.shell', old)
			const host = renderGame()
			expect(host.querySelector('.frame.console')).not.toBeNull()
			act(() => useGameStore.getState().setSettingsOpen(true))
			expect(host.querySelector('.settings-drawer')).not.toBeNull()
			expect(host.querySelector('[aria-label^="Layout"]')).toBeNull()
		}
		localStorage.clear()
	})

	it('the table carries no debug text: named outlines, badges, the Stardate number', () => {
		const host = renderGame()
		const real = useGameStore.getState().state!
		// an empty zone is an outline with the zone's name in it
		const staging = host.querySelector('.own-row .zone-staging')!
		expect(staging.classList.contains('area-empty')).toBe(true)
		expect(staging.querySelector('.empty-slot')!.textContent).toBe(
			'Staging Area',
		)
		expect(host.querySelector('.own-row .zone-captain.area-empty')).toBeNull()
		// counts are badges on the piles; an empty pile is only its place
		const pile = (label: string) =>
			host.querySelector(`.hand-dock [aria-label^="${label} ("]`)!
		const draw = real.zones[zoneKey({ k: 'DRAW', seat: 0 })]!.length
		expect(pile('Draw').querySelector('.stack-n')!.textContent).toBe(
			String(draw),
		)
		expect(pile('Discard').childElementCount).toBe(0)
		// the Stardate by its number, never a card id
		expect(host.querySelector('.stardate-pile')!.textContent).toContain(
			'Stardate 1',
		)
		expect(host.textContent).not.toMatch(/sd-\d\d|\bempty\b/i)
	})

	it('the opponent band holds their hand face down, their decks and their pool', () => {
		const host = renderGame()
		const band = host.querySelector('.opp-band')!
		const real = useGameStore.getState().state!
		const hand = real.zones[zoneKey({ k: 'HAND', seat: 1 })] ?? []
		expect(hand.length).toBeGreaterThan(0)
		// one back per card, and not one face among them
		expect(band.querySelectorAll('.opp-hand .card')).toHaveLength(hand.length)
		expect(band.querySelectorAll('.opp-hand .card-hidden')).toHaveLength(
			hand.length,
		)
		// their Draw and Discard as decks
		expect(band.querySelector('[aria-label^="Draw ("]')).not.toBeNull()
		expect(band.querySelector('[aria-label^="Discard ("]')).not.toBeNull()
		// one counter per pool: theirs in the band, yours in the head bar
		for (const seat of [0, 1])
			expect(
				host.querySelectorAll(`[data-anchor="player:${seat}:DIL"]`),
			).toHaveLength(1)
		expect(band.querySelector('[data-anchor="player:1:DIL"]')).not.toBeNull()
		expect(
			host.querySelector('.topbar [data-anchor="player:0:DIL"]'),
		).not.toBeNull()
		// their Captain is on the table, small
		expect(band.querySelector('.band-captain .card')).not.toBeNull()
	})

	it('the shared piles are decks in the centre, the Stardate counter once', () => {
		const host = renderGame()
		const piles = host.querySelector('.centre-piles')!
		expect(piles.querySelector('[aria-label^="Stardate 1 ("]')).not.toBeNull()
		expect(piles.querySelector('[aria-label^="Incidents ("]')).not.toBeNull()
		expect(piles.querySelector('[aria-label^="Junk ("]')).not.toBeNull()
		expect(host.querySelectorAll('[data-anchor="stardate"]')).toHaveLength(1)
		// your own Draw and Discard sit in the hand dock
		const dock = host.querySelector('.hand-dock')!
		expect(dock.querySelector('[aria-label^="Draw ("]')).not.toBeNull()
		expect(dock.querySelector('[aria-label^="Discard ("]')).not.toBeNull()
	})

	it('V puts the opponent on screen, without a Complete button, and Esc takes it off', () => {
		const host = renderGame()
		expect(host.querySelector('.viewscreen')).toBeNull()
		key('v')
		const screen = host.querySelector('.viewscreen')!
		expect(screen).not.toBeNull()
		expect(screen.querySelector('[aria-label="Player 2 area"]')).not.toBeNull()
		expect(
			screen.querySelector('[aria-label="Player 2 crew board"]'),
		).not.toBeNull()
		expect(
			[...screen.querySelectorAll('button')].some(
				(b) => b.textContent === 'Complete',
			),
		).toBe(false)
		key('Escape')
		expect(host.querySelector('.viewscreen')).toBeNull()
		// a click on the band's background opens it too
		act(() => {
			;(host.querySelector('.band-tableau') as HTMLElement).click()
		})
		expect(host.querySelector('.viewscreen')).not.toBeNull()
	})

	it('the log opens only on request, and Esc closes the top layer first', () => {
		const host = renderGame()
		expect(host.querySelector('.log-drawer')).toBeNull()
		const play = useGameStore
			.getState()
			.legal.find((it) => it.t === 'PLAY_CARD' || it.t === 'ACTIVATE')
		if (play !== undefined)
			act(() => {
				useGameStore.getState().dispatch(play)
			})
		expect(host.querySelector('.log-drawer')).toBeNull()
		key('l')
		expect(
			host.querySelector('.log-drawer [aria-label="Game log"]'),
		).not.toBeNull()
		key('v')
		// the viewscreen opened last, so Esc closes it and leaves the log
		key('Escape')
		expect(host.querySelector('.viewscreen')).toBeNull()
		expect(host.querySelector('.log-drawer')).not.toBeNull()
		key('Escape')
		expect(host.querySelector('.log-drawer')).toBeNull()
	})

	it('shortcuts ignore modifiers, auto-repeat and typing in a field', () => {
		const host = renderGame()
		key('l', { metaKey: true })
		key('l', { altKey: true })
		key('l', { repeat: true })
		expect(host.querySelector('.log-drawer')).toBeNull()
		const input = document.createElement('input')
		document.body.appendChild(input)
		key('l', {}, input)
		expect(host.querySelector('.log-drawer')).toBeNull()
		key('L')
		expect(host.querySelector('.log-drawer')).not.toBeNull()
	})

	it('H pins the hand dock up and lets it drop again', () => {
		const host = renderGame()
		const dock = () => host.querySelector('.hand-dock')!
		expect(dock().classList.contains('dock-raised')).toBe(false)
		key('h')
		expect(dock().classList.contains('dock-raised')).toBe(true)
		expect(dock().classList.contains('dock-pinned')).toBe(true)
		key('h')
		expect(dock().classList.contains('dock-raised')).toBe(false)
		// the hand is in it, at full size
		const hand =
			useGameStore.getState().state!.zones[zoneKey({ k: 'HAND', seat: 0 })]!
		expect(dock().querySelectorAll('.dock-fan .card-hand')).toHaveLength(
			hand.length,
		)
	})

	it('a touch tap on the lowered hand lifts it instead of opening a card', () => {
		const host = renderGame()
		const dock = host.querySelector('.hand-dock')!
		const card = dock.querySelector('.dock-fan .card-inner') as HTMLElement
		act(() => {
			card.dispatchEvent(
				new PointerEvent('pointerdown', {
					bubbles: true,
					pointerType: 'touch',
				}),
			)
			card.click()
		})
		expect(dock.classList.contains('dock-raised')).toBe(true)
		expect(useGameStore.getState().detailIid).toBeNull()
	})

	const press = (host: HTMLElement, selector: string, label: string) =>
		act(() => {
			;[...host.querySelectorAll<HTMLElement>(selector)]
				.find((b) => b.textContent?.trim().startsWith(label))!
				.click()
		})

	it('the head bar keeps Undo, the step and Menu; the rest sits in the menu', () => {
		const host = renderGame()
		act(() => useGameStore.getState().dispatch({ t: 'START' }))
		const bar = [
			...host.querySelectorAll('.head-bar .topbar-actions button'),
		].map((b) => b.textContent?.trim())
		expect(bar).toHaveLength(3)
		expect(bar[0]).toBe('Undo')
		expect(bar[2]).toMatch(/^Menu/)
		expect(host.querySelector('.menu-drawer')).toBeNull()
		press(host, 'button', 'Menu')
		expect(
			[...host.querySelectorAll('.menu-label')].map((b) => b.textContent),
		).toEqual([
			'Orders',
			'Log',
			'Rules',
			'Card list',
			'Shorthand',
			'Deck review',
			'Card text',
			'Reveal all',
			'Sound',
			'Ambience',
			'Replay',
			'Settings',
			'New game',
		]) // no fullscreen API in jsdom: no switch for it
		key('Escape')
		expect(host.querySelector('.menu-drawer')).toBeNull()
	})

	it('a door closes the menu and opens its panel; a switch leaves it open', () => {
		const host = renderGame()
		press(host, 'button', 'Menu')
		press(host, '.menu-item', 'Card text')
		expect(useGameStore.getState().showCardDetails).toBe(true)
		expect(
			host.querySelector('.menu-item[aria-checked="true"]')!.textContent,
		).toContain('Card text')
		press(host, '.menu-item', 'Card text')
		expect(useGameStore.getState().showCardDetails).toBe(false)
		press(host, '.menu-item', 'Log')
		expect(host.querySelector('.menu-drawer')).toBeNull()
		expect(host.querySelector('.log-drawer')).not.toBeNull()
	})

	it('sound sits in the menu: on or off, the ambience, how loud', () => {
		const host = renderGame()
		const stored = () =>
			JSON.parse(localStorage.getItem(SOUND_KEY)!) as SoundSettings
		press(host, 'button', 'Menu')
		press(host, '.menu-item', 'Ambience')
		expect(stored()).toMatchObject({ enabled: true, ambience: false })
		press(host, '.menu-item', 'Ambience')
		press(host, '.menu-item', 'Sound')
		expect(stored()).toMatchObject({ enabled: false, ambience: true })
		const slider = host.querySelector<HTMLInputElement>('.menu-volume input')!
		expect(slider.disabled).toBe(true)
		press(host, '.menu-item', 'Sound')
		expect(slider.disabled).toBe(false)
		expect(host.querySelector('.menu-drawer')).not.toBeNull()
	})

	it('O opens the orders, also from inside the menu', () => {
		const host = renderGame()
		const orders = () => document.querySelector('.orders-drawer')
		key('o')
		expect(orders()).not.toBeNull()
		key('o')
		expect(orders()).toBeNull()
		press(host, 'button', 'Menu')
		key('o')
		expect(host.querySelector('.menu-drawer')).toBeNull()
		expect(orders()).not.toBeNull()
	})

	it('any card can be held with the mouse, and a card name in the log too', () => {
		vi.useFakeTimers()
		try {
			const host = renderGame()
			const fire = (el: Element, type: string, x = 20) =>
				act(() => {
					el.dispatchEvent(
						new PointerEvent(type, {
							bubbles: true,
							isPrimary: true,
							pointerType: 'mouse',
							clientX: x,
							clientY: 20,
						}),
					)
				})
			const wait = () =>
				act(() => {
					vi.advanceTimersByTime(HOLD_MS + 20)
				})
			const zoom = () => document.querySelector('.zoom-layer')
			const card = host.querySelector('.hand-row .card') as HTMLElement
			fire(card, 'pointerdown')
			wait()
			expect(zoom()).not.toBeNull()
			fire(card, 'pointerup')
			expect(zoom()).toBeNull()

			// moving first is a drag
			fire(card, 'pointerdown')
			fire(card, 'pointermove', 60)
			wait()
			expect(zoom()).toBeNull()
			fire(card, 'pointerup', 60)

			// the opponent's hand stays secret
			const state = useGameStore.getState().projected!
			const theirs = state.zones[zoneKey({ k: 'HAND', seat: 1 })]![0]!
			const secret = document.createElement('div')
			secret.dataset.look = theirs
			host.appendChild(secret)
			fire(secret, 'pointerdown')
			wait()
			expect(zoom()).toBeNull()
			fire(secret, 'pointerup')

			const word = document.createElement('span')
			word.dataset.lookDef = useGameStore.getState().catalog!.defs[0]!.id
			host.appendChild(word)
			fire(word, 'pointerdown')
			wait()
			expect(zoom()).not.toBeNull()
			fire(word, 'pointerup')
		} finally {
			vi.useRealTimers()
		}
	})

	it('a long press zooms a card until the finger lifts, and swallows the tap', () => {
		vi.useFakeTimers()
		try {
			const host = renderGame()
			const card = host.querySelector('.own-row .card') as HTMLElement
			const touch = (type: string) =>
				act(() => {
					card.dispatchEvent(
						new PointerEvent(type, {
							bubbles: true,
							isPrimary: true,
							pointerType: 'touch',
							clientX: 20,
							clientY: 20,
						}),
					)
				})
			touch('pointerdown')
			act(() => {
				vi.advanceTimersByTime(HOLD_MS + 20)
			})
			expect(document.querySelector('.zoom-layer')).not.toBeNull()
			touch('pointerup')
			expect(document.querySelector('.zoom-layer')).toBeNull()
			act(() => {
				;(card.querySelector('.card-inner') as HTMLElement).click()
			})
			expect(useGameStore.getState().detailIid).toBeNull()
		} finally {
			vi.useRealTimers()
		}
	})

	it('F asks for fullscreen where the browser offers it', () => {
		const request = vi.fn(() => Promise.resolve())
		Object.defineProperty(document, 'fullscreenEnabled', {
			configurable: true,
			value: true,
		})
		document.documentElement.requestFullscreen = request
		try {
			const host = renderGame()
			key('f')
			expect(request).toHaveBeenCalledTimes(1)
			press(host, 'button', 'Menu')
			press(host, '.menu-item', 'Fullscreen')
			expect(request).toHaveBeenCalledTimes(2)
		} finally {
			Object.defineProperty(document, 'fullscreenEnabled', {
				configurable: true,
				value: undefined,
			})
		}
	})
})
