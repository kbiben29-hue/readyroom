import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ConsoleFit } from './ConsoleFit'
import { starTile } from './Space'

describe('space behind the console', () => {
	it('draws the same sky for the same seed, whole stars only', () => {
		const tile = starTile(7, 100, 20, 2)
		expect(tile).toBe(starTile(7, 100, 20, 2))
		expect(tile).not.toBe(starTile(8, 100, 20, 2))
		const svg = decodeURIComponent(tile)
		const stars = [...svg.matchAll(/cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)"/g)]
		expect(stars).toHaveLength(20)
		for (const [, x, y, r] of stars)
			for (const at of [Number(x), Number(y)]) {
				expect(at - Number(r)).toBeGreaterThanOrEqual(-0.1)
				expect(at + Number(r)).toBeLessThanOrEqual(100.1)
			}
	})

	it('sits under the console, hidden from screen readers', () => {
		const host = document.createElement('div')
		host.innerHTML = renderToStaticMarkup(
			<ConsoleFit>
				<p>table</p>
			</ConsoleFit>,
		)
		const space = host.querySelector('.space')
		expect(space?.getAttribute('aria-hidden')).toBe('true')
		expect(space?.nextElementSibling?.className).toContain('console-fit-canvas')
	})
})
