// The console's own view state: whether the hand is pinned up, the log drawer
// and the viewscreen are open, the head menu is showing. Game state never
// lives here — that is the game store (src/ui/store.ts); this only remembers
// where the player is looking, so it resets freely (a new game, a reload).

import { create } from 'zustand'
import type { LogEntry } from '../../engine/state'
import { useProjected, useViewerSeat } from '../store'

export interface ConsoleUi {
	/** H: the hand stays raised until H again (or Esc). */
	handPinned: boolean
	logOpen: boolean
	/** log entries the player had seen when they last closed the drawer */
	logSeen: number
	/** V: the opponent's full board on screen */
	viewscreen: boolean
	menuOpen: boolean
	/** O: every legal move in one list */
	ordersOpen: boolean
	setHandPinned: (b: boolean) => void
	/** `entries` is the log length now, remembered when the drawer closes. */
	setLogOpen: (b: boolean, entries: number) => void
	setViewscreen: (b: boolean) => void
	setMenuOpen: (b: boolean) => void
	setOrdersOpen: (b: boolean) => void
	/** A new game: everything closed, its `entries` log rows already seen. */
	reset: (entries: number) => void
}

export const useConsoleUi = create<ConsoleUi>((set) => ({
	handPinned: false,
	logOpen: false,
	logSeen: 0,
	viewscreen: false,
	menuOpen: false,
	ordersOpen: false,
	setHandPinned: (handPinned) => set({ handPinned }),
	setLogOpen: (logOpen, entries) => set({ logOpen, logSeen: entries }),
	setViewscreen: (viewscreen) => set({ viewscreen }),
	setMenuOpen: (menuOpen) => set({ menuOpen }),
	setOrdersOpen: (ordersOpen) => set({ ordersOpen }),
	reset: (entries) =>
		set({
			handPinned: false,
			logOpen: false,
			logSeen: entries,
			viewscreen: false,
			menuOpen: false,
			ordersOpen: false,
		}),
}))

/** How many log entries the other side made since you last looked. */
export function useFreshLog(): number {
	const projected = useProjected()
	const viewer = useViewerSeat()
	const open = useConsoleUi((s) => s.logOpen)
	const seen = useConsoleUi((s) => s.logSeen)
	if (open) return 0
	const log = (projected?.log ?? []) as unknown as LogEntry[]
	return log
		.slice(seen)
		.filter((e) => e.seat !== undefined && e.seat !== viewer).length
}
