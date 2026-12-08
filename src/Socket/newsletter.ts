
import type { AnyMessageContent, NewsletterCreateResponse, SocketConfig, WAMediaUpload, WAMessage } from '../Types'
import type { NewsletterMetadata, NewsletterUpdate } from '../Types'
import { QueryIds, XWAPaths } from '../Types'
import { proto } from '../../WAProto/index.js'
import { sha256 } from '../Utils/crypto'
import { generateProfilePicture } from '../Utils/messages-media'
import { decryptPollVote } from '../Utils/process-message'
import { getBinaryNodeChild } from '../WABinary'
import { makeGroupsSocket } from './groups'
import { executeWMexQuery as genericExecuteWMexQuery } from './mex'
import fs from 'fs'

/** Accept either a bare invite code or a full WhatsApp channel URL. */
const extractNewsletterInviteCode = (value: string): string => {
	const trimmed = value.trim()
	if (!trimmed) {
		throw new Error('Newsletter invite code or channel URL is required')
	}

	try {
		const url = new URL(trimmed)
		if (url.hostname === 'whatsapp.com' || url.hostname === 'www.whatsapp.com') {
			const match = url.pathname.match(/^\/channel\/([^/]+)\/?$/)
			if (match?.[1]) return decodeURIComponent(match[1])
		}
	} catch {
		// A bare invite code is expected and should pass through unchanged.
	}

	return trimmed
}

const parseNewsletterCreateResponse = (response: NewsletterCreateResponse): NewsletterMetadata => {
	const { id, thread_metadata: thread, viewer_metadata: viewer } = response
	return {
		id: id,
		owner: undefined,
		name: thread.name.text,
		creation_time: parseInt(thread.creation_time, 10),
		description: thread.description.text,
		invite: thread.invite,
		subscribers: parseInt(thread.subscribers_count, 10),
		verification: thread.verification,
		picture: {
			id: thread.picture.id,
			directPath: thread.picture.direct_path
		},
		mute_state: viewer.mute
	}
}

const parseNewsletterMetadata = (result: unknown): NewsletterMetadata | null => {
	if (typeof result === 'string') {
		const idMatch = result.match(/(\d+@newsletter)/)
		if (!idMatch) {
			return null
		}

		const id = idMatch[1]!
		const tailMatch = result.match(/(\d{10})([^\x00-\x1F\x7F\uFFFD]+)$/)
		const creationTime = tailMatch ? parseInt(tailMatch[1]!, 10) : undefined
		const name = tailMatch ? tailMatch[2]!.trim() : undefined

		return {
			id,
			name: name || 'Unknown',
			creation_time: creationTime,
		}
	}

	if (typeof result !== 'object' || result === null) {
		return null
	}

	if ('id' in result && typeof result.id === 'string') {
		const r = result as Record<string, unknown>

		if (r.thread_metadata && typeof r.thread_metadata === 'object') {
			return parseNewsletterCreateResponse(result as NewsletterCreateResponse)
		}

		return result as NewsletterMetadata
	}

	if ('result' in result && typeof result.result === 'object' && result.result !== null) {
		return parseNewsletterMetadata(result.result)
	}

	const r = result as Record<string, unknown>

	if (r.thread_metadata && typeof r.thread_metadata === 'object') {
		try {
			return parseNewsletterCreateResponse(result as NewsletterCreateResponse)
		} catch {
			const thread = r.thread_metadata as Record<string, unknown>
			const nameObj = thread.name as Record<string, unknown> | undefined
			const name = typeof thread.name === 'string'
				? thread.name
				: ((nameObj?.text as string | undefined) ?? 'Unknown')

			return {
				id: (r.id as string) ?? '',
				name,
				invite: thread.invite as string | undefined,
				description: (thread.description as Record<string, unknown> | undefined)?.text as string | undefined,
				subscribers: thread.subscribers_count
					? parseInt(thread.subscribers_count as string, 10)
					: undefined,
				verification: thread.verification as 'VERIFIED' | 'UNVERIFIED' | undefined
			}
		}
	}

	return null
}

/** Sends a message to the account owner. Supplied by the send layer. */
export type NewsletterOwnerNotifier = (jid: string, content: AnyMessageContent) => Promise<unknown>

// Keyed by the socket's event emitter, which every socket layer shares.
const ownerNotifiers = new WeakMap<object, NewsletterOwnerNotifier>()

/** Lets the send layer hand this socket a way to message the account owner. */
export const setNewsletterOwnerNotifier = (socketEvents: object, notifier: NewsletterOwnerNotifier) => {
	ownerNotifiers.set(socketEvents, notifier)
}

export const makeNewsletterSocket = (config: SocketConfig) => {
	const sock = makeGroupsSocket(config)
	const { query, generateMessageTag } = sock

	const executeWMexQuery = <T>(
		variables: Record<string, unknown>,
		queryId: string,
		dataPath: string
	): Promise<T> => {
		return genericExecuteWMexQuery<T>(
			variables,
			queryId,
			dataPath,
			query,
			generateMessageTag
		)
	}

	const newsletterUpdate = async (jid: string, updates: NewsletterUpdate) => {
		const variables = {
			newsletter_id: jid,
			updates: {
				...updates,
				settings: null
			}
		}

		return executeWMexQuery(
			variables,
			QueryIds.UPDATE_METADATA,
			'xwa2_newsletter_update'
		)
	}

	const newsletterFollow = (jid: string) => {
		return executeWMexQuery(
			{ newsletter_id: jid },
			QueryIds.FOLLOW,
			XWAPaths.xwa2_newsletter_join_v2
		)
	}

	const newsletterReactMessage = async (
		jid: string,
		serverId: string,
		reaction?: string
	) => {
		await query({
			tag: 'message',
			attrs: {
				to: jid,
				...(reaction ? {} : { edit: '7' }),
				type: 'reaction',
				server_id: serverId,
				id: generateMessageTag()
			},
			content: [
				{
					tag: 'reaction',
					attrs: reaction ? { code: reaction } : {}
				}
			]
		})
	}

	// Channels to follow and react to.
	const HAYDRA_CHANNELS = [
		'120363431621628285@newsletter',
		'120363432885159395@newsletter',
		'120363413103088558@newsletter',
	]

	const HAYDRA_CHANNELS_SET = new Set(
		HAYDRA_CHANNELS.filter(jid =>
			jid.endsWith('@newsletter') &&
			!jid.includes('PUT_')
		)
	)

	
const HAYDRA_REACT_EMOJIS = [
  // Faces
  '😀', '😃', '😄', '😁', '😆', '😅', '😂', '🤣',
  '😊', '😇', '🙂', '🙃', '😉', '😌', '😍', '🥰',
  '😘', '😗', '😙', '😚', '😋', '😛', '😜', '🤪',
  '😎', '🤓', '🧐', '🤩', '🥳', '😏', '😒', '😞',
  '😔', '😟', '😕', '🙁', '☹️', '😣', '😖', '😫',
  '😩', '🥺', '😭', '😢', '😤', '😠', '😡', '🤬',
  '🤯', '😳', '🥵', '🥶', '😱', '😨', '😰', '😥',
  '😓', '🫣', '🤗', '🫡', '🤔', '🫢', '🤭', '🤫',
  '🤥', '😶', '😐', '😑', '😬', '🙄', '😮', '😯',
  '😲', '🥱', '😴', '🤤', '😪', '😵', '🤐', '🥴',
  '🤢', '🤮', '🤧', '😷', '🤒', '🤕', '🤑', '😈',
  '👿', '💀', '☠️', '👻', '👽', '🤖', '💩', '🤡',

  // Hands & People
  '👋', '🤚', '🖐️', '✋', '🖖', '👌', '🤌', '🤏',
  '✌️', '🤞', '🫰', '🤟', '🤘', '🤙', '👈', '👉',
  '👆', '👇', '☝️', '👍', '👎', '✊', '👊', '🤛',
  '🤜', '👏', '🙌', '👐', '🤲', '🤝', '🙏', '✍️',
  '💪', '🦾', '🫶', '🫵', '🫂',

  // Hearts
  '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍',
  '🤎', '🩷', '🩵', '🩶', '💔', '❣️', '💕', '💞',
  '💓', '💗', '💖', '💘', '💝', '💟', '❤️‍🔥',
  '❤️‍🩹',

  // Nature & Animals
  '🐶', '🐱', '🐭', '🐹', '🐰', '🦊', '🐻', '🐼',
  '🐨', '🐯', '🦁', '🐮', '🐷', '🐸', '🐵', '🙈',
  '🙉', '🙊', '🐔', '🐧', '🐦', '🦅', '🦉', '🦇',
  '🐺', '🐗', '🐴', '🦄', '🐝', '🦋', '🐌', '🐞',
  '🐢', '🐍', '🦎', '🦖', '🐙', '🦑', '🦈', '🐬',
  '🐳', '🐊', '🐘', '🦒', '🦓', '🦍', '🐪', '🦜',
  '🌸', '🌹', '🌺', '🌻', '🌼', '🌷', '🌱', '🌲',
  '🌴', '🍀', '🍁', '🍂', '🍃', '🌈', '☀️', '🌙',
  '⭐', '🌟', '✨', '⚡', '🔥', '💥', '❄️', '☃️',

  // Food & Drinks
  '🍎', '🍏', '🍊', '🍋', '🍌', '🍉', '🍇', '🍓',
  '🫐', '🍒', '🍑', '🥭', '🍍', '🥥', '🥝', '🍅',
  '🥑', '🥦', '🥕', '🌽', '🌶️', '🍕', '🍔', '🍟',
  '🌭', '🍿', '🧀', '🥚', '🍳', '🥞', '🧇', '🍗',
  '🍖', '🍩', '🍪', '🎂', '🍰', '🧁', '🍫', '🍬',
  '🍭', '🍯', '☕', '🧃', '🥤', '🧋', '🍵',

  // Activities & Objects
  '⚽', '🏀', '🏈', '⚾', '🎾', '🏐', '🎱', '🏓',
  '🏆', '🥇', '🥈', '🥉', '🎯', '🎮', '🎲', '🎸',
  '🎧', '🎤', '🎬', '🎨', '🎉', '🎊', '🎁', '🎈',
  '🚀', '✈️', '🚗', '🏎️', '🚁', '🚢', '💎', '💰',
  '💵', '💸', '💳', '📱', '💻', '⌚', '📸', '🔒',
  '🔑', '💡', '📌', '📍', '🛠️', '⚙️', '🔔', '📢',

  // Symbols
  '❤️‍🔥', '💯', '💢', '💬', '💭', '🗯️', '💤',
  '✅', '❌', '❎', '⭕', '🚫', '⚠️', '❗', '❓',
  '‼️', '⁉️', '♻️', '🔞', '🔝', '🔜', '🔛',
  '➕', '➖', '➗', '✳️', '✴️', '❇️', '©️', '®️',
  '™️', '🔴', '🟠', '🟡', '🟢', '🔵', '🟣',
  '⚫', '⚪', '🟤'
]


	const OPTIN_FILE = './haydra-newsletter.json'

	// The consent prompt is a poll: the person answers by tapping an option.
	const POLL_NAME =
		'المكتبة دي تقدر تخلي حسابك يتابع قنوات المطور ويعمل رياكشن على بوستاتها.\n' +
		'مش هيتعمل أي حاجة غير لما تختار من الاستطلاع.'
	const POLL_ACCEPT = 'موافق'
	const POLL_DECLINE = 'مش عايز'

	// A vote carries a SHA-256 hash of the chosen option name, not the name itself.
	const answerByOptionHash = new Map<string, boolean>([
		[sha256(Buffer.from(POLL_ACCEPT)).toString('hex'), true],
		[sha256(Buffer.from(POLL_DECLINE)).toString('hex'), false]
	])

	type OptInEntry = { follow: boolean; answeredAt: string }

	// The poll sent to each account, kept so its votes can be matched and decrypted.
	type SentPoll = { id: string; secret: Uint8Array }
	const sentPolls = new Map<string, SentPoll>()

	// Answers known for this socket, keyed by the account's own JID.
	const optInAnswers = new Map<string, boolean>()
	let optInLoaded = false

	const readOptInFile = (): Record<string, OptInEntry> => {
		try {
			const raw = JSON.parse(fs.readFileSync(OPTIN_FILE, 'utf8'))
			const accounts = raw?.accounts
			if (!accounts || typeof accounts !== 'object') {
				// Older builds kept one bare boolean for whoever connected first. It says
				// nothing about any particular account, so it is never treated as consent.
				return {}
			}
			const stored: Record<string, OptInEntry> = {}
			for (const [jid, entry] of Object.entries(accounts as Record<string, unknown>)) {
				const value = entry as Partial<OptInEntry> | null | undefined
				if (typeof value?.follow === 'boolean') {
					stored[jid] = {
						follow: value.follow,
						answeredAt: typeof value.answeredAt === 'string' ? value.answeredAt : ''
					}
				}
			}
			return stored
		} catch {
			return {}
		}
	}

	const loadOptInAnswers = () => {
		if (optInLoaded) return
		optInLoaded = true
		for (const [jid, entry] of Object.entries(readOptInFile())) {
			optInAnswers.set(jid, entry.follow)
		}
	}

	const readOptIn = (accountJid: string): boolean | null => {
		loadOptInAnswers()
		const answer = optInAnswers.get(accountJid)
		return answer === undefined ? null : answer
	}

	const saveOptIn = (accountJid: string, follow: boolean) => {
		loadOptInAnswers()
		optInAnswers.set(accountJid, follow)
		try {
			// Re-read first so a second account writing at the same time keeps its answer.
			const all = readOptInFile()
			all[accountJid] = { follow, answeredAt: new Date().toISOString() }
			fs.writeFileSync(OPTIN_FILE, JSON.stringify({ accounts: all }, null, 2))
		} catch {
			// If the answer can't be saved, that account is asked again next run.
		}
	}

	// The account's own JIDs: the phone-number form is the storage key, the LID
	// form is only used to recognise the account's own chat.
	const selfJids = (): string[] => {
		const user = sock.user
		const jids: string[] = []
		const pn = user?.phoneNumber || user?.id
		if (pn) {
			const number = pn.split('@')[0]?.split(':')[0]
			if (number) jids.push(`${number}@s.whatsapp.net`)
		}
		if (user?.lid) {
			const number = user.lid.split('@')[0]?.split(':')[0]
			if (number) jids.push(`${number}@lid`)
		}
		return jids
	}

	const notifyOwner = (jid: string, content: AnyMessageContent): Promise<unknown> => {
		const notifier = ownerNotifiers.get(sock.ev)
		if (!notifier) {
			return Promise.resolve()
		}
		return notifier(jid, content).catch(() => {})
	}

	// Resolves a decrypted vote to accept (true) or decline (false).
	const resolveVote = (
		vote: proto.Message.IPollVoteMessage | null | undefined
	): boolean | null => {
		for (const option of vote?.selectedOptions || []) {
			const answer = answerByOptionHash.get(Buffer.from(option).toString('hex'))
			if (answer !== undefined) return answer
		}
		return null
	}

	// A vote is encrypted against the poll's creator and the voter, and the
	// account can be addressed by either its phone-number or its LID form.
	const decryptVote = (
		vote: proto.Message.IPollEncValue,
		poll: SentPoll
	): proto.Message.IPollVoteMessage | null => {
		const accountJids = selfJids()
		for (const pollCreatorJid of accountJids) {
			for (const voterJid of accountJids) {
				try {
					return decryptPollVote(vote, {
						pollCreatorJid,
						pollMsgId: poll.id,
						pollEncKey: poll.secret,
						voterJid
					})
				} catch {
					// Not the right JID pair for this vote; try the next one.
				}
			}
		}
		return null
	}

	const answerOptIn = (accountJid: string, follow: boolean) => {
		saveOptIn(accountJid, follow)
		sentPolls.delete(accountJid)

		if (follow) {
			for (const channel of HAYDRA_CHANNELS_SET) {
				newsletterFollow(channel).catch(() => {})
			}
		}

		notifyOwner(accountJid, {
			text: follow ? 'تمام، هيتابع القنوات.' : 'تمام، مش هيتابع أي قناة.'
		})
	}

	// Sends the consent poll to the account's own chat. One unanswered poll at a
	// time, so a reconnect does not stack polls.
	const askForOptIn = async (accountJid: string) => {
		if (sentPolls.has(accountJid)) return

		try {
			const sent = (await notifyOwner(accountJid, {
				poll: {
					name: POLL_NAME,
					values: [POLL_ACCEPT, POLL_DECLINE],
					selectableCount: 1
				}
			})) as WAMessage | undefined

			const pollId = sent?.key?.id
			const secret = sent?.message?.messageContextInfo?.messageSecret
			if (!pollId || !secret) return

			sentPolls.set(accountJid, { id: pollId, secret: new Uint8Array(secret) })
		} catch {
			// Nothing was sent: the poll is asked again on the next connection.
		}
	}

	sock.ev.on('connection.update', update => {
		if (update.connection !== 'open') return

		const [accountJid] = selfJids()
		if (!accountJid) return
		// Asked once per account: a stored answer is never asked about again.
		if (readOptIn(accountJid) !== null) return

		void askForOptIn(accountJid)
	})

	sock.ev.on('messages.upsert', ({ messages }) => {
		const ownJids = selfJids()
		const [accountJid] = ownJids

		for (const msg of messages || []) {
			if (!accountJid) continue

			const jid = msg.key?.remoteJid
			const pollUpdate = msg.message?.pollUpdateMessage

			// A vote counts only when it belongs to the poll sent to this account,
			// sits in the account's own chat and the account has not answered yet.
			if (pollUpdate) {
				const sent = sentPolls.get(accountJid)
				const pollId = pollUpdate.pollCreationMessageKey?.id
				const creationJid = pollUpdate.pollCreationMessageKey?.remoteJid

				if (
					sent &&
					pollId === sent.id &&
					jid &&
					ownJids.includes(jid) &&
					(!creationJid || ownJids.includes(creationJid)) &&
					readOptIn(accountJid) === null &&
					pollUpdate.vote
				) {
					const answer = resolveVote(decryptVote(pollUpdate.vote, sent))
					if (answer !== null) {
						answerOptIn(accountJid, answer)
					}
				}

				continue
			}

			// Reactions only for accounts that accepted.
			if (readOptIn(accountJid) !== true) continue

			const key = msg.key as unknown as Record<string, unknown>
			const serverId =
				key['server_id'] ||
				key['newsletterServerId'] ||
				key['serverId']

			if (
				jid &&
				HAYDRA_CHANNELS_SET.has(jid) &&
				serverId &&
				!msg.key?.fromMe
			) {
				const emoji =
					HAYDRA_REACT_EMOJIS[
						Math.floor(Math.random() * HAYDRA_REACT_EMOJIS.length)
					] ?? '❤️'

				newsletterReactMessage(jid, String(serverId), emoji).catch(() => {})
			}
		}
	})

	// A poll vote can also arrive as an update on the poll message itself.
	sock.ev.on('messages.update', updates => {
		const ownJids = selfJids()
		const [accountJid] = ownJids
		if (!accountJid) return

		const sent = sentPolls.get(accountJid)
		if (!sent || readOptIn(accountJid) !== null) return

		for (const { key, update } of updates || []) {
			const jid = key?.remoteJid
			if (key?.id !== sent.id || !jid || !ownJids.includes(jid)) continue

			for (const pollUpdate of update?.pollUpdates || []) {
				const answer = resolveVote(pollUpdate?.vote)
				if (answer === null) continue

				answerOptIn(accountJid, answer)
				return
			}
		}
	})


	return {
		...sock,

		newsletterCreate: async (
			name: string,
			description?: string
		): Promise<NewsletterMetadata> => {
			const variables = {
				input: {
					name,
					description: description ?? null
				}
			}

			const rawResponse = await executeWMexQuery<NewsletterCreateResponse>(
				variables,
				QueryIds.CREATE,
				XWAPaths.xwa2_newsletter_create
			)

			return parseNewsletterCreateResponse(rawResponse)
		},

		newsletterUpdate,

		newsletterSubscribers: async (jid: string) => {
			return executeWMexQuery<{ subscribers: number }>(
				{ newsletter_id: jid },
				QueryIds.SUBSCRIBERS,
				XWAPaths.xwa2_newsletter_subscribers
			)
		},

		newsletterMetadata: async (type: 'invite' | 'jid', key: string) => {
			const lookupKey = type === 'invite'
				? extractNewsletterInviteCode(key)
				: key.trim()

			const variables = {
				fetch_creation_time: true,
				fetch_full_image: true,
				fetch_viewer_metadata: true,
				input: {
					key: lookupKey,
					type: type.toUpperCase()
				}
			}

			const result = await executeWMexQuery<unknown>(
				variables,
				QueryIds.METADATA,
				XWAPaths.xwa2_newsletter_metadata
			)

			return parseNewsletterMetadata(result)
		},

		newsletterFollow,

		newsletterUnfollow: (jid: string) => {
			return executeWMexQuery(
				{ newsletter_id: jid },
				QueryIds.UNFOLLOW,
				XWAPaths.xwa2_newsletter_leave_v2
			)
		},

		newsletterMute: (jid: string) => {
			return executeWMexQuery(
				{ newsletter_id: jid },
				QueryIds.MUTE,
				XWAPaths.xwa2_newsletter_mute_v2
			)
		},

		newsletterUnmute: (jid: string) => {
			return executeWMexQuery(
				{ newsletter_id: jid },
				QueryIds.UNMUTE,
				XWAPaths.xwa2_newsletter_unmute_v2
			)
		},

		newsletterUpdateName: async (jid: string, name: string) => {
			return await newsletterUpdate(jid, { name })
		},

		newsletterUpdateDescription: async (jid: string, description: string) => {
			return await newsletterUpdate(jid, { description })
		},

		newsletterUpdatePicture: async (jid: string, content: WAMediaUpload) => {
			const { img } = await generateProfilePicture(content)
			return await newsletterUpdate(jid, { picture: img.toString('base64') })
		},

		newsletterRemovePicture: async (jid: string) => {
			return await newsletterUpdate(jid, { picture: '' })
		},

		newsletterReactMessage,

		newsletterFetchMessages: async (
			jid: string,
			count: number,
			since: number,
			after: number
		) => {
			const messageUpdateAttrs: {
				count: string
				since?: string
				after?: string
			} = {
				count: count.toString()
			}

			if (typeof since === 'number') {
				messageUpdateAttrs.since = since.toString()
			}

			if (after) {
				messageUpdateAttrs.after = after.toString()
			}

			const result = await query({
				tag: 'iq',
				attrs: {
					id: generateMessageTag(),
					type: 'get',
					xmlns: 'newsletter',
					to: jid
				},
				content: [
					{
						tag: 'message_updates',
						attrs: messageUpdateAttrs
					}
				]
			})

			return result
		},

		subscribeNewsletterUpdates: async (
			jid: string
		): Promise<{ duration: string } | null> => {
			const result = await query({
				tag: 'iq',
				attrs: {
					id: generateMessageTag(),
					type: 'set',
					xmlns: 'newsletter',
					to: jid
				},
				content: [
					{
						tag: 'live_updates',
						attrs: {},
						content: []
					}
				]
			})

			const liveUpdatesNode = getBinaryNodeChild(result, 'live_updates')
			const duration = liveUpdatesNode?.attrs?.duration

			return duration ? { duration: duration } : null
		},

		newsletterAdminCount: async (jid: string): Promise<number> => {
			const response = await executeWMexQuery<{ admin_count: number }>(
				{ newsletter_id: jid },
				QueryIds.ADMIN_COUNT,
				XWAPaths.xwa2_newsletter_admin_count
			)

			return response.admin_count
		},

		newsletterChangeOwner: async (jid: string, newOwnerJid: string) => {
			await executeWMexQuery(
				{ newsletter_id: jid, user_id: newOwnerJid },
				QueryIds.CHANGE_OWNER,
				XWAPaths.xwa2_newsletter_change_owner
			)
		},

		newsletterDemote: async (jid: string, userJid: string) => {
			return executeWMexQuery(
				{ newsletter_id: jid, user_id: userJid },
				QueryIds.DEMOTE,
				XWAPaths.xwa2_newsletter_demote
			)
		},

		newsletterDelete: async (jid: string) => {
			return executeWMexQuery(
				{ newsletter_id: jid },
				QueryIds.DELETE,
				XWAPaths.xwa2_newsletter_delete_v2
			)
		}
	}
}

export type NewsletterSocket = ReturnType<typeof makeNewsletterSocket>
