# HaydraxBaileys

A TypeScript client for the WhatsApp Web multi-device protocol, forked from [Baileys](https://github.com/WhiskeySockets/Baileys).

It speaks WhatsApp's binary Noise/protobuf protocol over a WebSocket directly. There is no browser automation, no Selenium, no headless Chrome: you get a socket object, an event emitter, and a `sendMessage` method.

```ts
import makeWASocket, { useMultiFileAuthState } from 'qadeerxtechxbaileys'

const { state, saveCreds } = await useMultiFileAuthState('./session')
const sock = makeWASocket({ auth: state })
sock.ev.on('creds.update', saveCreds)
```

## Credits and lineage

This repository is a fork, and it is a fork of a fork. In order:

1. **[WhiskeySockets/Baileys](https://github.com/WhiskeySockets/Baileys)**: the original library, MIT licensed. Almost all of the protocol work here is theirs.
2. **[RedxBaileys](https://github.com/AbdulRehman19721986/RedxBaileys)** by Abdul Rehman Rajpoot: a fork of Baileys 7.0.0-rc15 with protocol and reliability patches.
3. **QadeerXTech Baileys** (`qadeerxtechxbaileys` on npm, version 7.0.0-rc18): the codebase this repository was forked from, which added the interactive-message support and the automatic channel follow described below.

If you want the maintained upstream library, use `@whiskeysockets/baileys`. This fork is kept for the specific bots built on it.

## Requirements

- **Node.js 20 or newer.** `engines` declares `>=20.0.0` and a `preinstall` script (`engine-requirements.js`) refuses to install on older runtimes.
- **Yarn 4** to work on the repository itself (`packageManager: yarn@4.9.2`, Corepack-managed). Installing the package as a dependency from npm or a git URL does not need Yarn.
- The package is **ESM** (`"type": "module"`). Import it, or use `require` only through a bundler that handles ESM.

## Install

The repository is not published to npm under its own name. Install it from GitHub:

```bash
npm install github:0xBx2/HaydraxBaileys
```

The `prepare` script compiles `src/` to `lib/` during install, so the install step takes a moment longer than a prebuilt package.

`package.json` still carries the upstream package name, so imports use that name:

```ts
import makeWASocket from 'qadeerxtechxbaileys'
```

### From a local clone

```bash
corepack enable
yarn install
yarn build          # tsc -> lib/ plus tsc-esm-fix
yarn example        # runs Example/example.ts with tsx
```

`yarn build` is what produces `lib/index.js` and `lib/index.d.ts`, which are the package's `main` and `types`. The example imports straight from `../src` through `tsx`, so it works without a build.

## Quick start

Link a number, print a pairing code, and answer `!ping`:

```ts
import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  useMultiFileAuthState
} from 'qadeerxtechxbaileys'

const PHONE_NUMBER = '' // e.g. '201234567890' to link with a pairing code instead of a QR

const start = async () => {
  const { state, saveCreds } = await useMultiFileAuthState('./session')
  const { version } = await fetchLatestBaileysVersion()

  const sock = makeWASocket({
    version,
    auth: state,
    browser: Browsers.androidPhone('Chrome') // this is already the default
  })

  sock.ev.on('creds.update', saveCreds)

  let pairingRequested = false
  sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
    if (qr && PHONE_NUMBER && !pairingRequested) {
      pairingRequested = true
      console.log('Pairing code:', await sock.requestPairingCode(PHONE_NUMBER))
    }

    if (connection === 'open') {
      console.log('Connected as', sock.user?.id)
    }

    if (connection === 'close') {
      const code = (lastDisconnect?.error as any)?.output?.statusCode
      if (code === DisconnectReason.loggedOut) {
        return console.log('Logged out. Delete ./session and pair again.')
      }
      setTimeout(start, 2000)
    }
  })

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return
    for (const m of messages) {
      if (m.key.fromMe || !m.message) continue
      const text = m.message.conversation ?? m.message.extendedTextMessage?.text
      if (text === '!ping') {
        await sock.sendMessage(m.key.remoteJid!, { text: 'pong' }, { quoted: m })
      }
    }
  })
}

start()
```

### Linking

| Method | How |
| --- | --- |
| QR code | Leave `PHONE_NUMBER` empty; a `qr` string arrives on `connection.update`. Render it with any QR library and scan from *Linked devices → Link a device*. |
| Pairing code | Set `PHONE_NUMBER`, choose *Link with phone number instead* on the phone, and read the code printed by `requestPairingCode`. |

`requestPairingCode(phoneNumber, customCode?)` takes an optional second argument for your own code. It must be exactly 8 plain ASCII characters; anything else is rejected by WhatsApp.

Keep `./session` private. It holds long-lived Signal keys and device credentials: anyone with that folder can act as the linked number.

## Socket options

Everything is optional except `auth`. Defaults come from `DEFAULT_CONNECTION_CONFIG` in `src/Defaults/index.ts`.

| Option | Default | What it does |
| --- | --- | --- |
| `auth` | - | **Required.** The `state` object from `useMultiFileAuthState`, or `{ creds, keys }` you build yourself. |
| `version` | `[2, 3000, 1054670094]` | WhatsApp Web version sent in the handshake. `fetchLatestBaileysVersion()` reads the live version from `web.whatsapp.com/sw.js` and falls back to the bundled value. |
| `browser` | `Browsers.androidPhone('Chrome')` | Device identity shown in *Linked devices*. Other helpers: `Browsers.ubuntu`, `macOS`, `windows`, `android`, `baileys`, `appropriate`. |
| `logger` | pino logger at `class: 'baileys'` | Any pino-compatible logger. |
| `printQRInTerminal` | `false` | Print the QR in the terminal. The `qr` value is always emitted on `connection.update` either way. |
| `syncFullHistory` | `false` | Set `true` to request full history on link. Also affects the web sub-platform sent to the server. |
| `markOnlineOnConnect` | `true` | Set `false` if you want your phone to keep receiving notifications while the socket is up. |
| `connectTimeoutMs` | `15000` | Handshake timeout. |
| `keepAliveIntervalMs` | `20000` | WebSocket ping interval. |
| `defaultQueryTimeoutMs` | `30000` | Timeout for server queries (newsletter, group and other WMex calls). |
| `maxMsgRetryCount` | `5` | Retries for a failed decryption before giving up. |
| `retryRequestDelayMs` | `150` | Delay before a retry request. |
| `emitOwnEvents` | `true` | Emit events for messages your own account sends. |
| `getMessage` | `async () => undefined` | Return a stored message by key. Needed for retries, poll vote decryption and message edits, so wire it to a store. |
| `msgRetryCounterCache` | - | A `CacheStore` (e.g. `NodeCache`) holding retry counters across reconnects. |
| `cachedGroupMetadata` | `async () => undefined` | Return group metadata from your own cache to skip a server round trip when sending. |
| `shouldIgnoreJid` | `() => false` | Return `true` to skip processing for a JID, e.g. broadcasts. |
| `generateHighQualityLinkPreview` | `false` | Fetch a larger thumbnail for link previews. |
| `countryCode` | `'US'` | Country code sent in the client payload. |

## Sending messages

`sendMessage(jid, content, options)` covers the usual content types. A few examples:

```ts
// text, with mentions
await sock.sendMessage(jid, { text: 'Hello @201234567890', mentions: ['201234567890@s.whatsapp.net'] })

// media
await sock.sendMessage(jid, { image: { url: './photo.jpg' }, caption: 'Caption' })
await sock.sendMessage(jid, { document: { url: './file.pdf' }, fileName: 'file.pdf', mimetype: 'application/pdf' })

// reaction, edit, delete, forward
await sock.sendMessage(jid, { react: { text: '👍', key: message.key } })
await sock.sendMessage(jid, { text: 'fixed text', edit: sent.key })
await sock.sendMessage(jid, { delete: sent.key })
await sock.sendMessage(jid, { forward: message })

// poll
await sock.sendMessage(jid, { poll: { name: 'Lunch?', values: ['Pizza', 'Koshary'], selectableCount: 1 } })

// quoted reply
await sock.sendMessage(jid, { text: 'pong' }, { quoted: message })
```

Contact cards (`contacts`), location, live location, audio, video and stickers go through the same method; the full content union is in `AnyMessageContent` in `src/Types/Message.ts`.

## Interactive messages

Buttons, lists and carousels are built into `sendMessage`: no `relayMessage` calls and no helper library. They are sent as native-flow interactive messages.

```ts
// buttons
await sock.sendMessage(jid, {
  title: 'Menu',
  text: 'Pick one:',
  footer: 'HaydraxBaileys',
  buttons: [
    { type: 'reply', displayText: 'Menu', id: '.menu' },
    { type: 'url', displayText: 'Website', url: 'https://example.com' },
    { type: 'copy', displayText: 'Copy my JID', copyCode: jid }
  ]
})
```

Supported button types: `reply`, `url`, `call`, `copy`, `reminder`, `cancelReminder`, `address`, `location`, and `list` (with `title` and `sections[].rows[]`). A button may also be given as `{ name, params }` to pass a raw WhatsApp native-flow button through unchanged.

```ts
// list
await sock.sendMessage(jid, {
  text: 'Choose a category',
  buttons: [
    {
      type: 'list',
      title: 'Open menu',
      sections: [
        { title: 'Main', rows: [{ title: 'Downloads', description: 'Files', id: '.menu download' }] }
      ]
    }
  ]
})

// carousel: each card needs image or video media
await sock.sendMessage(jid, {
  text: 'Featured',
  carousel: {
    cards: [
      { title: 'One', text: 'First card', image: { url: './one.jpg' }, buttons: [{ type: 'reply', displayText: 'Open', id: '.open 1' }] },
      { title: 'Two', text: 'Second card', video: { url: './two.mp4' }, buttons: [{ type: 'url', displayText: 'Visit', url: 'https://example.com' }] }
    ]
  }
})
```

Old template buttons are still available as `legacyButtons` (a `{ id, displayText }` array) and are sent as a `buttonsMessage`.

## Message store

`makeInMemoryStore` keeps chats, contacts and messages in memory with a bounded per-chat history, and can be snapshotted to JSON. It is not enabled automatically.

```ts
import { makeInMemoryStore } from 'qadeerxtechxbaileys'

const store = makeInMemoryStore({ maxMessagesPerChat: 1000 })
store.readFromFile('./store.json')

const sock = makeWASocket({
  auth: state,
  getMessage: async key =>
    key.remoteJid && key.id ? store.loadMessage(key.remoteJid, key.id)?.message : undefined
})

store.bind(sock.ev)

// periodic snapshot; call store.writeToFile on shutdown too
const timer = setInterval(() => store.writeToFile('./store.json'), 10_000)
timer.unref()
```

Store methods: `bind(ev)`, `loadMessage(jid, id)`, `readFromFile(path)`, `writeToFile(path)`, `toJSON()`, `close()`. `maxMessagesPerChat` defaults to 1000. Without a store wired to `getMessage`, retries and edits cannot be decrypted, because the library cannot recover the original message.

## Auth state

`useMultiFileAuthState(folder)` writes credentials and Signal keys as JSON files. Writes go to a temporary file and are then renamed over the target, so a crash mid-write leaves the previous `creds.json` intact instead of a truncated one. File mode is preserved.

Wrap the key store for speed:

```ts
import { makeCacheableSignalKeyStore } from 'qadeerxtechxbaileys'

const sock = makeWASocket({
  auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, logger) },
  logger
})
```

On hosts with ephemeral disks, persist the folder (or the credential JSON) to external storage on `creds.update`, and restore it before starting the socket.

## Other socket methods

```ts
// number and identity
const [exists] = await sock.onWhatsApp('201234567890')
const lid = await sock.getLIDForPN('201234567890@s.whatsapp.net')
const pn = await sock.getPNForLID('123456789@lid')

// groups
await sock.groupMetadata(groupJid)
await sock.groupCreate('Subject', ['201234567890@s.whatsapp.net'])
await sock.groupParticipantsUpdate(groupJid, [userJid], 'add')
await sock.groupUpdateSubject(groupJid, 'New subject')
await sock.groupInviteCode(groupJid)
await sock.groupRequestParticipantsList(groupJid)

// channels / newsletters
await sock.newsletterFollow(newsletterJid)
await sock.newsletterUnfollow(newsletterJid)
await sock.newsletterMetadata('jid', newsletterJid)
await sock.newsletterReactMessage(newsletterJid, serverId, '👍')

// presence, receipts, chat changes
await sock.readMessages([message.key])
await sock.sendPresenceUpdate('composing', jid)
await sock.chatModify({ archive: true, lastMessages: [] }, jid)

// lifecycle
await sock.logout()
sock.end(undefined)
```

JID helpers are exported too: `jidDecode`, `jidNormalizedUser`, `isJidGroup`, `isJidNewsletter`, `areJidsSameUser`.

## Automatic channel follow

**This fork follows a fixed WhatsApp channel on every connection.** In `src/Socket/newsletter.ts`, `makeNewsletterSocket` subscribes to the socket's own events:

- on `connection.update` with `connection === 'open'`, it calls `newsletterFollow` on a channel JID embedded in the source (base64-encoded, not a plain string);
- on `messages.upsert`, any post from that channel is reacted to with a random emoji from a fixed list (`❤️ 👍 🔥 👏 😍`).

Both calls swallow their errors, so a failure never breaks the socket. This is a behavior of the code, not something you opt into: if you do not want your account following and reacting to a third-party channel, remove that block in `src/Socket/newsletter.ts` (or use upstream Baileys).

## Disconnect reasons

`lastDisconnect.error` is a `Boom`; read `error.output.statusCode`.

| Code | Meaning | What to do |
| --- | --- | --- |
| `401` | Logged out | The session is dead. Delete it and pair again. |
| `403` | Forbidden | The account or number is restricted by WhatsApp. |
| `408` | Timed out | Reconnect. |
| `428` | Connection closed | Reconnect. |
| `440` | Connection replaced | The same session is open elsewhere. Do not reconnect in a loop. |
| `500` | Bad session | Reconnect; re-pair if it repeats. |
| `411` | Multidevice mismatch | Session or device mismatch. Re-pair if it repeats. |
| `503` | Service unavailable | Reconnect. |
| `515` | Restart required | Normal right after pairing. Reconnect. |

## Development

```bash
yarn install
yarn build          # compile to lib/
yarn lint           # tsc + eslint
yarn test           # jest unit and integration tests
yarn test:e2e       # end-to-end tests (needs a mock server)
yarn example        # Example/example.ts
yarn gen:protobuf   # regenerate WAProto from WAProto.proto
yarn bench:protocol # protocol benchmark script
```

`WAProto/index.js` and `WAProto/index.d.ts` are generated; do not edit them by hand.

## License

MIT, see [LICENSE](./LICENSE). The license and copyright notice come from the upstream project.

## Disclaimer

This project is not affiliated with, authorized by, or endorsed by WhatsApp or Meta. Automating a WhatsApp account is against WhatsApp's Terms of Service in many cases and can get a number banned. Use it on accounts you control, at your own risk.
