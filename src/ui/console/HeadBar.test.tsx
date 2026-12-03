import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useGameStore } from '../store'
import { HeadBar } from './HeadBar'

let host: HTMLDivElement
let root: Root

beforeEach(() => {
	host = document.createElement('div')
	document.body.appendChild(host)
	root = createRoot(host)
	act(() => {
		const store = useGameStore.getState()
		store.newGame()
		store.loadCatalog()
		store.startGame({
			mode: 'TWO_PLAYER',
			players: [
				{ deck: 'PIC', boardSide: 'BASIC' },
				{ deck: 'SHR', boardSide: 'BASIC' },
			],
			seed: 34627680,
			startingSeat: 0,
		})
	})
})

afterEach(() => {
	act(() => root.unmount())
	host.remove()
})

function renderWithActions(available: number): HTMLButtonElement {
	const state = structuredClone(useGameStore.getState().state!)
	state.players[state.activeSeat].actions.available = available
	act(() => {
		useGameStore.setState({ state })
		root.render(<HeadBar state={state} incidentsLeft={6} />)
	})
	return host.querySelector<HTMLButtonElement>('button.btn-primary')!
}

function endTurnCount(): number {
	return useGameStore.getState().session!.log.filter((i) => i.t === 'END_TURN')
		.length
}

describe('console End Action Step', () => {
	it('ends on the first click without a warning when no actions remain', () => {
		const button = renderWithActions(0)
		expect(button.textContent).toBe('End Action Step')
		expect(button.title).toBe('')
		act(() => button.click())
		expect(endTurnCount()).toBe(1)
		expect(button.textContent).not.toContain('Unused actions')
	})

	it('requires confirmation when ending would lose an action', () => {
		const button = renderWithActions(1)
		expect(button.title).toContain('Unused actions')
		act(() => button.click())
		expect(button.textContent).toBe('Really end? Unused actions are lost')
		expect(endTurnCount()).toBe(0)
		act(() => button.click())
		expect(endTurnCount()).toBe(1)
	})
})
