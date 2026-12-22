// The console's one head bar (docs/ui-lcars.md §4). It carries this turn and
// three buttons, in one 38px row where there used to be four bars (title,
// session nav, counters, status):
//
//   cap · phase · turn · action tray · your pool · ~VP · alerts · House AI ·
//   Undo · primary step · Menu
//
// Everything else is a block in the menu panel (MenuPanel.tsx).
//
// The counters it replaced are decks on the table now (CentrePiles, the hand
// dock, the opponent band); the end conditions show here only when they are
// close — the Burn at ≤2 Incidents, Resolution once triggered.

import { useCallback, useMemo, useState } from 'react'
import type { GameState } from '../../engine/state'
import { estimateScore } from '../../session/log'
import { isSpectator } from '../../session/opponents'
import {
	useGameStore,
	useProjected,
	useRealState,
	useSession,
	useViewerSeat,
	undoPolicyLabel,
} from '../store'
import { ActionTray } from '../board'
import { BotStatus } from '../BotBar'
import { DeltaCounter } from '../delta'
import { Icon } from '../icons'
import { OrdersPanel } from '../OrdersPanel'
import { useViewerLegal } from '../tile/legal'
import { phaseLabel, RESOURCE_LABEL, seatLabel } from '../format'
import { useConsoleUi, useFreshLog } from './consoleUi'
import { useShortcut } from './useShortcut'
import { fullscreenAvailable, toggleFullscreen } from './fullscreen'

export function HeadBar({
	state,
	incidentsLeft,
}: {
	state: GameState
	incidentsLeft: number
}) {
	const [confirmEnd, setConfirmEnd] = useState(false)
	// the house AI is to move: no primary step for the device
	const botToMove = useGameStore((s) => s.botToMove)
	const viewer = useViewerSeat()
	const real = useRealState()
	const active = state.players[state.activeSeat]
	const mine = state.players[viewer]
	const phase = state.phase.k
	const pending = state.pendingChoice !== null || botToMove !== null
	// nothing left to spend: the one obvious next move is ending the step
	const outOfActions =
		phase === 'ACTION' && !pending && (active?.actions.available ?? 0) === 0
	// every legal move in one list (O, or Orders in the menu)
	const ordersOpen = useConsoleUi((s) => s.ordersOpen)
	const setOrdersOpen = useConsoleUi((s) => s.setOrdersOpen)
	const legal = useViewerLegal()
	// online the step is only ours to end when the server lists it, and one
	// submission travels at a time
	const online = useGameStore((s) => s.online !== null)
	const sending = useGameStore((s) => s.online?.busy === true)
	useHeadShortcuts()
	// public information only: hidden cards' printed VP never shows
	const vp = useMemo(
		() => (real === null ? null : estimateScore(real, viewer, viewer)),
		[real, viewer],
	)

	const action = useMemo(() => {
		if (pending) return null
		if (
			online &&
			(sending ||
				!legal.some(
					(it) => it.t === 'START' || it.t === 'PASS' || it.t === 'END_TURN',
				))
		)
			return null
		switch (phase) {
			case 'SETUP':
				return { label: 'Start game', kind: 'start' as const }
			case 'RESUPPLY':
				return { label: 'Continue', kind: 'pass' as const }
			case 'CONTROL':
				return { label: 'Continue', kind: 'pass' as const }
			case 'ACTION':
				return { label: 'End Action Step', kind: 'endTurn' as const }
			default:
				return null
		}
	}, [pending, phase, online, sending, legal])

	const onPrimary = useCallback(() => {
		if (action === null) return
		if (action.kind === 'endTurn' && !confirmEnd) {
			setConfirmEnd(true)
			window.setTimeout(() => setConfirmEnd(false), 4000)
			return
		}
		setConfirmEnd(false)
		const s = useGameStore.getState()
		if (action.kind === 'start') s.dispatch({ t: 'START' })
		else if (action.kind === 'pass') s.dispatch({ t: 'PASS' })
		else s.dispatch({ t: 'END_TURN' })
	}, [action, confirmEnd])

	const burnClose = incidentsLeft <= 2 && state.result === null
	return (
		<div className="head-row">
			<span className="head-cap" aria-hidden="true" />
			<header className="topbar head-bar">
				<div className="topbar-left">
					<span className={`phase-chip phase-${phase.toLowerCase()}`}>
						{phaseLabel(state.phase)}
					</span>
					<span className="head-turn">
						Turn {state.turnNumber} · {seatLabel(state.activeSeat)}
					</span>
					<ActionTray seat={state.activeSeat} size="lg" />
					{/* Your resources and Away Teams: the one counter per pool a token
				    flight lands on (docs/ui-lcars.md §4.1). */}
					{mine !== undefined && (
						<span
							className="topbar-resources"
							aria-label={`${seatLabel(viewer)} resources`}
						>
							{(['DIL', 'LAT', 'GLO'] as const).map((r) => (
								<DeltaCounter
									key={r}
									pool={`player:${viewer}:${r}`}
									label={`${seatLabel(viewer)} ${RESOURCE_LABEL[r]}`}
									className={`res-pip pip-${r.toLowerCase()}`}
									title={RESOURCE_LABEL[r]}
								>
									<Icon id={r} label={RESOURCE_LABEL[r]} />{' '}
									<span className="res-n">{mine.resources[r]}</span>
								</DeltaCounter>
							))}
							<span
								className="res-pip pip-away"
								title={`${mine.awayTeamsInPool} Away Team${mine.awayTeamsInPool === 1 ? '' : 's'} on your Captain · ${mine.awayTeamsTotal} owned`}
							>
								<Icon id="AWAY_TEAM" label="Away Teams" />{' '}
								<span className="res-n">
									{mine.awayTeamsInPool}
									<small>/{mine.awayTeamsTotal}</small>
								</span>
							</span>
						</span>
					)}
					{vp !== null && (
						<span
							className="head-vp"
							title="Your score so far from public information: Glory, tracks and the VP of your cards in play"
						>
							~{vp} VP
						</span>
					)}
				</div>
				<div className="head-alerts" role="status">
					{burnClose && (
						<span className="head-alert">
							⚠ The Burn — {incidentsLeft} Incident
							{incidentsLeft === 1 ? '' : 's'} left
						</span>
					)}
					{state.resolutionTriggered && (
						<span className="head-alert head-alert-res">
							⚠ Resolution triggered
						</span>
					)}
				</div>
				<BotStatus />
				<div className="topbar-actions">
					<UndoButton />
					{ordersOpen && <OrdersPanel onClose={() => setOrdersOpen(false)} />}
					{action !== null && (
						<button
							type="button"
							className={`btn btn-primary${confirmEnd ? ' btn-warn' : ''}${outOfActions ? ' btn-nudge' : ''}`}
							onClick={onPrimary}
							title={
								action.kind === 'endTurn'
									? 'Unused actions are lost when the Action Step ends.'
									: undefined
							}
						>
							{confirmEnd
								? 'Really end? Unused actions are lost'
								: action.label}
						</button>
					)}
					<MenuButton />
				</div>
			</header>
		</div>
	)
}

function UndoButton() {
	const undo = useGameStore((s) => s.undo)
	const canUndo = useGameStore((s) => s.canUndo)
	const session = useSession()
	const online = useGameStore((s) => s.online !== null)
	const locked = session !== null && session.log.length > 0 && !canUndo
	return (
		<button
			type="button"
			className="btn head-btn"
			onClick={undo}
			disabled={!canUndo}
			title={
				online
					? 'Undo works on your own turn until something new is revealed to you'
					: locked
						? `${undoPolicyLabel(session?.setup.mode, session?.opponents)} — ${isSpectator(session?.opponents) ? 'spectator' : 'at a turn boundary'}`
						: undoPolicyLabel(session?.setup.mode, session?.opponents)
			}
		>
			Undo
		</button>
	)
}

/** Opens the menu panel (MenuPanel.tsx), where everything else lives. Its
 *  badge counts what the other side did since you last looked at the log. */
function MenuButton() {
	const open = useConsoleUi((s) => s.menuOpen)
	const setOpen = useConsoleUi((s) => s.setMenuOpen)
	const fresh = useFreshLog()
	return (
		<button
			type="button"
			className={`btn head-btn menu-btn${open ? ' btn-active' : ''}`}
			aria-haspopup="dialog"
			aria-expanded={open}
			onClick={() => setOpen(!open)}
		>
			Menu
			{fresh > 0 && (
				<span className="head-badge" aria-label={`${fresh} new in the log`}>
					{fresh}
				</span>
			)}
		</button>
	)
}

/** O, L and F work whether or not the menu that lists them is open. */
function useHeadShortcuts() {
	const entries = useProjected()?.log.length ?? 0
	const [canFullscreen] = useState(fullscreenAvailable)
	const { ordersOpen, logOpen, setMenuOpen, setOrdersOpen, setLogOpen } =
		useConsoleUi()
	// a shortcut that opens a panel puts the menu away first
	useShortcut('o', () => {
		setMenuOpen(false)
		setOrdersOpen(!ordersOpen)
	})
	useShortcut('l', () => {
		setMenuOpen(false)
		setLogOpen(!logOpen, entries)
	})
	useShortcut('f', toggleFullscreen, canFullscreen)
}
