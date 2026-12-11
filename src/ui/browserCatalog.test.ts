// The setup screen's crew list (availableDecks): one box's captains, or —
// with "Captains from both boxes" — Captain's Chair and To Boldly Go together.

import { describe, expect, it } from 'vitest'
import { availableDecks, loadBrowserCatalog } from './browserCatalog'

const catalog = loadBrowserCatalog()

describe('availableDecks', () => {
	it('offers only the picked box’s captains by default', () => {
		const one = availableDecks(catalog, 'ORIGINAL')
		const two = availableDecks(catalog, 'TBG')
		expect(one).toContain('PIC')
		expect(one).not.toContain('GEO')
		expect(two).toContain('GEO')
		expect(two).not.toContain('PIC')
	})

	it('offers both boxes’ captains with bothBoxes, whichever box is picked', () => {
		for (const box of ['ORIGINAL', 'TBG'] as const) {
			const both = availableDecks(catalog, box, [], true)
			expect(both).toContain('PIC')
			expect(both).toContain('GEO')
			// Second Contact crews still need the expansion
			const sc = availableDecks(catalog, box, ['SECOND_CONTACT'])
			for (const d of sc.filter(
				(d) =>
					!availableDecks(catalog, 'ORIGINAL').includes(d) &&
					!availableDecks(catalog, 'TBG').includes(d),
			))
				expect(both).not.toContain(d)
		}
	})
})
