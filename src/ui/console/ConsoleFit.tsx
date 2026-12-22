import { useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { Space } from './Space'

/** The narrowest canvas the console is laid out for. */
export const MIN_CANVAS_W = 1080

/** The canvas of a phone held upright: the same table, stacked
 *  (`.console-upright` in console.css). */
export const UPRIGHT_W = 600

/** Fit the console to the device's space: the PC arrangement scaled to the
 *  width (iPad, a phone on its side, a narrow window), or the upright one on
 *  a phone held upright. Either way the canvas is exactly the screen: the
 *  table scrolls inside it and the hand dock stays pinned to the bottom. */
export function consoleFit(width: number, height: number) {
	const upright = width < UPRIGHT_W && height > width
	const scale = Math.min(1, width / (upright ? UPRIGHT_W : MIN_CANVAS_W))
	return { scale, width: width / scale, height: height / scale, upright }
}

export function ConsoleFit({ children }: { children: ReactNode }) {
	const host = useRef<HTMLDivElement>(null)
	const [fit, setFit] = useState<ReturnType<typeof consoleFit> | null>(null)
	useLayoutEffect(() => {
		const el = host.current
		if (!el || typeof ResizeObserver === 'undefined') return
		const measure = () => {
			const touch = window.matchMedia?.('(any-pointer: coarse)').matches
			const width = el.clientWidth
			const height = el.clientHeight
			setFit(
				(touch || width < MIN_CANVAS_W) && width > 0 && height > 0
					? consoleFit(width, height)
					: null,
			)
		}
		const observer = new ResizeObserver(measure)
		observer.observe(el)
		window.addEventListener('resize', measure)
		measure()
		return () => {
			observer.disconnect()
			window.removeEventListener('resize', measure)
		}
	}, [])
	return (
		<div ref={host} className="console-fit-host">
			<Space />
			<div
				className={`console-fit-canvas${fit ? ' console-fitted' : ''}${fit?.upright === true ? ' console-upright' : ''}`}
				style={
					fit
						? ({
								width: fit.width,
								height: fit.height,
								zoom: fit.scale,
								'--fit': fit.scale,
								'--canvas-h': `${fit.height}px`,
							} as CSSProperties)
						: undefined
				}
			>
				{children}
			</div>
		</div>
	)
}
