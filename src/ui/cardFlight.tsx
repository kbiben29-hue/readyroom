// Cards move like on a real table (docs/ui-lcars.md §1). Just before a
// dispatch is drawn we note where every card and pile is; just after, each
// card that changed zone flies from the old place to the new one, the cards
// that only made room glide over, and Away Teams and ships travel to their
// Location. cardMoves.ts decides what moved; this only draws it.
//
// The flying copies live on document.body, outside the zoomed canvas, so they
// cross panels freely. The board itself is already in its final state: a
// flight never delays a click, and the real card is only kept see-through
// until its copy lands.
//
// Undo, passing the device, replay and loading leave `cardMotion` null, so
// they never animate; neither does anything under prefers-reduced-motion.

import { useEffect, useLayoutEffect, useRef } from 'react'
import { zoneKey } from '../engine/state'
import type { ZoneRef } from '../engine/resolver/queries'
import { cardName } from '../data/cardNames'
import {
	planCardMoves,
	planPieceMoves,
	type CardMotion,
	type CardMove,
	type PieceMove,
} from './cardMoves'
import { canAnimate } from './flight'
import { iconUrl } from './icons'
import { printedSuitUrl } from './printedIcons'
import { screenRects, zoomOf, type Box } from './screenRect'
import { cardImageUrl } from './stcc'
import { useGameStore } from './store'

const FLY_MS = 560
const GLIDE_MS = 380
const STAGGER_MS = 80
/** All of one dispatch's cards have left by then, however many there are. */
const MAX_STAGGER_MS = 900
/** Pile to pile (a reshuffle): a few cards stand for all of them. */
const MAX_PER_PILE = 4
/** More than this in the air and the rest simply appear. */
const MAX_LIVE = 30
const EASE = 'cubic-bezier(.3,.7,.3,1)'

// ---- where things are -----------------------------------------------------

/** The part that moves with a card: a Location brings its teams and ships. */
function body(el: HTMLElement): HTMLElement {
	return (
		el.closest<HTMLElement>(
			'.location-col, .fleet-col, .location-with-teams',
		) ?? el
	)
}

interface Spots {
	el: Map<string, HTMLElement>
	box: Map<string, Box>
}

/** Every card and pile on the table, first match wins: the board comes before
 *  the windows that repeat its cards. */
function look(): Spots {
	const spots: Spots = { el: new Map(), box: new Map() }
	const at = screenRects()
	for (const el of document.querySelectorAll<HTMLElement>(
		'.console [data-anchor]',
	)) {
		const key = el.dataset.anchor!
		if (spots.el.has(key)) continue
		const box = at(el)
		if (box.w === 0 || box.h === 0) continue
		// a card whose picture is still loading is stretched by its text
		if (key.startsWith('card:') && box.h > box.w * 1.5) box.h = box.w * 1.4
		// a card tilted in the fan: its own size, not the box around the tilt
		if (el.style.getPropertyValue('--r') !== '' && el.offsetWidth > 0) {
			const z = zoomOf(el)
			const w = el.offsetWidth * z
			const h = Math.min(box.h, el.offsetHeight * z)
			box.x += (box.w - w) / 2
			box.y += (box.h - h) / 2
			box.w = w
			box.h = h
		}
		spots.el.set(key, el)
		spots.box.set(key, box)
	}
	return spots
}

let dropped: { iid: string; box: Box } | null = null

/** A card let go over the table flies from there, not from its place in the
 *  hand (handDrag.ts). */
export function withDrop(iid: string, box: Box, play: () => void): void {
	dropped = { iid, box }
	try {
		play()
	} finally {
		dropped = null
	}
}

function find(
	spots: Spots,
	iid: string | null,
	zone: ZoneRef | null,
	owner: 0 | 1 | null,
): { key: string; box: Box } | null {
	const keys = [
		...(iid === null ? [] : [`card:${iid}`]),
		...(zone === null ? [] : [`zone:${zoneKey(zone)}`]),
		...(zone?.k === 'BEAMED' ? [`card:${zone.host}`] : []),
	]
	for (const key of keys) {
		const box = spots.box.get(key)
		if (box !== undefined) return { key, box }
	}
	// a pile of theirs that has no place on screen: somewhere on their side
	const key = `seat:${owner}`
	const side = zone !== null && 'seat' in zone ? spots.box.get(key) : undefined
	if (side === undefined) return null
	const w = 40
	return {
		key,
		box: {
			x: side.x + side.w / 2 - w / 2,
			y: side.y + side.h / 2 - w * 0.7,
			w,
			h: w * 1.4,
		},
	}
}

// ---- drawing --------------------------------------------------------------

interface Live {
	anims: Set<Animation>
	nodes: Set<HTMLElement>
}

function track(live: Live, anim: Animation, done?: () => void): void {
	live.anims.add(anim)
	const end = () => {
		live.anims.delete(anim)
		done?.()
	}
	anim.onfinish = end
	anim.oncancel = end
}

/** Keep the real thing out of sight until its copy lands. */
function hold(live: Live, el: Element, ms: number): void {
	track(
		live,
		el.animate([{ opacity: 0 }, { opacity: 0 }], {
			duration: ms,
			fill: 'none',
		}),
	)
}

const centre = (b: Box) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 })

function flyCard(
	live: Live,
	move: CardMove,
	from: Box,
	to: Box,
	delay: number,
): void {
	const big = from.w * from.h > to.w * to.h ? from : to
	const node = document.createElement('div')
	node.className = 'fly-card'
	node.setAttribute('aria-hidden', 'true')
	const inner = document.createElement('div')
	inner.className = 'fly-inner'
	node.appendChild(inner)
	if (move.def !== null) {
		const def = useGameStore
			.getState()
			.catalog?.defs.find((d) => d.id === move.def)
		const face = document.createElement('div')
		face.className = `fly-face${def ? ` card-suit-${def.suit.toLowerCase()}` : ''}`
		const url = def ? cardImageUrl(def) : null
		if (url !== null) {
			const img = document.createElement('img')
			img.src = url
			img.alt = ''
			face.appendChild(img)
		} else face.textContent = def ? (cardName(def) ?? '') : ''
		inner.appendChild(face)
	}
	const back = document.createElement('div')
	back.className = 'fly-back card-back'
	back.textContent = '✦'
	inner.appendChild(back)
	Object.assign(node.style, {
		left: `${big.x}px`,
		top: `${big.y}px`,
		width: `${big.w}px`,
		height: `${big.h}px`,
	})
	document.body.appendChild(node)
	live.nodes.add(node)

	const o = centre(big)
	const place = (b: Box, scale = 1, lift = 0, turn = 0) => {
		const c = centre(b)
		const s = Math.min(b.w / big.w, b.h / big.h) * scale
		return `translate(${c.x - o.x}px, ${c.y - o.y - lift}px) rotate(${turn}deg) scale(${s})`
	}
	const mid: Box = {
		x: (from.x + to.x) / 2,
		y: (from.y + to.y) / 2,
		w: (from.w + to.w) / 2,
		h: (from.h + to.h) / 2,
	}
	const dx = centre(to).x - centre(from).x
	const lift = Math.min(40, Math.hypot(dx, to.y - from.y) * 0.12)
	const timing = {
		duration: FLY_MS,
		delay,
		easing: EASE,
		fill: 'both' as const,
	}
	track(
		live,
		node.animate(
			[
				{ transform: place(from) },
				{
					transform: place(mid, 1.08, lift, Math.sign(dx) * 5),
					offset: 0.5,
				},
				{ transform: place(to) },
			],
			timing,
		),
		() => {
			node.remove()
			live.nodes.delete(node)
		},
	)
	const down = (d: boolean) => `rotateY(${d || move.def === null ? 180 : 0}deg)`
	track(
		live,
		inner.animate(
			[{ transform: down(move.downFrom) }, { transform: down(move.downTo) }],
			timing,
		),
	)
}

function flyPiece(
	live: Live,
	move: PieceMove,
	from: Box,
	to: Box,
	delay: number,
): void {
	const node = document.createElement('div')
	node.className = `fly-piece fly-seat-${move.seat}`
	node.setAttribute('aria-hidden', 'true')
	const url =
		move.piece === 'TEAM' ? iconUrl('AWAY_TEAM') : printedSuitUrl('SHIP')
	if (url === null) node.textContent = move.piece === 'TEAM' ? '●' : '▲'
	else {
		const icon = document.createElement('span')
		icon.style.setProperty('--icon', `url("${url}")`)
		node.appendChild(icon)
	}
	const a = centre(from)
	const b = centre(to)
	Object.assign(node.style, { left: `${a.x}px`, top: `${a.y}px` })
	document.body.appendChild(node)
	live.nodes.add(node)
	const dx = b.x - a.x
	const dy = b.y - a.y
	const s = Math.max(0.5, Math.min(1, to.w / 28))
	const at = (x: number, y: number, scale: number) =>
		`translate(-50%, -50%) translate(${x}px, ${y}px) scale(${scale})`
	track(
		live,
		node.animate(
			[
				{ transform: at(0, 0, 0.4), opacity: 0 },
				{ transform: at(dx * 0.1, dy * 0.1, 1.3), opacity: 1, offset: 0.2 },
				{
					transform: at(dx * 0.6, dy * 0.6 - 30, 1.2),
					opacity: 1,
					offset: 0.6,
				},
				{ transform: at(dx, dy, s), opacity: 1 },
			],
			{ duration: FLY_MS + 100, delay, easing: EASE, fill: 'both' },
		),
		() => {
			node.remove()
			live.nodes.delete(node)
		},
	)
}

function play(motion: CardMotion, was: Spots, live: Live): void {
	const now = look()
	const moves = planCardMoves(motion)
	const moved = new Set(moves.map((m) => m.toIid))

	// cards that stayed in their zone but had to make room
	for (const [key, el] of now.el) {
		if (!key.startsWith('card:') || moved.has(key.slice(5))) continue
		const a = was.box.get(key)
		const b = now.box.get(key)!
		if (a === undefined) continue
		const dx = a.x - b.x
		const dy = a.y - b.y
		if (Math.abs(dx) <= 2 && Math.abs(dy) <= 2) continue
		const z = zoomOf(el)
		track(
			live,
			body(el).animate(
				[
					{ transform: `translate(${dx / z}px, ${dy / z}px)` },
					{ transform: 'translate(0px, 0px)' },
				],
				// on top of the card's own transform (a raised hand)
				{ duration: GLIDE_MS, easing: EASE, composite: 'add' },
			),
		)
	}

	const perPile = new Map<string, number>()
	const flights: { move: CardMove; from: Box; to: Box; el?: HTMLElement }[] = []
	for (const move of moves) {
		const from = find(was, move.fromIid, move.from, move.owner)
		const to = find(now, move.toIid, move.to, move.owner)
		if (to === null) continue
		const el = to.key.startsWith('card:') ? now.el.get(to.key) : undefined
		if (from === null) {
			// from a deck that is not on the table: it just comes into view
			if (el !== undefined)
				track(
					live,
					body(el).animate([{ opacity: 0 }, { opacity: 1 }], {
						duration: GLIDE_MS,
					}),
				)
			continue
		}
		if (from.key === to.key && !to.key.startsWith('card:')) continue
		if (!from.key.startsWith('card:') && el === undefined) {
			const pair = `${from.key}>${to.key}`
			const n = (perPile.get(pair) ?? 0) + 1
			perPile.set(pair, n)
			if (n > MAX_PER_PILE) continue
		}
		flights.push({
			move,
			from: from.box,
			to: to.box,
			...(to.key === `card:${move.toIid}` && el !== undefined ? { el } : {}),
		})
	}
	const step = Math.min(
		STAGGER_MS,
		MAX_STAGGER_MS / Math.max(1, flights.length),
	)
	flights.forEach((f, i) => {
		if (live.nodes.size >= MAX_LIVE) return
		if (f.el !== undefined) hold(live, body(f.el), i * step + FLY_MS)
		flyCard(live, f.move, f.from, f.to, i * step)
	})

	const at = screenRects()
	for (const p of planPieceMoves(motion)) {
		const from = was.box.get(`card:${p.from}`)
		const card = now.el.get(`card:${p.to}`)
		if (from === undefined || card === undefined) continue
		const here = card.closest('.location-with-teams')
		// the new markers, last in their stack
		const marks =
			here === null
				? []
				: [
						...here.querySelectorAll(
							p.piece === 'SHIP'
								? `[data-ship="${p.ship}"]`
								: `.away-stack-${p.seat} .away-marker`,
						),
					].slice(-p.n)
		for (let i = 0; i < Math.min(p.n, MAX_PER_PILE); i++) {
			if (live.nodes.size >= MAX_LIVE) return
			const mark = marks[i]
			const delay = i * STAGGER_MS
			if (mark !== undefined) hold(live, mark, delay + FLY_MS + 100)
			const to = mark === undefined ? now.box.get(`card:${p.to}`)! : at(mark)
			flyPiece(live, p, from, to, delay)
		}
	}
}

export function CardFlightLayer() {
	const motion = useGameStore((s) => s.cardMotion)
	const live = useRef<Live>({ anims: new Set(), nodes: new Set() })
	const was = useRef<{ spots: Spots; before: CardMotion['before'] } | null>(
		null,
	)

	// The store tells its listeners before React redraws, so this still sees
	// the table as it was.
	useEffect(
		() =>
			useGameStore.subscribe((s, prev) => {
				if (s.cardMotion === prev.cardMotion) return
				if (s.cardMotion === null) was.current = null
				else if (was.current === null && canAnimate()) {
					const spots = look()
					if (dropped !== null)
						spots.box.set(`card:${dropped.iid}`, dropped.box)
					was.current = { spots, before: s.cardMotion.before }
				}
			}),
		[],
	)

	const clear = () => {
		for (const a of [...live.current.anims]) a.cancel()
		for (const n of live.current.nodes) n.remove()
		live.current.nodes.clear()
	}
	useLayoutEffect(() => {
		const seen = was.current
		was.current = null
		if (motion === null) {
			clear()
			return
		}
		if (seen === null) return
		try {
			play(
				{ before: seen.before, after: motion.after },
				seen.spots,
				live.current,
			)
		} catch {
			clear() // a flight must never break a move
		}
	}, [motion])
	useEffect(() => clear, [])
	return null
}
