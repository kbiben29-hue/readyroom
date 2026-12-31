// Where an element really is on the screen. The console canvas is zoomed to
// fit small screens (ConsoleFit), and browsers disagree about what
// getBoundingClientRect says inside a zoomed box: new Chrome answers in screen
// pixels, older WebKit in the canvas's own. The host around the canvas is
// never zoomed, so comparing the two tells which one this browser does.

export interface Box {
	x: number
	y: number
	w: number
	h: number
}

function canvasOf(el: Element): HTMLElement | null {
	return el.closest<HTMLElement>('.console-fit-canvas')
}

/** The canvas zoom an element is drawn at (1 outside a fitted console). */
export function zoomOf(el: Element): number {
	const z = Number(canvasOf(el)?.style.getPropertyValue('--fit') || 1)
	return z > 0 ? z : 1
}

/** Reads many boxes at once: `const at = screenRects(); at(a); at(b)`. */
export function screenRects(): (el: Element) => Box {
	const factors = new Map<Element, number>()
	const factor = (canvas: HTMLElement): number => {
		const known = factors.get(canvas)
		if (known !== undefined) return known
		let k = 1
		if (zoomOf(canvas) !== 1) {
			const real = canvas.parentElement?.getBoundingClientRect().width ?? 0
			const said = canvas.getBoundingClientRect().width
			if (real > 0 && said > 0 && Math.abs(real / said - 1) > 0.02)
				k = real / said
		}
		factors.set(canvas, k)
		return k
	}
	return (el) => {
		const canvas = canvasOf(el)
		const k = canvas === null ? 1 : factor(canvas)
		const r = el.getBoundingClientRect()
		return { x: r.left * k, y: r.top * k, w: r.width * k, h: r.height * k }
	}
}
