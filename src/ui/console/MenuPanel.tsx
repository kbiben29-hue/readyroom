// The menu: an LCARS side panel with everything that is not this turn's next
// step (docs/ui-lcars.md §4). The head bar keeps Undo, the primary step and the
// button that opens this. Five groups of big blocks:
//
//   This turn   Orders · Log · the House AI's moves
//   Look up     Rules · Card list · Shorthand · Deck review
//   View        card text on or off · Fullscreen · Reveal all (dev only)
//   Sound       everything · the bridge ambience · how loud
//   Game        Replay · Settings · New game (online: Previously on…, Hails)
//
// A door closes the menu and opens its own panel; a switch stays open, so you
// see it change. ConsoleShell mounts it outside the fitted canvas, so its
// blocks keep their full size on a phone.

import { useCallback, useEffect, useRef, type ReactNode } from 'react'
import { hasBots } from '../../session/opponents'
import { orderCount } from '../facts'
import { openReplay } from '../replay'
import { playCue, setSoundSettings, useSoundSettings } from '../sound'
import { useGameStore, useProjected, useSession } from '../store'
import { useViewerLegal } from '../tile/legal'
import { useConsoleUi, useFreshLog } from './consoleUi'
import {
	fullscreenAvailable,
	toggleFullscreen,
	useFullscreen,
} from './fullscreen'
import { useEscape } from './useShortcut'

export function MenuPanel() {
	const open = useConsoleUi((s) => s.menuOpen)
	return open ? <OpenMenu /> : null
}

function OpenMenu() {
	const setOpen = useConsoleUi((s) => s.setMenuOpen)
	const setOrdersOpen = useConsoleUi((s) => s.setOrdersOpen)
	const setLogOpen = useConsoleUi((s) => s.setLogOpen)
	const entries = useProjected()?.log.length ?? 0
	const fresh = useFreshLog()
	const orders = orderCount(useViewerLegal())
	const session = useSession()
	const online = useGameStore((s) => s.online !== null)
	const botGame = useGameStore(
		(s) => s.online === null && hasBots(s.session?.opponents),
	)
	const botMoves = useGameStore((s) => s.botLog.moves.length)
	const cardText = useGameStore((s) => s.showCardDetails)
	const revealAll = useGameStore((s) => s.revealAll)
	const full = useFullscreen()
	const sound = useSoundSettings()
	const debug = import.meta.env.DEV || !!import.meta.env.VITE_REVEAL_ALL
	const store = useGameStore.getState

	const close = useCallback(() => setOpen(false), [setOpen])
	useEscape(true, close)
	// the keyboard starts in the panel, and goes back where it was
	const panel = useRef<HTMLElement>(null)
	useEffect(() => {
		const before = document.activeElement
		panel.current?.focus()
		return () => {
			if (before instanceof HTMLElement && before.isConnected) before.focus()
		}
	}, [])

	/** A block that closes the menu and opens something. */
	const door = (
		label: string,
		run: () => void,
		opts: { disabled?: boolean; key?: string; badge?: ReactNode } = {},
	) => (
		<button
			type="button"
			className="menu-item"
			disabled={opts.disabled === true}
			onClick={() => {
				close()
				run()
			}}
		>
			<span className="menu-label">{label}</span>
			{opts.badge}
			{opts.key !== undefined && <kbd aria-hidden="true">{opts.key}</kbd>}
		</button>
	)
	/** A block that flips in place. */
	const toggle = (
		label: string,
		on: boolean,
		run: () => void,
		key?: string,
		disabled = false,
	) => (
		<button
			type="button"
			role="switch"
			aria-checked={on}
			className="menu-item"
			disabled={disabled}
			onClick={run}
		>
			<span className="menu-label">{label}</span>
			<span className="menu-state" aria-hidden="true">
				{on ? 'On' : 'Off'}
			</span>
			{key !== undefined && <kbd aria-hidden="true">{key}</kbd>}
		</button>
	)

	return (
		<div className="drawer-backdrop menu-backdrop" onClick={close}>
			<aside
				ref={panel}
				tabIndex={-1}
				role="dialog"
				aria-modal="true"
				aria-label="Menu"
				className="drawer menu-drawer"
				onClick={(e) => e.stopPropagation()}
			>
				<div className="drawer-head">
					<strong>Menu</strong>
					<button type="button" className="btn" onClick={close}>
						Close
					</button>
				</div>
				<div className="menu-body">
					<Group name="This turn" tone="turn">
						{door('Orders', () => setOrdersOpen(true), {
							key: 'O',
							badge: <span className="menu-count">{orders}</span>,
						})}
						{door('Log', () => setLogOpen(true, entries), {
							key: 'L',
							badge:
								fresh > 0 ? (
									<span className="head-badge" aria-label={`${fresh} new`}>
										{fresh}
									</span>
								) : null,
						})}
						{botGame &&
							door('AI moves', () => store().openBotHistory(null), {
								disabled: botMoves === 0,
							})}
					</Group>
					<Group name="Look up" tone="lookup">
						{door('Rules', () => store().openReference('rules'))}
						{door('Card list', () => store().openReference('cards'))}
						{door('Shorthand', () => store().openReference('shorthand'))}
						{door('Deck review', () => store().openReference('decks'))}
					</Group>
					<Group name="View" tone="view">
						{toggle('Card text', cardText, () =>
							store().setShowCardDetails(!cardText),
						)}
						{fullscreenAvailable() &&
							toggle('Fullscreen', full, toggleFullscreen, 'F')}
						{debug &&
							!online &&
							toggle('Reveal all', revealAll, () =>
								store().setRevealAll(!revealAll),
							)}
					</Group>
					<Group name="Sound" tone="sound">
						{toggle('Sound', sound.enabled, () =>
							setSoundSettings({ enabled: !sound.enabled }),
						)}
						{toggle(
							'Ambience',
							sound.ambience,
							() => setSoundSettings({ ambience: !sound.ambience }),
							undefined,
							!sound.enabled,
						)}
						<label className="menu-item menu-volume">
							<span>Volume</span>
							<input
								type="range"
								min={0}
								max={100}
								step={5}
								value={Math.round(sound.volume * 100)}
								disabled={!sound.enabled}
								onChange={(e) =>
									setSoundSettings({ volume: Number(e.target.value) / 100 })
								}
								onPointerUp={() => playCue('play')}
								aria-label="Volume"
							/>
						</label>
					</Group>
					<Group name="Game" tone="game">
						{online
							? door('Previously on…', () => store().showRecap())
							: door('Replay', openReplay, { disabled: session === null })}
						{door('Settings', () => store().setSettingsOpen(true))}
						{online
							? door('Back to Hails', () => {
									store().newGame()
									window.location.hash = 'hails'
								})
							: door('New game', () => store().newGame())}
					</Group>
				</div>
			</aside>
		</div>
	)
}

function Group({
	name,
	tone,
	children,
}: {
	name: string
	tone: 'turn' | 'lookup' | 'view' | 'sound' | 'game'
	children: ReactNode
}) {
	return (
		<section className={`menu-group menu-${tone}`} aria-label={name}>
			<h3>{name}</h3>
			<div className="menu-items">{children}</div>
		</section>
	)
}
