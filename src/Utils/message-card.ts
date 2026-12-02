import type { WAMessage } from '../Types'
import { ANSI, BANNER_WIDTH, fit, supportsColor } from './startup-banner'
import { normalizeMessageContent } from './messages'

export type MessageCardInfo = {
	from: string
	chat: string
	isGroup: boolean
	type: string
	time: string
	preview: string
}

const MEDIA_LABELS: Record<string, string> = {
	imageMessage: 'image',
	videoMessage: 'video',
	audioMessage: 'audio',
	stickerMessage: 'sticker',
	documentMessage: 'document',
	contactMessage: 'contact',
	contactsArrayMessage: 'contacts',
	locationMessage: 'location',
	liveLocationMessage: 'live location',
	pollCreationMessage: 'poll',
	pollCreationMessageV2: 'poll',
	pollCreationMessageV3: 'poll',
	reactionMessage: 'reaction',
	buttonsResponseMessage: 'button reply',
	listResponseMessage: 'list reply',
	interactiveResponseMessage: 'interactive reply'
}

const phoneOf = (jid?: string | null) => (jid ? jid.split('@')[0]?.split(':')[0] || '' : '')

const formatTime = (ts: unknown) => {
	const seconds = typeof ts === 'number' ? ts : Number((ts as { toString?: () => string } | null)?.toString?.() ?? 0)
	const date = new Date(seconds > 0 ? seconds * 1000 : Date.now())
	return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

/** pull the display fields out of a message (pure, never needs a socket) */
export const describeMessage = (msg: WAMessage, groupName?: string): MessageCardInfo => {
	const jid = msg.key?.remoteJid || ''
	const isGroup = jid.endsWith('@g.us')
	const senderJid = isGroup ? msg.key?.participant || msg.participant : jid
	const number = phoneOf(senderJid)
	const from = msg.pushName ? (number ? `${msg.pushName} (${number})` : msg.pushName) : number || 'unknown'
	const chat = isGroup ? groupName || phoneOf(jid) || 'unknown group' : msg.pushName || phoneOf(jid) || 'unknown'

	const content = normalizeMessageContent(msg.message) as Record<string, any> | undefined
	const typeKey = content ? Object.keys(content).find(k => k !== 'messageContextInfo' && content[k]) : undefined
	const body = typeKey ? content?.[typeKey] : undefined

	let text = ''
	let type = 'unknown'
	if (typeKey === 'conversation') {
		type = 'text'
		text = String(body || '')
	} else if (typeKey === 'extendedTextMessage') {
		type = 'text'
		text = String(body?.text || '')
	} else if (typeKey) {
		type = MEDIA_LABELS[typeKey] || typeKey.replace(/Message$/, '')
		if (typeKey === 'reactionMessage') {
			text = String(body?.text || '')
		} else {
			text = String(body?.caption || '')
		}

		text = text ? `[${type}] ${text}` : `[${type}]`
	}

	return {
		from,
		chat,
		isGroup,
		type,
		time: formatTime(msg.messageTimestamp),
		preview: text.replace(/\s+/g, ' ').trim()
	}
}

/** build the card as a string (pure, so it can be tested without a terminal) */
export const renderMessageCard = (info: MessageCardInfo, color = supportsColor()) => {
	const { cyan, bold, dim, reset } = color ? ANSI : { cyan: '', bold: '', dim: '', reset: '' }
	const labelWidth = 7
	const valueWidth = BANNER_WIDTH - 2 - labelWidth - 1

	const row = (label: string, value: string) => {
		const plain = fit(value, valueWidth)
		const pad = ' '.repeat(Math.max(0, valueWidth - Array.from(plain).length))
		return `${cyan}│${reset} ${dim}${label.padEnd(labelWidth)}${reset} ${plain}${pad} ${cyan}│${reset}`
	}

	const head = ' MESSAGE'
	const headRest = ' '.repeat(BANNER_WIDTH - head.length)
	const line = '─'.repeat(BANNER_WIDTH)

	return [
		`${cyan}┌${line}┐${reset}`,
		`${cyan}│${reset}${bold}${head}${reset}${headRest}${cyan}│${reset}`,
		`${cyan}├${line}┤${reset}`,
		row('From', info.from),
		row('Chat', `${info.chat} (${info.isGroup ? 'group' : 'private'})`),
		row('Type', info.type),
		row('Time', info.time),
		row('Text', info.preview || '-'),
		`${cyan}└${line}┘${reset}`
	].join('\n')
}

/** print one card for a message. Never throws, so message handling is never affected. */
export const printMessageCard = (msg: WAMessage, groupName?: string) => {
	try {
		process.stdout.write(`${renderMessageCard(describeMessage(msg, groupName))}\n`)
	} catch {
		// a card must never break the message flow
	}
}
