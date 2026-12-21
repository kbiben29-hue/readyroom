import { describe, expect, it } from 'vitest'
import { desktopFit, MAX_PORTRAIT_H } from './ConsoleFit'

describe('PC board fitting', () => {
	it('keeps the PC canvas wide enough in portrait and fits it to the screen', () => {
		for (const [width, height] of [
			[768, 1024],
			[820, 1180],
			[1024, 768],
			[1366, 1024],
			// a narrow window on a computer
			[900, 700],
		]) {
			const fit = desktopFit(width!, height!)
			expect(fit.width).toBeGreaterThanOrEqual(1080)
			expect(fit.width * fit.scale).toBeCloseTo(width!)
			expect(fit.height * fit.scale).toBeCloseTo(height!)
		}
	})

	it('fits a phone by width, keeping the whole canvas on screen sideways', () => {
		for (const [width, height] of [
			[390, 844],
			[844, 390],
			[932, 430],
		]) {
			const fit = desktopFit(width!, height!)
			expect(fit.width * fit.scale).toBeCloseTo(width!)
			// on its side the canvas is exactly the screen (the hand stays in view)
			if (width! > height!) expect(fit.height * fit.scale).toBeCloseTo(height!)
			else expect(fit.height).toBeLessThanOrEqual(MAX_PORTRAIT_H)
			expect(fit.rotateHint).toBe(width! < height!)
		}
	})
})
