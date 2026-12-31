// Sound effects degrade to silence without an AudioContext (jsdom), and the
// red alert lighting still shows.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react'
import { RedAlertFlash } from './alertFlash'
import {
	playCue,
	redAlert,
	setSoundSettings,
	SOUND_KEY,
	type Cue,
} from './sound'

let root: Root | null = null
let host: HTMLElement | null = null

afterEach(() => {
	act(() => root?.unmount())
	host?.remove()
	root = null
	host = null
	localStorage.clear()
})

function mount(): HTMLElement {
	host = document.createElement('div')
	document.body.appendChild(host)
	root = createRoot(host)
	act(() => root!.render(<RedAlertFlash />))
	return host
}

describe('sound effects', () => {
	it('every cue is a silent no-op without Web Audio', () => {
		const cues: Cue[] = [
			'click',
			'play',
			'activate',
			'swoosh',
			'land',
			'pass',
			'endTurn',
			'mission',
			'alert',
			'warning',
			'undo',
			'beam',
			'victory',
			'defeat',
		]
		for (const c of cues) expect(() => playCue(c)).not.toThrow()
	})

	it('stores the settings per device', () => {
		setSoundSettings({ enabled: false, volume: 0.3 })
		expect(JSON.parse(localStorage.getItem(SOUND_KEY)!)).toEqual({
			enabled: false,
			music: true,
			ambience: true,
			volume: 0.3,
		})
		setSoundSettings({ enabled: true, volume: 0.6 })
	})

	it('a red alert flashes the screen red', () => {
		const el = mount()
		expect(el.querySelector('.red-alert-flash')).toBeNull()
		act(() => redAlert('alert'))
		expect(el.querySelector('.red-alert-flash.red-alert-alert')).not.toBeNull()
	})
})

/** Enough Web Audio for the beds: every node takes any call, and the
 *  oscillators are counted. */
function fakeAudio() {
	const running = new Set<object>()
	const param = () => ({
		value: 0,
		setValueAtTime: vi.fn(),
		linearRampToValueAtTime: vi.fn(),
		exponentialRampToValueAtTime: vi.fn(),
		setTargetAtTime: vi.fn(),
		cancelScheduledValues: vi.fn(),
	})
	const node = () => {
		const n = {
			gain: param(),
			frequency: param(),
			Q: param(),
			pan: param(),
			connect: (to: unknown) => to,
			disconnect: vi.fn(),
			start: () => running.add(n),
			stop: () => running.delete(n),
		}
		return n
	}
	class FakeContext {
		state = 'suspended'
		currentTime = 0
		sampleRate = 100
		destination = node()
		createGain = node
		createOscillator = node
		createBufferSource = node
		createBiquadFilter = node
		createConvolver = node
		createStereoPanner = node
		createBuffer = (_ch: number, len: number) => {
			const d = new Float32Array(len)
			return { duration: 1, getChannelData: () => d }
		}
		decodeAudioData = () => Promise.reject(new Error('no files here'))
		resume = () => {
			this.state = 'running'
			return Promise.resolve()
		}
		suspend = () => Promise.resolve()
	}
	vi.stubGlobal('AudioContext', FakeContext)
	vi.stubGlobal('fetch', () => Promise.reject(new Error('no files here')))
	return running
}

describe('the bridge ambience', () => {
	afterEach(() => {
		vi.unstubAllGlobals()
		vi.useRealTimers()
	})

	it('waits for the first press, follows the alert and the settings, and stops', async () => {
		vi.useFakeTimers()
		vi.resetModules()
		const running = fakeAudio()
		const s = await import('./sound')
		s.installSoundUnlock()
		s.setAmbience('bridge')
		expect(running.size).toBe(0)
		window.dispatchEvent(new Event('pointerdown'))
		await vi.advanceTimersByTimeAsync(0)
		const bridge = [...running]
		expect(bridge.length).toBeGreaterThan(0)
		// the chirps, voices and pings come round without breaking anything
		await vi.advanceTimersByTimeAsync(120_000)
		s.setAmbience('redAlert')
		expect(bridge.some((n) => running.has(n))).toBe(false)
		expect(running.size).toBeGreaterThan(0)
		await vi.advanceTimersByTimeAsync(120_000)
		s.setSoundSettings({ ambience: false })
		// (saving a setting queues jsdom's own storage event)
		await vi.advanceTimersByTimeAsync(0)
		expect(vi.getTimerCount()).toBe(0)
		s.setSoundSettings({ ambience: true })
		expect(vi.getTimerCount()).toBeGreaterThan(0)
		s.setAmbience(null)
		await vi.advanceTimersByTimeAsync(0)
		expect(vi.getTimerCount()).toBe(0)
	})
})
