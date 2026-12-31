// The choice panel (todo/14 §4, docs/ui-spec.md §4) — one renderer per
// PendingChoice kind from src/engine/choiceUi.ts. Key behaviours:
//   - always show prompt + source card + min/max + live selection count;
//   - "select in situ": CHOOSE_CARDS / CHOOSE_LOCATION candidates are toggled
//     where they physically are (Hand / Market / Neutral Zone render the
//     accent ring from the store's `selected`), and the panel lists them too;
//   - disabled candidates are greyed WITH their reason;
//   - the choices are the cards themselves (or decks, Locations, tracks); a
//     choice about a card's effect lays that card beside its options;
//   - the window tucks away to look at the table (ChoiceWindow);
//   - route by choice.seat: in hot-seat, a choice for the opponent shows the
//     pass-the-device interstitial first (docs/ui-spec.md §4).
//
// Every renderer hands a selection to `confirmChoice`, which dispatches
// RESOLVE_CHOICE; the engine re-validates (never trust the client).

import { useRef, useState, type PointerEvent, type ReactNode } from 'react'
import type {
	PendingChoice,
	ChoiceDisabledCard,
	ChoiceOption,
} from '../engine/resolver/choices'
import type { OperationRef } from '../engine/state'
import { otherSeat, zoneKey } from '../engine/state'
import type { CardInstanceId } from '../engine/ids'
import type { Seat, ZoneRef } from '../engine/resolver/queries'
import type { CardDef } from '../data/schema'
import type { MarketSuit, SpecialtyId, TraitId } from '../data/ids'
import { describeOperation } from '../engine/describe'
import {
	useProjected,
	useSelected,
	useViewerSeat,
	useGameStore,
	confirmChoice,
	usePendingChoice,
} from './store'
import { CardFace, CardSprite, DeckBack, OpText } from './cards'
import { MarketSlot, SpecialtyBar } from './board'
import { useShortcut } from './console/useShortcut'
import { LocationCard, isLocationInPlay } from './location'
import { OperationOptions, operationOptions } from './opOptions'
import { seatLabel } from './format'
import { useDefForIid, useDefById } from './defs'
import { cardName, withCardNames } from '../data/cardNames'
import { printedOpFor, printedOps } from '../data/stcc'
import { stccCard } from './stcc'

/** The sentinel "skip" Location candidate for the Control Step (phases.ts). */
const SKIP_CONTROL = '__SKIP__' as CardInstanceId

// ---------------------------------------------------------------------------
// shared bits
// ---------------------------------------------------------------------------

/** The card a choice comes from. The instance may have gone face-down (an
 *  Incident returned to its deck mid-effect, an ALLY gained onto the deck
 *  top): then the def id stamped on the choice names it, and `live` is false.
 *  A card nobody may name is null. */
function useSource(
	choice: Pick<PendingChoice, 'sourceCard' | 'sourceDef'>,
): { iid: CardInstanceId; def: CardDef; live: boolean } | null {
	const liveDef = useDefForIid(choice.sourceCard)
	const stampedDef = useDefById(choice.sourceDef ?? '')
	const def = liveDef ?? stampedDef
	if (choice.sourceCard === null || def === null) return null
	return { iid: choice.sourceCard, def, live: liveDef !== null }
}

function SourceCard({
	choice,
	label,
}: {
	choice: PendingChoice
	label?: string | undefined
}) {
	const source = useSource(choice)
	if (source === null) return null
	return (
		<span className="source-card">
			{label !== undefined && <span>{label}</span>}
			{source.live ? (
				<CardSprite iid={source.iid} size="micro" detailOnHover={false} />
			) : (
				<CardFace def={source.def} size="micro" />
			)}
			<span className="source-card-name">{cardName(source.def)}</span>
		</span>
	)
}

/** A choice about a card's effect: that card, big, beside its options. With
 *  `onCard` the card is itself the answer (a CONFIRM's yes). */
function BesideCard({
	choice,
	onCard,
	children,
}: {
	choice: PendingChoice
	onCard?: () => void
	children: ReactNode
}) {
	const source = useSource(choice)
	return (
		<div className="choice-beside">
			{source !== null && (
				<div className="choice-beside-card">
					{source.live ? (
						<CardSprite
							iid={source.iid}
							size="board"
							detailOnHover={false}
							onClick={onCard}
						/>
					) : (
						<CardFace def={source.def} size="board" onClick={onCard} />
					)}
				</div>
			)}
			<div className="choice-beside-body">{children}</div>
		</div>
	)
}

const SWIPE_PX = 24

/** The window every choice opens in. It tucks away to a slim bar so you can
 *  look at the table: the button, a swipe down on its top strip, or T; the
 *  same (swiping up) brings it back. What was picked stays picked. With
 *  `live`, its picks are made on the table too, so the bar keeps the buttons. */
function ChoiceWindow({
	label,
	live = false,
	fromHand = false,
	children,
}: {
	label?: string
	live?: boolean
	/** hand cards are on offer: the bar keeps clear of the raised hand */
	fromHand?: boolean
	children: ReactNode
}) {
	const [tucked, setTucked] = useState(false)
	const from = useRef<number | null>(null)
	const swiped = useRef(false)
	useShortcut('t', () => setTucked(!tucked))
	const down = (e: PointerEvent) => {
		from.current = e.clientY
		swiped.current = false
	}
	const move = (e: PointerEvent) => {
		if (from.current === null) return
		const dy = e.clientY - from.current
		if (Math.abs(dy) < SWIPE_PX) return
		from.current = null
		swiped.current = true
		setTucked(dy > 0)
	}
	return (
		<section
			className={`panel choice-panel${tucked ? ' choice-tucked' : ''}${live ? ' choice-live' : ''}${fromHand ? ' choice-from-hand' : ''}`}
			aria-label={label}
		>
			<div
				className="choice-strip"
				onPointerDown={down}
				onPointerMove={move}
				onPointerUp={() => (from.current = null)}
				onPointerCancel={() => (from.current = null)}
				onPointerLeave={() => (from.current = null)}
			>
				<button
					type="button"
					className="btn choice-tuck"
					aria-expanded={!tucked}
					onClick={() => {
						// the click that ends a swipe is not a second toggle
						if (swiped.current) swiped.current = false
						else setTucked(!tucked)
					}}
				>
					{tucked ? '▴ Back to the choice' : '▾ See the table'}
				</button>
			</div>
			{children}
		</section>
	)
}

function ChoiceHeader({
	choice,
	extra,
	sourceLabel,
	source = true,
}: {
	choice: PendingChoice
	extra?: ReactNode
	/** words before the source card ("Triggered by") */
	sourceLabel?: string
	/** false when the source card already lies beside the options */
	source?: boolean
}) {
	return (
		<div className="choice-head">
			<div className="choice-prompt">
				<strong>
					<OpText text={choice.prompt} plain />
				</strong>
				<span className="muted choice-for">for {seatLabel(choice.seat)}</span>
				{source && <SourceCard choice={choice} label={sourceLabel} />}
			</div>
			{extra !== undefined && <div className="choice-extra">{extra}</div>}
		</div>
	)
}

// ---------------------------------------------------------------------------
// the panel
// ---------------------------------------------------------------------------

export function ChoicePanel() {
	const choice = usePendingChoice()
	const viewer = useViewerSeat()
	// the house AI answers its own choices (the bot bar shows it thinking)
	const botToMove = useGameStore((s) => s.botToMove)
	const online = useGameStore((s) => s.online !== null)
	if (choice === null || botToMove !== null) return null
	// online the other captain answers on their own device (OnlineStrip says so)
	if (online && choice.seat !== viewer) return null

	// Hot-seat routing (todo/14 §4): a REACTION choice for the opponent shows a
	// pass-the-device interstitial before the actual choices.
	if (choice.seat !== viewer) {
		return (
			<section
				className="panel choice-panel pass-device"
				aria-label="Pass the device"
			>
				<h3>Choice for {seatLabel(choice.seat)}</h3>
				<p>
					{choice.k === 'OPTIONAL_TRIGGERS'
						? 'A reaction window is open and the opponent must answer.'
						: 'The deciding player must answer this prompt.'}
				</p>
				<button
					type="button"
					className="btn btn-primary"
					onClick={() => useGameStore.getState().setViewer(choice.seat)}
				>
					Pass device — I&apos;m {seatLabel(choice.seat)}
				</button>
				<SourceCard choice={choice} />
			</section>
		)
	}

	// keyed: the next choice starts fresh (open, nothing half-picked)
	return <ChoiceBody key={choice.id} choice={choice} />
}

function ChoiceBody({ choice }: { choice: PendingChoice }) {
	switch (choice.k) {
		case 'CONFIRM':
			return <ConfirmChoice choice={choice} />
		case 'CHOOSE_OPTION':
			return <ChooseOptionChoice choice={choice} />
		case 'CHOOSE_CARDS':
			return <ChooseCardsChoice choice={choice} />
		case 'CHOOSE_LOCATION':
			return <ChooseLocationChoice choice={choice} />
		case 'CHOOSE_SUIT':
			return <ChooseSuitChoice choice={choice} />
		case 'CHOOSE_TRAIT':
			return <ChooseTraitChoice choice={choice} />
		case 'CHOOSE_SPECIALTY':
			return <ChooseSpecialtyChoice choice={choice} />
		case 'CHOOSE_DESTINATION':
			return <ChooseDestinationChoice choice={choice} />
		case 'CHOOSE_AMOUNT':
			return <ChooseAmountChoice choice={choice} />
		case 'ORDER_OPERATIONS':
			return <OrderOperationsChoice choice={choice} />
		case 'OPTIONAL_TRIGGERS':
			return <OptionalTriggersChoice choice={choice} />
		case 'CHOOSE_WITNESS':
			return <ChooseWitnessChoice choice={choice} />
		case 'CHOOSE_WILDCARD_AS':
			return <ChooseWildcardChoice choice={choice} />
		case 'ORDER_CARDS':
			return <OrderCardsChoice choice={choice} />
	}
}

function ConfirmChoice({
	choice,
}: {
	choice: Extract<PendingChoice, { k: 'CONFIRM' }>
}) {
	const yes = () => confirmChoice(true)
	return (
		<ChoiceWindow>
			<ChoiceHeader choice={choice} source={false} />
			<BesideCard choice={choice} onCard={yes}>
				<div className="choice-options">
					<button type="button" className="btn btn-primary" onClick={yes}>
						Yes
					</button>
					<button
						type="button"
						className="btn"
						onClick={() => confirmChoice(false)}
					>
						No
					</button>
				</div>
			</BesideCard>
		</ChoiceWindow>
	)
}

/** The decks an option can stand for (ARRANGE_DECK's "which deck?"). */
const OPTION_DECK: Readonly<Record<string, { zone: ZoneRef; label: string }>> =
	{
		LOCATION: { zone: { k: 'LOCATION_DECK' }, label: 'Location deck' },
		ENCOUNTER: { zone: { k: 'ENCOUNTER_DECK' }, label: 'Encounter deck' },
	}

function ChooseOptionChoice({
	choice,
}: {
	choice: Extract<PendingChoice, { k: 'CHOOSE_OPTION' }>
}) {
	const byCard = operationOptions(choice.options)
	if (byCard !== null)
		return (
			<ChoiceWindow>
				<ChoiceHeader choice={choice} />
				<OperationOptions byCard={byCard} seat={choice.seat} size="hand" />
			</ChoiceWindow>
		)
	if (choice.options.every((o) => OPTION_DECK[o.key] !== undefined))
		return (
			<ChoiceWindow>
				<ChoiceHeader choice={choice} />
				<div className="pile-picks">
					{choice.options.map((o) => (
						<PilePick
							key={o.key}
							zone={OPTION_DECK[o.key]!.zone}
							label={OPTION_DECK[o.key]!.label}
							onClick={() => confirmChoice({ key: o.key })}
						/>
					))}
				</div>
			</ChoiceWindow>
		)
	return (
		<ChoiceWindow>
			<ChoiceHeader choice={choice} source={false} />
			<BesideCard choice={choice}>
				<div className="choice-options">
					{choice.options.map((opt: ChoiceOption) => (
						<button
							key={opt.key}
							type="button"
							className={`option-row${opt.enabled ? '' : ' option-disabled'}`}
							disabled={!opt.enabled}
							title={opt.enabled ? undefined : opt.reason}
							onClick={() => confirmChoice({ key: opt.key })}
						>
							<OpText text={opt.label} plain />
							{!opt.enabled && opt.reason !== undefined && (
								<span className="muted small"> — {opt.reason}</span>
							)}
						</button>
					))}
				</div>
			</BesideCard>
		</ChoiceWindow>
	)
}

/** A deck or pile as the thing to tap: its back with the count, or (`faceUp`)
 *  the card on top of it. */
function PilePick({
	zone,
	label,
	faceUp = false,
	picked = false,
	onClick,
}: {
	zone: ZoneRef
	label: string
	faceUp?: boolean
	picked?: boolean
	onClick: () => void
}) {
	const projected = useProjected()
	const iids = projected?.zones[zoneKey(zone)] ?? []
	const top = useDefForIid(faceUp ? (iids.at(-1) ?? null) : null)
	return (
		<button
			type="button"
			className={`pile-pick${picked ? ' pile-picked' : ''}`}
			onClick={onClick}
		>
			{top !== null ? (
				<CardFace def={top} size="board" />
			) : (
				<span className={`pile-back${iids.length === 0 ? ' pile-empty' : ''}`}>
					<DeckBack count={iids.length} />
				</span>
			)}
			<span className="pile-pick-label">{label}</span>
		</button>
	)
}

function ChooseCardsChoice({
	choice,
}: {
	choice: Extract<PendingChoice, { k: 'CHOOSE_CARDS' }>
}) {
	const selected = useSelected()
	const projected = useProjected()
	const viewer = useViewerSeat()
	if (projected === null) return null
	const { min, max, optional } = choice
	const disabledByIid = new Map(
		(choice.disabled ?? []).map((d: ChoiceDisabledCard) => [d.iid, d.reason]),
	)
	const hidden = new Set(choice.hidden ?? [])
	const candidates = [
		...choice.candidates,
		...(choice.disabled ?? []).map((d) => d.iid),
	]
	const canConfirm = !(selected.length < min || selected.length > max)
	// a SELECT over Locations in play (e.g. 1SIS11-25's "a controlled
	// Location") gets the same Location picker as the Location choice
	const locationsOnly = candidates.every((iid) =>
		isLocationInPlay(projected.cards[iid]?.zone),
	)

	// Group candidates by zone so the panel keeps spatial context inline. A
	// Market deck's top card (the one card a gain may take face down) is not a
	// group of its own: it is the deck in its suit's Market slot.
	const deckPicks = new Map<string, number>()
	for (const iid of candidates) {
		const z = projected.cards[iid]?.zone
		if (z?.k === 'MARKET_DECK')
			deckPicks.set(z.suit, (deckPicks.get(z.suit) ?? 0) + 1)
	}
	const groups = new Map<string, CandidateGroup>()
	for (const iid of candidates) {
		const z = projected.cards[iid]?.zone
		if (z === undefined) continue
		const asMarket = z.k === 'MARKET_DECK' && deckPicks.get(z.suit) === 1
		const { key, label } = asMarket
			? { key: 'MARKET_OFFER', label: 'Market' }
			: groupOf(z as ZoneRef, viewer)
		const group = groups.get(key) ?? {
			label,
			market: key === 'MARKET_OFFER',
			iids: [],
		}
		group.iids.push(iid)
		groups.set(key, group)
	}

	return (
		<ChoiceWindow
			live
			fromHand={candidates.some(
				(iid) => projected.cards[iid]?.zone.k === 'HAND',
			)}
			label={withCardNames(choice.prompt)}
		>
			<ChoiceHeader
				choice={choice}
				extra={
					<span className={`choice-count${canConfirm ? '' : ' muted'}`}>
						{selected.length} selected · min {min} · max {max}
						{optional === true ? ' · optional' : ''}
					</span>
				}
			/>
			{locationsOnly ? (
				<LocationPicker
					offered={choice.candidates}
					disabled={disabledByIid}
					selected={selected}
				/>
			) : (
				<CardCandidates
					groups={groups}
					disabledByIid={disabledByIid}
					hidden={hidden}
					selected={selected}
				/>
			)}
			{/* the decision comes after looking at the cards */}
			<div className="choice-actions">
				<button
					type="button"
					className="btn btn-primary"
					disabled={!canConfirm}
					onClick={() => confirmChoice(selected)}
				>
					Confirm {selected.length > 0 ? `(${selected.length})` : ''}
				</button>
				{/* picking nothing is allowed: say so with a button of its own
				    (the Clean-up discard keeps the whole hand this way) */}
				{(optional === true || min === 0) && (
					<button
						type="button"
						className="btn"
						onClick={() => confirmChoice([])}
					>
						{optional === true ? 'Decline / none' : 'None'}
					</button>
				)}
				<button
					type="button"
					className="btn"
					onClick={() => useGameStore.getState().setSelected([])}
				>
					Clear
				</button>
			</div>
		</ChoiceWindow>
	)
}

interface CandidateGroup {
	label: string
	/** Market offers: drawn as on the table, each by its suit's deck */
	market: boolean
	iids: CardInstanceId[]
}

/** Where a group of candidates lies, in the player's words (the key keeps
 *  each seat's and each suit's piles apart). */
function groupOf(z: ZoneRef, viewer: Seat): { key: string; label: string } {
	switch (z.k) {
		case 'MARKET_OFFER':
			return { key: 'MARKET_OFFER', label: 'Market' }
		case 'MARKET_DECK':
			return { key: `MARKET_DECK:${z.suit}`, label: `${z.suit} deck` }
		case 'NEUTRAL_ZONE':
			return { key: 'NEUTRAL_ZONE', label: 'Neutral Zone' }
		case 'JUNK':
			return { key: 'JUNK', label: 'Junk' }
		case 'REWARD_PILE':
			return { key: 'REWARD_PILE', label: 'Reward pile' }
		case 'INCIDENT_DECK':
			return { key: z.k, label: 'Incident deck' }
		case 'ENCOUNTER_DECK':
			return { key: z.k, label: 'Encounter deck' }
		case 'LOCATION_DECK':
			return { key: z.k, label: 'Location deck' }
		case 'STARDATE_PILE':
			return { key: z.k, label: 'Stardates' }
		case 'BOX':
			return { key: z.k, label: 'Out of the game' }
		case 'BEAMED':
			return { key: 'BEAMED', label: 'Beamed aboard' }
		default: {
			const whose = z.seat === viewer ? 'Your' : 'Their'
			return { key: `${z.k}:${z.seat}`, label: `${whose} ${SEAT_ZONE[z.k]}` }
		}
	}
}

const SEAT_ZONE: Record<Extract<ZoneRef, { seat: Seat }>['k'], string> = {
	HAND: 'hand',
	DRAW: 'Draw pile',
	DISCARD: 'Discard pile',
	RESERVE: 'Reserve',
	DEVELOPMENT: 'Development pile',
	LOG: "Captain's Log",
	STAGING: 'Staging Area',
	FLEET: 'Fleet Area',
	LOCATION_AREA: 'Location Area',
	DUTY_OFFICER: 'Duty Officer',
	CAPTAIN: 'Captain',
	STATUS: 'Status',
}

/** The Market group's candidates by suit, in the order they were offered:
 *  the face-up offers, and the deck when its top card is a candidate. */
function marketSlots(
	iids: readonly CardInstanceId[],
	cards: Readonly<Record<string, { zone: ZoneRef } | undefined>>,
) {
	const bySuit = new Map<
		MarketSuit,
		{ suit: MarketSuit; offers: CardInstanceId[]; deck?: CardInstanceId }
	>()
	for (const iid of iids) {
		const z = cards[iid]?.zone
		if (z?.k !== 'MARKET_OFFER' && z?.k !== 'MARKET_DECK') continue
		const slot = bySuit.get(z.suit) ?? { suit: z.suit, offers: [] }
		if (z.k === 'MARKET_OFFER') slot.offers.push(iid)
		else slot.deck = iid
		bySuit.set(z.suit, slot)
	}
	return [...bySuit.values()]
}

/** The card choice's own candidate rows: the offered cards grouped by zone,
 *  each with where its ship stands and why a greyed one can't be picked.
 *  Market offers lie as on the table — the suit banner over its deck and
 *  the offered card (MarketSlot) — not as a row of bare cards. */
function CardCandidates({
	groups,
	disabledByIid,
	hidden,
	selected,
}: {
	groups: ReadonlyMap<string, CandidateGroup>
	disabledByIid: ReadonlyMap<CardInstanceId, string>
	hidden: ReadonlySet<CardInstanceId>
	selected: readonly CardInstanceId[]
}) {
	const projected = useProjected()
	if (projected === null) return null
	const tile = (iid: CardInstanceId) => {
		const disabledReason = disabledByIid.get(iid)
		const isSel = selected.includes(iid)
		const isHiddenCandidate = hidden.has(iid)
		const click =
			disabledReason === undefined
				? () => useGameStore.getState().cardClicked(iid)
				: undefined
		// a Location in play brings its Away Teams and ships along
		const isLocation = isLocationInPlay(projected.cards[iid]?.zone)
		const Sprite = isLocation ? LocationCard : CardSprite
		return (
			<div
				key={iid}
				className={`candidate-tile${isLocation ? ' location-tile' : ''}${isSel ? ' candidate-selected' : ''}${disabledReason !== undefined ? ' candidate-disabled' : ''}`}
				title={disabledReason}
			>
				<div className="candidate-card-wrap">
					<Sprite
						iid={iid}
						size="board"
						selected={isSel}
						dimmed={disabledReason !== undefined}
						reason={disabledReason}
						onClick={click}
					/>
				</div>
				<ShipWhere iid={iid} />
				{disabledReason !== undefined && (
					<span className="muted small why-not">why not: {disabledReason}</span>
				)}
				{isHiddenCandidate && !isSel && (
					<span className="muted small">(face down)</span>
				)}
			</div>
		)
	}
	return (
		<div className="candidate-groups">
			{[...groups.entries()].map(([key, group]) => (
				<div key={key} className="candidate-group">
					<span className="candidate-group-label">
						{group.label}
						{group.market ? '' : ` · ${group.iids.length}`}
					</span>
					<div
						className={`candidate-row${group.market ? ' candidate-market' : ''}`}
					>
						{group.market
							? marketSlots(
									group.iids,
									projected.cards as unknown as Readonly<
										Record<string, { zone: ZoneRef } | undefined>
									>,
								).map(({ suit, offers, deck }) => (
									<MarketSlot
										key={suit}
										suit={suit}
										deckPick={
											deck === undefined
												? undefined
												: {
														selected: selected.includes(deck),
														disabled: disabledByIid.get(deck),
														onClick: () =>
															useGameStore.getState().cardClicked(deck),
													}
										}
									>
										{offers.map(tile)}
									</MarketSlot>
								))
							: group.iids.map(tile)}
					</div>
				</div>
			))}
		</div>
	)
}

const NO_REASONS: ReadonlyMap<CardInstanceId, string> = new Map()

function ChooseLocationChoice({
	choice,
}: {
	choice: Extract<PendingChoice, { k: 'CHOOSE_LOCATION' }>
}) {
	const selected = useSelected()
	const chosen = selected[0] ?? null
	const skip = choice.candidates.includes(SKIP_CONTROL)

	return (
		<ChoiceWindow live>
			<ChoiceHeader choice={choice} />
			<LocationPicker
				offered={choice.candidates.filter((iid) => iid !== SKIP_CONTROL)}
				disabled={NO_REASONS}
				selected={selected}
			/>
			<div className="choice-actions">
				<button
					type="button"
					className="btn btn-primary"
					disabled={chosen === null}
					onClick={() => confirmChoice(chosen!)}
				>
					Confirm
				</button>
				{skip && (
					<button
						type="button"
						className="btn"
						onClick={() => confirmChoice(SKIP_CONTROL)}
					>
						Skip (decline take-control)
					</button>
				)}
			</div>
		</ChoiceWindow>
	)
}

/** The Location picker every choice of Locations goes through — the Location
 *  choice and a card choice that offers only Locations in play. It lays them
 *  out by area like the board: Your Location Area and the Neutral Zone always,
 *  the opponent's area when it holds one on offer. Every Location carries its
 *  Away Teams and ships; the ones not on offer stay, greyed, so the tokens
 *  around the table can still be read. */
function LocationPicker({
	offered,
	disabled,
	selected,
}: {
	offered: readonly CardInstanceId[]
	/** greyed with the engine's reason (CHOOSE_CARDS `disabled`) */
	disabled: ReadonlyMap<CardInstanceId, string>
	selected: readonly CardInstanceId[]
}) {
	const projected = useProjected()
	const viewer = useViewerSeat()
	if (projected === null) return null
	const zone = (ref: ZoneRef) => projected.zones[zoneKey(ref)] ?? []
	const theirs = zone({ k: 'LOCATION_AREA', seat: otherSeat(viewer) })
	const groups: [string, readonly CardInstanceId[]][] = [
		['Your Location Area', zone({ k: 'LOCATION_AREA', seat: viewer })],
		[
			'Neutral Zone',
			([0, 1, 2] as const).flatMap((slot) => zone({ k: 'NEUTRAL_ZONE', slot })),
		],
	]
	if (theirs.some((iid) => offered.includes(iid) || disabled.has(iid)))
		groups.push(["Opponent's Location Area", theirs])
	const shown = new Set(groups.flatMap(([, iids]) => iids))
	const elsewhere = offered.filter((iid) => !shown.has(iid))
	if (elsewhere.length > 0) groups.push(['Elsewhere', elsewhere])

	return (
		<div className="candidate-groups location-groups">
			{groups
				.filter(([, iids]) => iids.length > 0)
				.map(([label, iids]) => (
					<div key={label} className="candidate-group">
						<span className="candidate-group-label">{label}</span>
						<div className="candidate-row">
							{iids.map((iid) => {
								const isOffered = offered.includes(iid)
								const reason = disabled.get(iid)
								const isSel = selected.includes(iid)
								return (
									<div
										key={iid}
										className={`candidate-tile location-tile${isSel ? ' candidate-selected' : ''}`}
										title={reason}
									>
										<LocationCard
											iid={iid}
											selected={isSel}
											dimmed={!isOffered}
											reason={reason}
											onClick={
												isOffered
													? () => useGameStore.getState().cardClicked(iid)
													: undefined
											}
										/>
										<LocationLabel iid={iid} />
										{reason !== undefined && (
											<span className="muted small why-not">
												why not: {reason}
											</span>
										)}
									</div>
								)
							})}
						</div>
					</div>
				))}
		</div>
	)
}

/** Under a Fleet SHIP candidate: where its token is right now, so a choice like
 *  "beam to a SHIP … to send an Away Team where this ship is" shows the
 *  destination. Same wording as the phone tile's chip (tile/CardTile.tsx). */
function ShipWhere({ iid }: { iid: CardInstanceId }) {
	const projected = useProjected()
	const card = projected?.cards[iid]
	const at = card?.shipTokenAt ?? null
	const atDef = useDefForIid(at === 'SUPPLY' ? null : at)
	if (card?.zone.k !== 'FLEET') return null
	return (
		<span className="small ship-where">
			{at === null
				? 'token on card'
				: at === 'SUPPLY'
					? 'token in supply'
					: `at ${cardName(atDef) ?? at}`}
		</span>
	)
}

function LocationLabel({ iid }: { iid: CardInstanceId }) {
	const def = useDefForIid(iid)
	return <span className="small">{cardName(def) ?? iid}</span>
}

/** Which suit: each one as it lies in the Market. Its deck and its face-up
 *  card both stand for the suit. */
function ChooseSuitChoice({
	choice,
}: {
	choice: Extract<PendingChoice, { k: 'CHOOSE_SUIT' }>
}) {
	const projected = useProjected()
	return (
		<ChoiceWindow>
			<ChoiceHeader choice={choice} />
			<div className="candidate-row candidate-market">
				{choice.suits.map((suit: MarketSuit) => {
					const pick = () => confirmChoice(suit)
					const offers =
						projected?.zones[zoneKey({ k: 'MARKET_OFFER', suit })] ?? []
					return (
						<MarketSlot
							key={suit}
							suit={suit}
							deckPick={{ selected: false, whole: true, onClick: pick }}
						>
							{offers.map((iid) => (
								<div key={iid} className="candidate-tile">
									<CardSprite iid={iid} size="board" onClick={pick} />
								</div>
							))}
						</MarketSlot>
					)
				})}
			</div>
		</ChoiceWindow>
	)
}

function ChooseTraitChoice({
	choice,
}: {
	choice: Extract<PendingChoice, { k: 'CHOOSE_TRAIT' }>
}) {
	return (
		<ChoiceWindow>
			<ChoiceHeader choice={choice} source={false} />
			<BesideCard choice={choice}>
				<TraitPicks traits={choice.traits} />
			</BesideCard>
		</ChoiceWindow>
	)
}

function TraitPicks({ traits }: { traits: readonly TraitId[] }) {
	return (
		<div className="choice-tiles">
			{traits.map((trait) => (
				<button
					key={trait}
					type="button"
					className="choice-tile"
					onClick={() => confirmChoice(trait)}
				>
					{trait.replace(/_/g, ' ')}
				</button>
			))}
		</div>
	)
}

/** Which specialty: your own track bars, tapped. */
function ChooseSpecialtyChoice({
	choice,
}: {
	choice: Extract<PendingChoice, { k: 'CHOOSE_SPECIALTY' }>
}) {
	const pl = useProjected()?.players[choice.seat]
	return (
		<ChoiceWindow>
			<ChoiceHeader choice={choice} source={false} />
			<BesideCard choice={choice}>
				<div className="choice-options">
					{choice.specialties.map((s: SpecialtyId) => (
						<button
							key={s}
							type="button"
							className="track-pick"
							aria-label={s}
							onClick={() => confirmChoice(s)}
						>
							<SpecialtyBar
								specialty={s}
								position={pl?.specialties[s] ?? 0}
								multipliers={pl?.tracks[s] ?? []}
							/>
						</button>
					))}
				</div>
			</BesideCard>
		</ChoiceWindow>
	)
}

function ChooseDestinationChoice({
	choice,
}: {
	choice: Extract<PendingChoice, { k: 'CHOOSE_DESTINATION' }>
}) {
	const destinationDefault = useGameStore((s) => s.destinationDefault)
	const [remember, setRemember] = useState(destinationDefault !== null)
	const pick = (opt: 'DECK_TOP' | 'DISCARD') => {
		if (remember) useGameStore.getState().setDestinationDefault(opt)
		else useGameStore.setState({ destinationDefault: null })
		confirmChoice(opt)
	}
	const { seat } = choice
	return (
		<ChoiceWindow>
			<ChoiceHeader choice={choice} />
			<div className="choice-dest">
				<div className="dest-card">
					<CardSprite iid={choice.card} size="board" detailOnHover={false} />
				</div>
				<span className="dest-arrow" aria-hidden="true">
					▸
				</span>
				<div className="pile-picks">
					{choice.options.map((opt) =>
						opt === 'DECK_TOP' ? (
							<PilePick
								key={opt}
								zone={{ k: 'DRAW', seat }}
								label="Top of deck"
								picked={destinationDefault === opt}
								onClick={() => pick(opt)}
							/>
						) : (
							<PilePick
								key={opt}
								zone={{ k: 'DISCARD', seat }}
								label="Discard pile"
								faceUp
								picked={destinationDefault === opt}
								onClick={() => pick(opt)}
							/>
						),
					)}
				</div>
			</div>
			<label className="dest-remember">
				<input
					type="checkbox"
					checked={remember}
					onChange={(e) => setRemember(e.target.checked)}
				/>
				Remember decision
			</label>
		</ChoiceWindow>
	)
}

/** Up to this many amounts are laid out to tap; more get a stepper. */
const AMOUNT_TILES = 12

function ChooseAmountChoice({
	choice,
}: {
	choice: Extract<PendingChoice, { k: 'CHOOSE_AMOUNT' }>
}) {
	const [value, setValue] = useState(choice.min)
	const { min, max } = choice
	const step = (to: number) => setValue(Math.min(max, Math.max(min, to)))
	return (
		<ChoiceWindow>
			<ChoiceHeader choice={choice} source={false} />
			<BesideCard choice={choice}>
				{max - min < AMOUNT_TILES ? (
					<div className="choice-tiles">
						{Array.from({ length: max - min + 1 }, (_, i) => min + i).map(
							(n) => (
								<button
									key={n}
									type="button"
									className="choice-tile amount-tile"
									onClick={() => confirmChoice(n)}
								>
									{n}
								</button>
							),
						)}
					</div>
				) : (
					<div className="choice-actions amount-row">
						<button
							type="button"
							className="btn"
							onClick={() => step(value - 1)}
							aria-label="decrease"
						>
							−
						</button>
						<strong className="amount-value">{value}</strong>
						<button
							type="button"
							className="btn"
							onClick={() => step(value + 1)}
							aria-label="increase"
						>
							+
						</button>
						<button
							type="button"
							className="btn btn-primary"
							onClick={() => confirmChoice(value)}
						>
							Confirm {value}
						</button>
					</div>
				)}
			</BesideCard>
		</ChoiceWindow>
	)
}

// ---------------------------------------------------------------------------
// ordering / reactions
// ---------------------------------------------------------------------------

/** The printed wording of one of a card's operations, or our own when the
 *  printed text can't be matched. */
function useOpText(ref: OperationRef): {
	def: CardDef | null
	text: string | null
} {
	const def = useDefForIid(ref.card)
	const op = def?.operations[ref.opIndex]
	const stcc = def === null ? null : stccCard(def)
	const printed =
		def === null || stcc === null
			? null
			: printedOpFor(printedOps(stcc.text), def.operations, ref.opIndex)
	return {
		def,
		text: printed?.text ?? (op === undefined ? null : describeOperation(op)),
	}
}

/** Put things in order by tapping them: first tapped is first, tapping again
 *  takes it back out, and the last one left falls into place by itself. */
function useTapOrder(n: number) {
	const [picked, setPicked] = useState<number[]>([])
	const rest = Array.from({ length: n }, (_, i) => i).filter(
		(i) => !picked.includes(i),
	)
	const order = rest.length === 1 ? [...picked, ...rest] : picked
	return {
		order,
		done: order.length === n,
		toggle: (i: number) =>
			setPicked(
				picked.includes(i) ? picked.filter((p) => p !== i) : [...picked, i],
			),
		clear: () => setPicked([]),
	}
}

/** One card in a tap-to-order row, with its place in the order. */
function OrderTile({
	iid,
	place,
	text,
	onClick,
}: {
	iid: CardInstanceId
	/** 0 = not placed yet */
	place: number
	text?: string | null
	onClick: () => void
}) {
	const def = useDefForIid(iid)
	return (
		<div className={`order-tile${place > 0 ? ' order-placed' : ''}`}>
			<CardSprite
				iid={iid}
				size="board"
				selected={place > 0}
				detailOnHover={false}
				onClick={onClick}
			/>
			{place > 0 && <span className="order-place">{place}</span>}
			<strong className="order-tile-name">{cardName(def) ?? iid}</strong>
			{text !== null && text !== undefined && (
				<p className="order-tile-text">
					<OpText text={text} plain />
				</p>
			)}
		</div>
	)
}

function OrderOpTile({
	opRef,
	place,
	onClick,
}: {
	opRef: OperationRef
	place: number
	onClick: () => void
}) {
	const { text } = useOpText(opRef)
	return (
		<OrderTile iid={opRef.card} place={place} text={text} onClick={onClick} />
	)
}

function OrderActions({
	tap,
	confirm,
	keep,
}: {
	tap: ReturnType<typeof useTapOrder>
	confirm: () => void
	keep: () => void
}) {
	return (
		<div className="choice-actions">
			<button
				type="button"
				className="btn btn-primary"
				disabled={!tap.done}
				onClick={confirm}
			>
				Confirm order
			</button>
			<button type="button" className="btn" onClick={keep}>
				Any order
			</button>
			<button type="button" className="btn" onClick={tap.clear}>
				Clear
			</button>
		</div>
	)
}

const TAP_ORDER = <span className="choice-count">Tap them in order</span>

function OrderOperationsChoice({
	choice,
}: {
	choice: Extract<PendingChoice, { k: 'ORDER_OPERATIONS' }>
}) {
	const tap = useTapOrder(choice.pending.length)
	return (
		<ChoiceWindow>
			<ChoiceHeader choice={choice} extra={TAP_ORDER} />
			<div className="order-tiles">
				{choice.pending.map((ref, i) => (
					<OrderOpTile
						key={i}
						opRef={ref}
						place={tap.order.indexOf(i) + 1}
						onClick={() => tap.toggle(i)}
					/>
				))}
			</div>
			<OrderActions
				tap={tap}
				confirm={() => confirmChoice(tap.order.map((i) => choice.pending[i]!))}
				keep={() => confirmChoice(choice.pending)}
			/>
		</ChoiceWindow>
	)
}

function OptionalTriggersChoice({
	choice,
}: {
	choice: Extract<PendingChoice, { k: 'OPTIONAL_TRIGGERS' }>
}) {
	const [picked, setPicked] = useState<OperationRef[]>([])
	const toggle = (ref: OperationRef) => {
		setPicked((prev) => {
			const has = prev.some(
				(p) => p.card === ref.card && p.opIndex === ref.opIndex,
			)
			return has
				? prev.filter(
						(p) => !(p.card === ref.card && p.opIndex === ref.opIndex),
					)
				: [...prev, ref]
		})
	}
	const several = choice.offered.length > 1
	return (
		<ChoiceWindow>
			<ChoiceHeader choice={choice} sourceLabel="Triggered by" />
			<ul className="reaction-list">
				{choice.offered.map((ref) => (
					<ReactionRow
						key={`${ref.card}#${ref.opIndex}`}
						opRef={ref}
						order={
							picked.findIndex(
								(p) => p.card === ref.card && p.opIndex === ref.opIndex,
							) + 1
						}
						showOrder={several}
						onToggle={() => toggle(ref)}
					/>
				))}
			</ul>
			<div className="choice-actions">
				<button
					type="button"
					className="btn btn-primary"
					disabled={picked.length === 0}
					onClick={() => confirmChoice(picked)}
				>
					Use selected ({picked.length})
				</button>
				<button type="button" className="btn" onClick={() => confirmChoice([])}>
					{several ? 'Skip all' : 'Skip'}
				</button>
			</div>
			{several && (
				<p className="muted small">
					The reactions you pick resolve in the order you pick them.
				</p>
			)}
		</ChoiceWindow>
	)
}

/** One offered REACTION: its card, the card's printed wording of the
 *  operation, and the toggle. `order` is its place among the picked ones
 *  (0 = not picked); hovering highlights the card where it sits in play. */
function ReactionRow({
	opRef,
	order,
	showOrder,
	onToggle,
}: {
	opRef: OperationRef
	order: number
	/** several are offered, so the pick order matters */
	showOrder: boolean
	onToggle: () => void
}) {
	const { def, text } = useOpText(opRef)
	const setHoverIid = useGameStore((s) => s.setHoverIid)
	const picked = order > 0
	return (
		<li
			className={`reaction-row${picked ? ' reaction-picked' : ''}`}
			onClick={(e) => {
				// the whole row toggles; the button is the keyboard path
				if ((e.target as HTMLElement).closest('button') === null) onToggle()
			}}
			onMouseEnter={() => setHoverIid(opRef.card)}
			onMouseLeave={() => setHoverIid(null)}
		>
			<CardSprite
				iid={opRef.card}
				size="board"
				selected={picked}
				detailOnHover={false}
				hoverable={false}
			/>
			<div className="reaction-body">
				<strong className="reaction-name">{cardName(def) ?? opRef.card}</strong>
				{text !== null && (
					<p className="reaction-text">
						<OpText text={text} plain />
					</p>
				)}
			</div>
			<button
				type="button"
				className={`btn reaction-toggle${picked ? ' option-selected' : ''}`}
				aria-pressed={picked}
				onClick={onToggle}
			>
				{!picked ? 'Use' : showOrder ? `✓ ${order}` : '✓'}
			</button>
		</li>
	)
}

function ChooseWitnessChoice({
	choice,
}: {
	choice: Extract<PendingChoice, { k: 'CHOOSE_WITNESS' }>
}) {
	return (
		<ChoiceWindow>
			<ChoiceHeader choice={choice} />
			<div className="witness-sets">
				{choice.sets.map((set, si) => (
					<div key={si} className="witness-set">
						<span className="muted small">Witness set {si + 1}</span>
						<div className="witness-cards">
							{set.map((iid) => (
								<CardSprite
									key={iid}
									iid={iid}
									size="board"
									detailOnHover={false}
									onClick={() => confirmChoice(set)}
								/>
							))}
						</div>
						<button
							type="button"
							className="btn btn-primary"
							onClick={() => confirmChoice(set)}
						>
							Choose this set
						</button>
					</div>
				))}
			</div>
		</ChoiceWindow>
	)
}

function ChooseWildcardChoice({
	choice,
}: {
	choice: Extract<PendingChoice, { k: 'CHOOSE_WILDCARD_AS' }>
}) {
	return (
		<ChoiceWindow>
			<ChoiceHeader choice={choice} />
			<div className="choice-dest">
				<div className="dest-card">
					<CardSprite iid={choice.card} size="board" detailOnHover={false} />
				</div>
				<TraitPicks traits={choice.traits} />
			</div>
		</ChoiceWindow>
	)
}

function OrderCardsChoice({
	choice,
}: {
	choice: Extract<PendingChoice, { k: 'ORDER_CARDS' }>
}) {
	const tap = useTapOrder(choice.cards.length)
	return (
		<ChoiceWindow>
			<ChoiceHeader choice={choice} extra={TAP_ORDER} />
			<div className="order-tiles">
				{choice.cards.map((iid, i) => (
					<OrderTile
						key={iid}
						iid={iid}
						place={tap.order.indexOf(i) + 1}
						onClick={() => tap.toggle(i)}
					/>
				))}
			</div>
			<OrderActions
				tap={tap}
				confirm={() => confirmChoice(tap.order.map((i) => choice.cards[i]!))}
				keep={() => confirmChoice(choice.cards)}
			/>
		</ChoiceWindow>
	)
}
