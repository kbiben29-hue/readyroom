// Hold any card to read it (docs/ui-lcars.md §4.2), like LotR's look.ts. One
// listener for the whole page: whatever stands for a card says which one,
//   - data-look="<instance id>": a card in the game;
//   - data-look-def="<def id>": a printed card (card list, deck review, a
//     card's name in a line of text).
// Hold it — finger, pen or mouse — and it shows big (CardZoom) until you let
// go. Moving first is a scroll or a drag, not a hold, and the click that ends
// a hold is swallowed, so reading a card never also opens or plays it.

import { useEffect } from 'react'
import type { CardInstanceId } from '../engine/ids'
import { HIDDEN_DEF } from './projection'
import { useGameStore, type Looked } from './store'

export const HOLD_MS = 450
/** Movement (screen px) that makes a press something other than a hold. */
const SLOP_PX = 8

const LOOKABLE = '[data-look],[data-look-def]'

/** The card an element stands for; null when you may not see it. */
function cardOf(el: HTMLElement): Looked | null {
	const { projected, catalog } = useGameStore.getState()
	const iid = el.dataset.look
	if (iid !== undefined) {
		const def = projected?.cards[iid]?.def
		return def === undefined || def === HIDDEN_DEF
			? null
			: { iid: iid as CardInstanceId }
	}
	const def = el.dataset.lookDef
	return def !== undefined && catalog?.defs.some((d) => d.id === def) === true
		? { def }
		: null
}

export function useHoldToLook(): void {
	useEffect(() => {
		let timer: number | null = null
		let startX = 0
		let startY = 0
		// this press opened a card: its click and its scroll are not meant
		let fired = false

		const setLook = (l: Looked | null) => {
			if (useGameStore.getState().look !== l) useGameStore.getState().setLook(l)
		}
		const cancel = () => {
			if (timer !== null) window.clearTimeout(timer)
			timer = null
		}
		const down = (e: PointerEvent) => {
			cancel()
			setLook(null)
			fired = false
			// a second finger is a pinch, not a hold
			if (e.button > 0 || e.isPrimary === false) return
			const el =
				e.target instanceof Element
					? e.target.closest<HTMLElement>(LOOKABLE)
					: null
			if (el === null) return
			startX = e.clientX
			startY = e.clientY
			timer = window.setTimeout(() => {
				timer = null
				const card = cardOf(el)
				if (card === null) return
				fired = true
				setLook(card)
				navigator.vibrate?.(12)
			}, HOLD_MS)
		}
		const move = (e: PointerEvent) => {
			if (
				timer !== null &&
				Math.hypot(e.clientX - startX, e.clientY - startY) > SLOP_PX
			)
				cancel()
		}
		const release = () => {
			cancel()
			setLook(null)
		}
		const click = (e: MouseEvent) => {
			if (!fired) return
			fired = false
			// Enter on a button is a click too, with no press behind it
			if (e.detail === 0 && e.isTrusted) return
			e.stopPropagation()
			e.preventDefault()
		}
		// the browser's own long-press menu, and the page scrolling away under a
		// finger that is reading
		const menu = (e: MouseEvent) => {
			if (fired || timer !== null) e.preventDefault()
		}
		const touchMove = (e: TouchEvent) => {
			if (fired && e.cancelable) e.preventDefault()
		}
		const hidden = () => {
			if (document.hidden) release()
		}

		window.addEventListener('pointerdown', down, true)
		window.addEventListener('pointermove', move, true)
		window.addEventListener('pointerup', release, true)
		window.addEventListener('pointercancel', release, true)
		window.addEventListener('blur', release)
		window.addEventListener('click', click, true)
		window.addEventListener('contextmenu', menu, true)
		window.addEventListener('touchmove', touchMove, { passive: false })
		document.addEventListener('visibilitychange', hidden)
		return () => {
			release()
			window.removeEventListener('pointerdown', down, true)
			window.removeEventListener('pointermove', move, true)
			window.removeEventListener('pointerup', release, true)
			window.removeEventListener('pointercancel', release, true)
			window.removeEventListener('blur', release)
			window.removeEventListener('click', click, true)
			window.removeEventListener('contextmenu', menu, true)
			window.removeEventListener('touchmove', touchMove)
			document.removeEventListener('visibilitychange', hidden)
		}
	}, [])
}
