<p align="center">
  <img src="Media/haydra-banner.svg" alt="HaydraxBaileys" width="100%">
</p>

<p align="center">
  <img src="Media/haydra-logo.svg" alt="HaydraxBaileys logo" width="72" height="72">
</p>

<h1 align="center">HaydraxBaileys</h1>

<p align="center">A WhatsApp Web API for Node.js. TypeScript, ESM, no browser required.</p>
<p align="center">Bot built on it: <a href="https://haydraxbot.duckdns.org">haydraxbot.duckdns.org</a></p>

## What it is

HaydraxBaileys is a library that talks to WhatsApp Web directly. It opens a WebSocket to WhatsApp, runs the Noise handshake and the binary protobuf protocol, and gives you a socket object with an event emitter and a `sendMessage` method. There is no Selenium, no headless Chrome and no QR image parsing: WhatsApp renders the QR as a string and you decide how to show it.

It is a fork of Baileys, kept compatible with the WhatsApp protocol as it stands now, with interactive messages (buttons, lists, carousels) and a few reliability fixes built in.

## Install

Node.js 20 or newer is required. The `preinstall` script checks the runtime and refuses to install on anything older.

```bash
npm install haydraxbaileys
```

The package is not published on npm yet, so use this until the first publish:

```bash
npm install github:0xBx2/HaydraxBaileys
```

The `prepare` script compiles `src/` to `lib/` during install, so this takes a moment longer than installing a prebuilt package.

The package name is `haydraxbaileys`, so imports use that name:

```ts
import makeWASocket from 'haydraxbaileys'
```

### Working on the repository

```bash
corepack enable
yarn install
yarn build     # tsc -> lib/, then tsc-esm-fix
yarn example   # runs Example/example.ts with tsx
```

The repository uses Yarn 4 (`packageManager: yarn@4.9.2`). `yarn build` is what produces `lib/index.js` and `lib/index.d.ts`, which are the package's `main` and `types`. The example imports from `../src` through `tsx`, so it runs without a build.

## Quick start

Link a number, then answer `!ping`:

```ts
import makeWASocket, {
  DisconnectReason,
  fetchLatestBaileysVersion,
  useMultiFileAuthState
} from 'haydraxbaileys'

const PHONE_NUMBER = '' // e.g. '201234567890' to link with a pairing code instead of a QR

const start = async () => {
  const { state, saveCreds } = await useMultiFileAuthState('./session')
  const { version } = await fetchLatestBaileysVersion()

  const sock = makeWASocket({ version, auth: state })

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
##  View-once

View-once messages work out of the box because the default browser is `androidPhone` — WhatsApp only fanouts view-once messages to Android companions.

```ts
sock.ev.on('messages.upsert', ({ messages }) => {
  for (const m of messages) {
    const viewOnce = m.message?.viewOnceMessageV2?.message || m.message?.viewOnceMessage?.message
    if (viewOnce) {
      // a view-once image / video arrived — download it before it is opened elsewhere
      console.log('View-once received in', m.key.remoteJid)
    }
    // Unavailable fanout (not sent to this companion): a stub arrives instead
    if (m.messageStubParameters?.includes('view_once_unavailable')) {
      console.log('View-once unavailable for this device')
    }
  }
})
```

**How it works:**

- A view-once message sent to an Android companion is delivered normally and can be downloaded with the usual media helpers.
- If WhatsApp marks the fanout unavailable for this companion, the library emits a stub message with `view_once_unavailable` in `messageStubParameters` and ACKs it — your app can show a "View once: unavailable" placeholder instead of seeing nothing.
- To download view-once media reliably, wire `getMessage` to a message store (see [Store](#-message-store)) — retries and re-downloads need the original message, including its `messageContextInfo.messageSecret`.

---

### Linking a number

**How to link**

| Method | Steps |
| --- | --- |
| QR code | Leave `PHONE_NUMBER` empty. A `qr` string arrives on `connection.update`; render it with any QR library and scan it from *Linked devices → Link a device*. |
| Pairing code | Set `PHONE_NUMBER`, pick *Link with phone number instead* on the phone, and enter the code returned by `requestPairingCode`. |
| Custom code | Set `PAIR_CODE` to any 8 characters (empty = random) |

`requestPairingCode(phoneNumber, customCode?)` takes an optional second argument if you want your own code. It must be exactly 8 ASCII characters; anything else throws. The call waits for the connection to be ready before registering, so you can call it as soon as `qr` arrives.

Keep `./session` private. It holds long-lived Signal keys and the device credentials, and anyone with that folder can act as the linked number.

## Features

- **Multi-device socket.** One `makeWASocket` per session, an event emitter for messages, receipts, presence, calls, chats, contacts and groups.
- **Sending.** Text, mentions, images, video, audio and voice notes, documents, stickers, locations, contact cards, polls, reactions, edits, deletes and forwards, all through `sendMessage`.
- **Interactive messages.** Buttons, lists and carousels are part of `sendMessage`. No `relayMessage` calls and no extra helper library. Button types: `reply`, `url`, `call`, `copy`, `reminder`, `cancelReminder`, `address`, `location` and `list`, plus raw native-flow buttons as `{ name, params }`. Old template buttons are still available as `legacyButtons`.
- **Groups and channels.** Group metadata, create, participants, subject, invite code and join requests. Channel follow, unfollow, mute, create, update, metadata, subscriber count and reactions.
- **Identity helpers.** `onWhatsApp`, `getLIDForPN` and `getPNForLID` for phone number and LID mapping, plus the JID helpers (`jidDecode`, `jidNormalizedUser`, `isJidGroup`, `isJidNewsletter`, `areJidsSameUser` and friends).
- **Session safety.** `useMultiFileAuthState` writes each file to a temp file and renames it over the target, so a crash mid-write leaves the previous `creds.json` intact instead of a truncated one. File mode is preserved.
- **Message edits.** Encrypted `MESSAGE_EDIT` envelopes are decrypted into `messages.update` events when the original message is available through `getMessage`.
- **Optional store.** `makeInMemoryStore` keeps chats, contacts and messages in memory with a bounded per-chat history and JSON snapshots, for retries, poll votes and edits.
- **Live version discovery.** `fetchLatestBaileysVersion` reads the current WhatsApp Web version from `web.whatsapp.com/sw.js` and falls back to the bundled one.

### Sending a few message types

```ts
// text with a mention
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
```

### Buttons, lists, carousels

```ts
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

Each carousel card needs image or video media in its header.

## Configuration

`makeWASocket` takes an options object. Only `auth` is required; the rest come from `DEFAULT_CONNECTION_CONFIG` in `src/Defaults/index.ts`.

| Option | Default | What it does |
| --- | --- | --- |
| `auth` | required | The `state` from `useMultiFileAuthState`, or a `{ creds, keys }` object you build yourself. |
| `version` | `[2, 3000, 1054670094]` | WhatsApp Web version sent in the handshake. |
| `browser` | `Browsers.androidPhone('Chrome')` | Device identity shown in *Linked devices*. Other helpers: `ubuntu`, `macOS`, `windows`, `android`, `baileys`, `appropriate`. |
| `logger` | pino logger at `class: 'baileys'` | Any pino-compatible logger. |
| `printQRInTerminal` | `false` | Deprecated. The `qr` value is always emitted on `connection.update`, so handle it there instead. |
| `syncFullHistory` | `false` | Set `true` to request full history when linking. |
| `markOnlineOnConnect` | `true` | Set `false` to let the phone keep receiving notifications while the socket is up. |
| `connectTimeoutMs` | `15000` | Handshake timeout. |
| `keepAliveIntervalMs` | `20000` | WebSocket ping interval. |
| `defaultQueryTimeoutMs` | `30000` | Timeout for server queries (channels, groups and other WMex calls). |
| `maxMsgRetryCount` | `5` | Retries for a failed decryption before giving up. |
| `retryRequestDelayMs` | `150` | Delay before a retry request. |
| `emitOwnEvents` | `true` | Emit events for messages your own account sends. |
| `getMessage` | `async () => undefined` | Return a stored message by key. Needed for retries, poll vote decryption and edits, so wire it to a store. |
| `msgRetryCounterCache` | none | A `CacheStore` such as `NodeCache` holding retry counters across reconnects. |
| `cachedGroupMetadata` | `async () => undefined` | Return group metadata from your own cache to skip a server round trip when sending. |
| `shouldIgnoreJid` | `() => false` | Return `true` to skip processing for a JID, for example broadcasts. |
| `generateHighQualityLinkPreview` | `false` | Fetch a larger thumbnail for link previews. |
| `countryCode` | `'US'` | Country code sent in the client payload. |

### Message store

`makeInMemoryStore` is optional and not enabled automatically. Wire it to `getMessage` so retries, poll votes and edits can find the original message:

```ts
import { makeInMemoryStore } from 'haydraxbaileys'

const store = makeInMemoryStore({ maxMessagesPerChat: 1000 }) // the default
store.readFromFile('./store.json')

const sock = makeWASocket({
  auth: state,
  getMessage: async key =>
    key.remoteJid && key.id ? store.loadMessage(key.remoteJid, key.id)?.message : undefined
})

store.bind(sock.ev)

// periodic snapshot; also call store.writeToFile on shutdown
const timer = setInterval(() => store.writeToFile('./store.json'), 10_000)
timer.unref()
```

Store methods: `bind(ev)`, `loadMessage(jid, id)`, `readFromFile(path)`, `writeToFile(path)`, `toJSON()`, `close()`.

## 👥 Groups

```ts
// Metadata, participants, subject, invite link
const meta = await sock.groupMetadata('120363000000000000@g.us')
await sock.groupParticipantsUpdate('120363000000000000@g.us', ['923001234567@s.whatsapp.net'], 'add')
await sock.groupUpdateSubject('120363000000000000@g.us', 'New name')
const { code } = await sock.groupInviteCode('120363000000000000@g.us')

// Join-approval requests
await sock.groupRequestParticipantsList('120363000000000000@g.us')
await sock.groupRequestParticipantsUpdate('120363000000000000@g.us', ['923001234567@s.whatsapp.net'], 'approve')
```

---

### Caching the key store

```ts
import { makeCacheableSignalKeyStore } from 'haydraxbaileys'

const sock = makeWASocket({
  auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, logger) },
  logger
})
```

## Notes

- **Disconnect codes.** `lastDisconnect.error` is a `Boom`; read `error.output.statusCode` and compare it to `DisconnectReason`: `401` logged out, `403` forbidden, `408` timed out or connection lost, `411` multidevice mismatch, `428` connection closed, `440` connection replaced, `500` bad session, `503` service unavailable, `515` restart required right after pairing. On `401` the session is dead: delete it and pair again. On `440` the same session is open somewhere else, so find the other instance instead of reconnecting in a loop.
- **Sessions on ephemeral disks.** On hosts that lose their disk (containers, free dynos), persist the session folder or the credential JSON on `creds.update` and restore it before starting the socket.
- **Channel follow is opt-in.** On the first connection the socket sends one WhatsApp message to the account itself, asking whether it may follow the maintainer's channels and react to their posts. Nothing is followed and nothing is reacted to unless the account replies `1`; replying `2` declines. The answer is stored per account in `./haydra-newsletter.json` next to the process, keyed by the account's own number, and is never asked again. Delete that account's entry to be asked once more.
- **Not a bot framework.** There is no command handler, menu or database here. Those belong in your bot.
- **Terms of service.** This project is not affiliated with, authorized by or endorsed by WhatsApp or Meta. Automating a WhatsApp account is against WhatsApp's Terms of Service in many cases and can get a number banned. Use it on numbers you control, at your own risk.

## Credits

Built on [Baileys](https://github.com/WhiskeySockets/Baileys) by WhiskeySockets (MIT); this repository is a fork that also incorporates earlier community forks. See [LICENSE](./LICENSE).
