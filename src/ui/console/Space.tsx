// Space, seen past the table (docs/ui-lcars.md §1): a nebula, three depths of
// drifting stars and, now and then, a ship far off. Pure decoration — it
// carries no game state and takes no input. Each star layer is one repeated
// tile moved by `transform` alone, so the browser paints it once and the GPU
// slides it: no per-frame work on an iPad. Styles: space.css.

import { memo } from 'react'
import type { CSSProperties } from 'react'
import './space.css'

/** Star colours: mostly white, a few warm and a few blue. */
const HUES = ['#fff', '#fff', '#dfe8ff', '#bcd0ff', '#ffe9c9'] as const

/** One square tile of stars as a CSS image. The same seed always draws the
 *  same sky, so a re-render or a reload never reshuffles it. */
export function starTile(
	seed: number,
	size: number,
	count: number,
	radius: number,
): string {
	let s = seed
	const next = () => {
		s = (s * 16807) % 2147483647
		return s / 2147483647
	}
	let dots = ''
	for (let i = 0; i < count; i++) {
		const r = radius * (0.5 + next() * 0.5)
		// kept whole inside the tile, so no star is cut at a seam
		const x = r + next() * (size - 2 * r)
		const y = r + next() * (size - 2 * r)
		const hue = HUES[Math.floor(next() * HUES.length)] ?? '#fff'
		const o = 0.5 + next() * 0.5
		dots += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(2)}" fill="${hue}" opacity="${o.toFixed(2)}"/>`
	}
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">${dots}</svg>`
	return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
}

/** Far to near: smaller, denser and slower to larger, sparser and quicker.
 *  `drift` is the seconds a layer takes to move by one tile. */
const LAYERS = [
	{ tile: 420, stars: 70, radius: 0.95, drift: 260 },
	{ tile: 560, stars: 34, radius: 1.5, drift: 190 },
	{ tile: 760, stars: 14, radius: 2.2, drift: 130 },
].map((l, i) => ({
	...l,
	image: starTile(4177 + i * 911, l.tile, l.stars, l.radius),
}))

export const Space = memo(function Space() {
	return (
		<div className="space" aria-hidden="true">
			<div className="space-nebula" />
			{LAYERS.map((l) => (
				<div
					key={l.tile}
					className="space-stars"
					style={
						{
							backgroundImage: l.image,
							'--tile': `${l.tile}px`,
							'--drift': `${l.drift}s`,
						} as CSSProperties
					}
				/>
			))}
			<div className="space-ship">
				<svg viewBox="0 0 60 12" width="60" height="12">
					<path d="M2 7 L30 4.5 L56 6.4 L30 8.4 Z" fill="#8f9ab5" />
					<path d="M20 4.9 L30 2.2 L36 4.9 Z" fill="#6d7793" />
					<circle cx="3" cy="7" r="1.8" fill="#8fd0ff" />
					<circle cx="42" cy="6.3" r=".6" fill="#fff3cf" />
					<circle cx="36" cy="6.2" r=".6" fill="#fff3cf" />
				</svg>
			</div>
		</div>
	)
})
