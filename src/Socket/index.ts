import { DEFAULT_CONNECTION_CONFIG } from '../Defaults'
import type { UserFacingSocketConfig } from '../Types'
import { printMessageCard } from '../Utils/message-card'
import { printStartupBanner } from '../Utils/startup-banner'
import { makeCommunitiesSocket } from './communities'

// export the last socket layer
const makeWASocket = (config: UserFacingSocketConfig) => {
	const newConfig = {
		...DEFAULT_CONNECTION_CONFIG,
		...config
	}

	const sock = makeCommunitiesSocket(newConfig)

	// branded startup card, printed once per socket when the connection opens
	let bannerShown = false
	sock.ev.on('connection.update', ({ connection }) => {
		if (connection === 'open' && !bannerShown) {
			bannerShown = true
			const me = sock.user
			const id = me?.id ? me.id.split('@')[0]?.split(':')[0] : undefined
			printStartupBanner({
				session: me?.name && id ? `${me.name} (${id})` : me?.name || id,
				waVersion: newConfig.version
			})
		}
	})

	// one terminal card per incoming message; failures are swallowed
	sock.ev.on('messages.upsert', ({ messages, type }) => {
		if (type !== 'notify') {
			return
		}

		for (const msg of messages) {
			try {
				const jid = msg.key?.remoteJid
				const cached = jid?.endsWith('@g.us') ? newConfig.cachedGroupMetadata(jid) : undefined
				Promise.resolve(cached)
					.then(meta => printMessageCard(msg, meta?.subject))
					.catch(() => printMessageCard(msg))
			} catch {
				// never affect message handling
			}
		}
	})

	return sock
}

export default makeWASocket
