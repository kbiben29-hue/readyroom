// The house AI's controls (todo/15 §4) in a local game against it. The status
// sits in the head bar (BotStatus: which seat's bot is deciding, at what
// level; its move history opens from the menu), the ticker in the
// opponent band (BotTicker.tsx), and the strip itself (BotBar) is only the
// spectator's controls: Pause / Resume, Step (one bot intent), whose side the
// view shows, and a reveal-both-hands toggle.
//
// The move speed (per device) lives in the settings (SettingsPanel.tsx).
//
// It reads and drives only the store; the bots themselves run in the store's
// BotRunner (src/ui/botRunner.ts).

import type { BotId } from '../bot/types'
import type { Seat } from '../engine/resolver/queries'
import {
	BOT_LEVEL_LABEL,
	botLabel,
	hasBots,
	isSpectator,
} from '../session/opponents'
import { seatLabel } from './format'
import { useGameStore, type BotSpeed } from './store'

export const SPEED_LABEL: Record<BotSpeed, string> = {
	slow: 'Slow',
	normal: 'Normal',
	fast: 'Fast',
	instant: 'Instant',
}

const seatShort = (seat: Seat): string => (seat === 0 ? 'P1' : 'P2')

/** The one-word-ish status. */
function shortStatus(
	thinking: { seat: Seat; botId: BotId } | null,
	botToMove: BotId | null,
	over: boolean,
): string {
	if (over) return 'Game over'
	if (thinking !== null)
		return `${seatShort(thinking.seat)} · ${BOT_LEVEL_LABEL[thinking.botId]}…`
	if (botToMove !== null) return BOT_LEVEL_LABEL[botToMove]
	return ''
}

/** Tiny inline glyphs for the phone's icon buttons (currentColor). */
function Glyph({ k }: { k: 'pause' | 'play' | 'step' | 'eye' }) {
	return (
		<svg
			className="bot-glyph"
			viewBox="0 0 16 16"
			width="14"
			height="14"
			aria-hidden="true"
			focusable="false"
		>
			{k === 'pause' && (
				<path d="M4 2h3v12H4zM9 2h3v12H9z" fill="currentColor" />
			)}
			{k === 'play' && <path d="M4 2l10 6-10 6z" fill="currentColor" />}
			{k === 'step' && (
				<path d="M2 2l8 6-8 6zM11 2h3v12h-3z" fill="currentColor" />
			)}
			{k === 'eye' && (
				<g fill="none" stroke="currentColor" strokeWidth="1.6">
					<path d="M1 8s2.6-5 7-5 7 5 7 5-2.6 5-7 5-7-5-7-5z" />
					<circle cx="8" cy="8" r="2.2" fill="currentColor" />
				</g>
			)}
		</svg>
	)
}

function status(
	thinking: { seat: Seat; botId: BotId } | null,
	botToMove: BotId | null,
	paused: boolean,
	over: boolean,
): string {
	if (over) return 'Game over'
	if (thinking !== null)
		return `${botLabel(thinking.botId)} · ${seatLabel(thinking.seat)} is thinking…`
	if (botToMove !== null)
		return `${botLabel(botToMove)} to move${paused ? ' · paused' : ''}`
	return ''
}

export function BotBar() {
	const opponents = useGameStore((s) => s.session?.opponents)
	const local = useGameStore((s) => s.online === null)
	const over = useGameStore((s) => s.state !== null && s.state.result !== null)
	const botToMove = useGameStore((s) => s.botToMove)
	const paused = useGameStore((s) => s.botPaused)
	const viewer = useGameStore((s) => s.viewerSeat)
	const revealAll = useGameStore((s) => s.revealAll)
	if (!local || !hasBots(opponents)) return null
	const spectator = isSpectator(opponents)
	const store = useGameStore.getState
	// The console carries the status in its head bar (BotStatus) and the
	// ticker in the opponent band; this strip is only the spectator's controls.
	if (!spectator) return null
	return (
		<div
			className="bot-bar bot-bar-console"
			role="group"
			aria-label="House AI controls"
		>
			<span className="bot-controls">
				<button
					type="button"
					className="btn micro"
					onClick={() => store().setBotPaused(!paused)}
					disabled={over}
				>
					{paused ? 'Resume' : 'Pause'}
				</button>
				<button
					type="button"
					className="btn micro"
					onClick={() => store().stepBot()}
					disabled={!paused || over || botToMove === null}
					title="Play one House AI move"
				>
					Step
				</button>
				<span className="bot-seg" role="group" aria-label="View">
					{([0, 1] as const).map((seat) => (
						<button
							key={seat}
							type="button"
							className={`btn micro${viewer === seat ? ' btn-active' : ''}`}
							aria-pressed={viewer === seat}
							onClick={() => store().setViewer(seat)}
						>
							{seatLabel(seat)}
						</button>
					))}
				</span>
				<button
					type="button"
					className={`btn micro${revealAll ? ' btn-active' : ''}`}
					aria-pressed={revealAll}
					onClick={() => store().setRevealAll(!revealAll)}
					title="Show both captains' hands"
				>
					Reveal hands
				</button>
			</span>
		</div>
	)
}

/** The console head bar's House AI segment: a pulse and "P2 · Normal…" while
 *  it thinks (the full sentence for screen readers). Its move history is in
 *  the menu, and behind the ticker in the opponent band. */
export function BotStatus() {
	const opponents = useGameStore((s) => s.session?.opponents)
	const local = useGameStore((s) => s.online === null)
	const over = useGameStore((s) => s.state !== null && s.state.result !== null)
	const thinking = useGameStore((s) => s.botThinking)
	const botToMove = useGameStore((s) => s.botToMove)
	const paused = useGameStore((s) => s.botPaused)
	if (!local || !hasBots(opponents)) return null
	const full = status(thinking, botToMove, paused, over)
	const idle = full === ''
	return (
		<span
			className={`head-bot${idle ? ' head-bot-idle' : ''}`}
			role="group"
			aria-label="House AI"
		>
			<span
				className={`bot-status${thinking !== null ? ' bot-thinking' : ''}`}
				title={full}
			>
				{thinking !== null ? (
					<span className="bot-pulse" aria-hidden="true" />
				) : (
					paused && botToMove !== null && !over && <Glyph k="pause" />
				)}
				<span aria-hidden="true">{shortStatus(thinking, botToMove, over)}</span>
				<span className="sr-only" role="status" aria-live="polite">
					{full}
				</span>
			</span>
		</span>
	)
}
