// The bridge hums: two ambience beds under the game, synthesized live with
// Web Audio, so there is nothing to download (the idea is Arkham's
// src/ui/sound.ts). sound.ts decides when a bed plays; this file only makes it.
//
//   bridge     engine hum, air in the vents, computer chirps, a far comm voice
//   redAlert   quieter and tenser: two low notes rubbing, a slow throb, a ping
//
// Everything here is decoration, so Math.random is fine: the engine never
// hears any of it.

export type Bed = 'bridge' | 'redAlert'

export interface PlayingBed {
	/** fade out over `secs`, then free everything */
	stop: (secs: number) => void
}

const FADE_IN_S = 3
/** Each bed's loudness, before the volume slider. */
export const BED_LEVEL: Record<Bed, number> = { bridge: 0.5, redAlert: 0.4 }

const rnd = (a: number, b: number) => a + Math.random() * (b - a)
const pick = <T>(xs: readonly T[]): T =>
	xs[Math.floor(Math.random() * xs.length)]!

// ---------------------------------------------------------------------------
// Building blocks
// ---------------------------------------------------------------------------

const NOISE_S = 6
const noises = new WeakMap<BaseAudioContext, AudioBuffer>()
const rooms = new WeakMap<BaseAudioContext, AudioBuffer>()

/** Low rumbling noise whose end runs into its start, so the loop never ticks. */
function brownNoise(c: BaseAudioContext): AudioBuffer {
	const have = noises.get(c)
	if (have !== undefined) return have
	const len = Math.floor(c.sampleRate * NOISE_S)
	const lap = Math.floor(c.sampleRate * 0.5)
	const b = c.createBuffer(2, len, c.sampleRate)
	for (let ch = 0; ch < 2; ch++) {
		const raw = new Float32Array(len + lap)
		let last = 0
		for (let i = 0; i < raw.length; i++) {
			last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02
			raw[i] = last * 3.5
		}
		const d = b.getChannelData(ch)
		d.set(raw.subarray(0, len))
		for (let i = 0; i < lap; i++) {
			const k = i / lap
			d[i] = raw[i]! * Math.sqrt(k) + raw[len + i]! * Math.sqrt(1 - k)
		}
	}
	noises.set(c, b)
	return b
}

/** The room: a short, soft echo. */
function room(c: BaseAudioContext): AudioBuffer {
	const have = rooms.get(c)
	if (have !== undefined) return have
	const len = Math.floor(c.sampleRate * 1.8)
	const b = c.createBuffer(2, len, c.sampleRate)
	for (let ch = 0; ch < 2; ch++) {
		const d = b.getChannelData(ch)
		for (let i = 0; i < len; i++)
			d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3)
	}
	rooms.set(c, b)
	return b
}

function filter(
	c: BaseAudioContext,
	type: BiquadFilterType,
	f: number,
	q = 0.7,
): BiquadFilterNode {
	const n = c.createBiquadFilter()
	n.type = type
	n.frequency.value = f
	n.Q.value = q
	return n
}

function level(c: BaseAudioContext, v: number): GainNode {
	const g = c.createGain()
	g.gain.value = v
	return g
}

/** What a passing sound is played into: dry and echoing outputs. */
interface Air {
	c: BaseAudioContext
	dry: AudioNode
	wet: AudioNode
}

/** Somewhere on the bridge: panned, and mostly echo when it is far away. */
function place(a: Air, vol: number, far: number): GainNode {
	const g = level(a.c, vol)
	let last: AudioNode = g
	if (typeof a.c.createStereoPanner === 'function') {
		const p = a.c.createStereoPanner()
		p.pan.value = rnd(-0.75, 0.75)
		g.connect(p)
		last = p
	}
	const dry = level(a.c, 1 - far)
	const wet = level(a.c, far)
	last.connect(dry).connect(a.dry)
	last.connect(wet).connect(a.wet)
	return g
}

function beep(
	c: BaseAudioContext,
	dest: AudioNode,
	t: number,
	f: number,
	secs: number,
	vol: number,
	to = f,
): void {
	const o = c.createOscillator()
	o.type = 'sine'
	o.frequency.setValueAtTime(f, t)
	if (to !== f) o.frequency.exponentialRampToValueAtTime(to, t + secs)
	const g = c.createGain()
	g.gain.setValueAtTime(0, t)
	g.gain.linearRampToValueAtTime(vol, t + 0.008)
	g.gain.setValueAtTime(vol, t + Math.max(0.008, secs - 0.02))
	g.gain.linearRampToValueAtTime(0, t + secs + 0.03)
	o.connect(g).connect(dest)
	o.start(t)
	o.stop(t + secs + 0.05)
}

// ---------------------------------------------------------------------------
// Passing sounds
// ---------------------------------------------------------------------------

/** A computer somewhere answers: a few quick notes, never quite the same. */
function chirp(a: Air, t: number): void {
	const dest = place(a, rnd(0.07, 0.14), 0.45)
	const base = pick([880, 988, 1175, 1319, 1480])
	switch (pick(['answer', 'count', 'sweep', 'pair'] as const)) {
		case 'answer': {
			const steps = pick([
				[1, 1.5, 1.25],
				[1.5, 1, 1.25, 1.5],
				[1, 1.125, 1.5],
			])
			steps.forEach((m, i) => beep(a.c, dest, t + i * 0.085, base * m, 0.06, 1))
			break
		}
		case 'count': {
			const n = 3 + Math.floor(rnd(0, 4))
			for (let i = 0; i < n; i++)
				beep(a.c, dest, t + i * 0.11, base * 1.5, 0.03, 0.8)
			break
		}
		case 'sweep':
			beep(a.c, dest, t, base, 0.16, 0.8, base * 1.6)
			beep(a.c, dest, t + 0.22, base * 1.6, 0.07, 0.8)
			break
		case 'pair':
			beep(a.c, dest, t, base, 0.1, 0.9)
			beep(a.c, dest, t + 0.16, base * 0.75, 0.14, 0.9)
			break
	}
}

/** A comm voice a deck away: the tune of speech, with no words in it. */
function voice(a: Air, t: number, tense: boolean): void {
	const { c } = a
	const far = place(a, tense ? 0.17 : 0.15, 0.55)
	// the channel opens and closes
	beep(c, far, t, 1245, 0.05, 0.35)
	beep(c, far, t + 0.08, 1661, 0.05, 0.35)
	const speech = filter(c, 'bandpass', 1300, 0.8)
	speech.connect(far)
	const mouth = c.createGain()
	mouth.gain.setValueAtTime(0, t)
	const f1 = filter(c, 'bandpass', 500, 5)
	const f2 = filter(c, 'bandpass', 1500, 7)
	mouth.connect(f1).connect(speech)
	mouth.connect(f2).connect(speech)
	const o = c.createOscillator()
	o.type = 'sawtooth'
	const pitch = rnd(105, 190)
	const pace = tense ? 0.75 : 1
	const syllables = Math.floor(tense ? rnd(4, 8) : rnd(7, 14))
	let at = t + 0.35
	o.frequency.setValueAtTime(pitch, t)
	for (let i = 0; i < syllables; i++) {
		const len = rnd(0.09, 0.2) * pace
		// the voice falls towards the end of the sentence
		const fall = 1.12 - 0.25 * (i / syllables)
		o.frequency.linearRampToValueAtTime(pitch * fall * rnd(0.94, 1.08), at)
		f1.frequency.setTargetAtTime(rnd(300, 800), at, 0.03)
		f2.frequency.setTargetAtTime(rnd(950, 2300), at, 0.03)
		mouth.gain.setTargetAtTime(rnd(0.7, 1), at, 0.015)
		mouth.gain.setTargetAtTime(0, at + len * 0.75, 0.025)
		at += len + (Math.random() < 0.18 ? rnd(0.2, 0.4) : 0.02)
	}
	o.connect(mouth)
	o.start(t)
	o.stop(at + 0.3)
	beep(c, far, at + 0.3, 1245, 0.05, 0.3)
}

/** Red Alert: one long ping going out into the dark. */
function ping(a: Air, t: number): void {
	const dest = place(a, 0.1, 0.75)
	const f = pick([622, 659])
	const o = a.c.createOscillator()
	o.frequency.setValueAtTime(f, t)
	o.frequency.linearRampToValueAtTime(f * 0.985, t + 1.6)
	const g = a.c.createGain()
	g.gain.setValueAtTime(0, t)
	g.gain.linearRampToValueAtTime(1, t + 0.015)
	g.gain.setTargetAtTime(0, t + 0.03, 0.35)
	o.connect(g).connect(dest)
	o.start(t)
	o.stop(t + 2.4)
}

/** Red Alert: the hull takes the strain. */
function creak(a: Air, t: number): void {
	const { c } = a
	const secs = rnd(1.2, 2.2)
	const dest = place(a, 0.35, 0.6)
	const src = c.createBufferSource()
	src.buffer = brownNoise(c)
	const f = filter(c, 'bandpass', rnd(150, 240), 14)
	f.frequency.setValueAtTime(f.frequency.value, t)
	f.frequency.linearRampToValueAtTime(rnd(260, 420), t + secs)
	const g = c.createGain()
	g.gain.setValueAtTime(0, t)
	g.gain.linearRampToValueAtTime(1, t + secs * 0.6)
	g.gain.linearRampToValueAtTime(0, t + secs)
	src.connect(f).connect(g).connect(dest)
	src.start(t, rnd(0, NOISE_S - secs))
	src.stop(t + secs + 0.05)
}

interface Passing {
	play: (a: Air, t: number) => void
	/** seconds of quiet before it comes round again */
	every: [number, number]
}

const PASSING: Record<Bed, Passing[]> = {
	bridge: [
		{ play: chirp, every: [4, 12] },
		{ play: (a, t) => voice(a, t, false), every: [28, 70] },
	],
	redAlert: [
		{ play: ping, every: [6, 10] },
		{ play: creak, every: [16, 34] },
		{ play: (a, t) => voice(a, t, true), every: [22, 45] },
	],
}

// ---------------------------------------------------------------------------
// The beds
// ---------------------------------------------------------------------------

/** The part that never stops. Returns its sources, to stop them later. */
function drone(
	c: BaseAudioContext,
	bed: Bed,
	out: AudioNode,
): AudioScheduledSourceNode[] {
	const on: AudioScheduledSourceNode[] = []
	const osc = (f: number, dest: AudioNode) => {
		const o = c.createOscillator()
		o.frequency.value = f
		o.connect(dest)
		on.push(o)
	}
	const note = (f: number, vol: number) => {
		const g = level(c, vol)
		g.connect(out)
		osc(f, g)
	}
	/** `param` drifts by ±depth, `hz` times a second */
	const drift = (param: AudioParam, hz: number, depth: number) => {
		const g = level(c, depth)
		g.connect(param)
		osc(hz, g)
	}
	const air = (n: BiquadFilterNode, vol: number): GainNode => {
		const s = c.createBufferSource()
		s.buffer = brownNoise(c)
		s.loop = true
		const g = level(c, vol)
		s.connect(n).connect(g).connect(out)
		on.push(s)
		return g
	}
	if (bed === 'bridge') {
		// the engines: two notes a hair apart turn over slowly; the higher ones
		// are what a phone's little speaker can still play
		note(55, 0.13)
		note(55.35, 0.13)
		note(110.2, 0.06)
		note(165.4, 0.045)
		note(220.6, 0.028)
		note(330.9, 0.01)
		const rumble = air(filter(c, 'lowpass', 190), 0.3)
		drift(rumble.gain, 0.07, 0.07)
		const vents = air(filter(c, 'bandpass', 620, 0.6), 0.34)
		drift(vents.gain, 0.11, 0.05)
	} else {
		// two low notes that rub, breathing every couple of seconds
		const breath = c.createGain()
		breath.gain.value = 0.7
		breath.connect(out)
		drift(breath.gain, 0.45, 0.3)
		const low = level(c, 0.12)
		low.connect(breath)
		osc(49, low)
		osc(51.9, low)
		const mid = level(c, 0.035)
		mid.connect(breath)
		osc(196, mid)
		osc(207.7, mid)
		air(filter(c, 'lowpass', 150), 0.2)
		// a thin, far whine
		note(1245, 0.0025)
	}
	return on
}

/** Start a bed into `dest`. It fades in, and its passing sounds come and go by
 *  themselves until `stop`. */
export function startBed(
	c: BaseAudioContext,
	bed: Bed,
	dest: AudioNode,
): PlayingBed {
	const out = c.createGain()
	out.gain.setValueAtTime(0, c.currentTime)
	out.gain.linearRampToValueAtTime(BED_LEVEL[bed], c.currentTime + FADE_IN_S)
	out.connect(dest)
	const echo = c.createConvolver()
	echo.buffer = room(c)
	echo.connect(out)
	const air: Air = { c, dry: out, wet: echo }

	const sources = drone(c, bed, out)
	for (const s of sources) s.start()

	const timers = new Set<ReturnType<typeof setTimeout>>()
	const wait = (p: Passing, secs: number) => {
		const id = setTimeout(() => {
			timers.delete(id)
			// a sleeping page's clock stands still: don't pile sounds up on it
			if (c.state === 'running') {
				try {
					p.play(air, c.currentTime + 0.05)
				} catch {
					// ambience must never break the game
				}
			}
			wait(p, rnd(...p.every))
		}, secs * 1000)
		timers.add(id)
	}
	// the first of each comes a little sooner
	for (const p of PASSING[bed]) wait(p, rnd(...p.every) * 0.6 + 1)

	return {
		stop(secs) {
			for (const id of timers) clearTimeout(id)
			timers.clear()
			fadeOut(c, out.gain, secs)
			const end = c.currentTime + secs + 0.05
			for (const s of sources) s.stop(end)
			sources[0]!.onended = () => out.disconnect()
		},
	}
}

/** From wherever the level is now down to silence. */
export function fadeOut(
	c: BaseAudioContext,
	p: AudioParam,
	secs: number,
): void {
	const t = c.currentTime
	const v = p.value
	p.cancelScheduledValues(t)
	p.setValueAtTime(v, t)
	p.linearRampToValueAtTime(0, t + secs)
}
