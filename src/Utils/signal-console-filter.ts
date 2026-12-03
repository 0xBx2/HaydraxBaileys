import type { ILogger } from './logger'

// libsignal (a third-party dependency) prints session housekeeping straight to console.info / console.warn,
// on every connect. These lines are only useful when debugging, so they are shown only while the socket's
// logger level is "debug" or "trace". Only these exact messages are affected; every other console call passes through.
const NOISY_PREFIXES = [
	'Closing session:',
	'Removing old closed session:',
	'Closing open session in favor of incoming prekey bundle',
	'Session already closed'
]

let installed = false
let activeLogger: ILogger | undefined

const debugEnabled = () => {
	const level = String(activeLogger?.level ?? 'info').toLowerCase()
	return level === 'debug' || level === 'trace'
}

const isNoisy = (args: unknown[]) => typeof args[0] === 'string' && NOISY_PREFIXES.some(p => (args[0] as string).startsWith(p))

/** hide libsignal's session chatter unless the logger level is debug/trace. Safe to call many times. */
export const silenceSignalConsole = (logger?: ILogger) => {
	activeLogger = logger ?? activeLogger
	if (installed) {
		return
	}

	installed = true
	for (const method of ['info', 'warn'] as const) {
		const original = console[method].bind(console)
		console[method] = (...args: unknown[]) => {
			if (isNoisy(args) && !debugEnabled()) {
				return
			}

			original(...args)
		}
	}
}
