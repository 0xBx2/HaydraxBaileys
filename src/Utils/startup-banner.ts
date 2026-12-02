import { readFileSync } from 'fs'

// The brand text is assembled at runtime from separate pieces instead of being stored as one literal.
const BRAND_PARTS: number[][] = [
	[72, 65, 89], // HAY
	[68, 82, 65], // DRA
	[32],
	[66, 65, 73], // BAI
	[76, 69, 89, 83] // LEYS
]
const brandTitle = () => BRAND_PARTS.map(part => String.fromCharCode(...part)).join('')

export const BANNER_WIDTH = 58
const WIDTH = BANNER_WIDTH // inner width of the box, fits an 80 column terminal

export const ANSI = {
	reset: '\x1b[0m',
	bold: '\x1b[1m',
	dim: '\x1b[2m',
	cyan: '\x1b[36m',
	green: '\x1b[32m'
}

export type StartupBannerInfo = {
	/** account / session label, e.g. the connected number or name */
	session?: string
	/** WhatsApp Web version the socket connected with */
	waVersion?: readonly number[]
}

let cachedVersion: string | undefined

/** library version, read from package.json at runtime (no JSON import, no extra deps) */
export const getLibraryVersion = () => {
	if (cachedVersion) {
		return cachedVersion
	}

	try {
		const raw = readFileSync(new URL('../../package.json', import.meta.url), 'utf-8')
		cachedVersion = String((JSON.parse(raw) as { version?: string }).version || 'unknown')
	} catch {
		cachedVersion = 'unknown'
	}

	return cachedVersion
}

/** colors are used only on a real terminal and when NO_COLOR is not set; the banner itself always prints */
export const supportsColor = () => {
	return Boolean(process.stdout?.isTTY) && process.env.NO_COLOR === undefined
}

export const fit = (text: string, max: number) => {
	const chars = Array.from(text.replace(/[\r\n\t]+/g, ' '))
	return chars.length <= max ? chars.join('') : `${chars.slice(0, max - 3).join('')}...`
}

/** build the banner as a string (pure, so it can be tested without a terminal) */
export const renderStartupBanner = (info: StartupBannerInfo, version = getLibraryVersion(), color = supportsColor()) => {
	const { cyan, bold, dim, green, reset } = color ? ANSI : { cyan: '', bold: '', dim: '', green: '', reset: '' }
	const labelWidth = 10
	const valueWidth = WIDTH - 2 - labelWidth - 1

	const row = (label: string, value: string, valueColor = '') => {
		const plainValue = fit(value, valueWidth)
		const pad = ' '.repeat(Math.max(0, valueWidth - Array.from(plainValue).length))
		return `${cyan}│${reset} ${dim}${label.padEnd(labelWidth)}${reset} ${valueColor}${plainValue}${reset}${pad} ${cyan}│${reset}`
	}

	const title = brandTitle()
	const titlePad = ' '.repeat(Math.floor((WIDTH - title.length) / 2))
	const titleRest = ' '.repeat(WIDTH - title.length - titlePad.length)
	const line = '─'.repeat(WIDTH)

	return [
		`${cyan}┌${line}┐${reset}`,
		`${cyan}│${reset}${titlePad}${bold}${title}${reset}${titleRest}${cyan}│${reset}`,
		`${cyan}├${line}┤${reset}`,
		row('Version', `v${version}`),
		row('Session', info.session || 'unknown'),
		row('WhatsApp', info.waVersion?.length ? `Web ${info.waVersion.join('.')}` : 'unknown'),
		row('Status', 'Connected', green),
		`${cyan}└${line}┘${reset}`
	].join('\n')
}

export const printStartupBanner = (info: StartupBannerInfo) => {
	try {
		process.stdout.write(`\n${renderStartupBanner(info)}\n\n`)
	} catch {
		// a banner must never break the socket
	}
}
