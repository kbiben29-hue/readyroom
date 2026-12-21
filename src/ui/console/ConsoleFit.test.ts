import { describe, expect, it } from 'vitest'
import { consoleFit, MIN_CANVAS_W, UPRIGHT_W } from './ConsoleFit'

describe('fitting the console to the screen', () => {
	it('keeps the PC arrangement on tablets, sideways phones and narrow windows', () => {
		for (const [width, height] of [
			[768, 1024],
			[820, 1180],
			[1024, 768],
			[1366, 1024],
			[844, 390],
			[932, 430],
			// a narrow window on a computer
			[900, 700],
		]) {
			const fit = consoleFit(width!, height!)
			expect(fit.upright).toBe(false)
			expect(fit.width).toBeGreaterThanOrEqual(MIN_CANVAS_W)
			expect(fit.width * fit.scale).toBeCloseTo(width!)
			expect(fit.height * fit.scale).toBeCloseTo(height!)
		}
	})

	it('stacks the table on a phone held upright, filling the screen', () => {
		for (const [width, height] of [
			[375, 553],
			[390, 844],
			[430, 932],
		]) {
			const fit = consoleFit(width!, height!)
			expect(fit.upright).toBe(true)
			expect(fit.width).toBeCloseTo(UPRIGHT_W)
			expect(fit.width * fit.scale).toBeCloseTo(width!)
			expect(fit.height * fit.scale).toBeCloseTo(height!)
		}
	})
})
