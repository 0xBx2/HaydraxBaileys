import { DEFAULT_CONNECTION_CONFIG } from '../Defaults'
import type { UserFacingSocketConfig } from '../Types'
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

	return sock
}

export default makeWASocket
