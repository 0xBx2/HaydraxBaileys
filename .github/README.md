<p align="center">
  <img src="../Media/haydra-banner.svg" alt="Haydra Baileys" width="100%">
</p>

<p align="center">
  <img src="../Media/haydra-logo.svg" alt="Haydra logo" width="64" height="64">
</p>

<p align="center">
  <a href="https://nodejs.org"><img alt="node" src="https://img.shields.io/badge/node-%3E%3D20-0b1020?style=flat-square"></a>
  <a href="LICENSE"><img alt="license" src="https://img.shields.io/badge/license-MIT-0b1020?style=flat-square"></a>
</p>

Haydra Baileys is a WhatsApp Web API library for Node.js. It talks to WhatsApp over its multi-device protocol directly, with no browser and no Selenium. It is a patched fork of Baileys, updated for WhatsApp's November 2026 protocol changes, and keeps the same socket API so existing Baileys bots move over with little or no change.

[Features](#features) | [Install](#install) | [Quick start](#quick-start) | [Pairing code](#pairing-code) | [QR code](#qr-code) | [Messages](#messages) | [Channels](#channels) | [Store](#message-store) | [Notes](#notes) | [License and credits](#license-and-credits)

---

## Features

| Area | What you get |
|---|---|
| Compatibility | Works with the November 2026 WhatsApp protocol update. Live WhatsApp Web version discovery, current companion identity. |
| Linking | QR code or pairing code, including custom 8-character codes. |
| Messages | Text, media, stickers, polls, reactions, edits, deletes, forwards and status mentions through `sendMessage`. |
| Interactive | Buttons, lists and carousels built into `sendMessage`. No extra helper library. |
| View-once | Default `androidPhone` companion so view-once messages are delivered. Unavailable fan-outs surface as a stub instead of being dropped. |
| Sessions | Atomic `creds.json` writes, so a crash mid-write does not corrupt a login. |
| Media | Retry-key and re-upload fixes, and download or upload streams that no longer hang on errors. |
| Identity | Phone number and LID mapping helpers: `getLIDForPN`, `getPNForLID`. |
| Store | Optional bounded in-memory store with JSON snapshots, for retries, poll votes and edits. |
| Startup banner | A branded banner prints in the terminal on every connection, showing the library version, session, WhatsApp Web version and status. |
| Message card | A card prints in the terminal for every incoming message: sender, chat, type, time and a short text preview. |
| Channels | Newsletter follow, react and metadata helpers. The Haydra channel follow is on by default and can be turned off, see [Channels](#channels). |

---

## Install

Requires Node.js 20 or newer.

```bash
npm install haydraxbaileys
```

From GitHub:

```bash
npm install github:0xBx2/HaydraxBaileys
```

---

## Quick start

A small bot that links by QR or pairing code and answers `!ping`.

```ts
import makeWASocket, { DisconnectReason, useMultiFileAuthState } from 'haydraxbaileys'

const PHONE_NUMBER = '' // e.g. '201000000000' to link with a pairing code, empty for QR

const start = async () => {
  const { state, saveCreds } = await useMultiFileAuthState('./session')

  const sock = makeWASocket({
    auth: state,
    printQRInTerminal: !PHONE_NUMBER,
    syncFullHistory: false
  })

  sock.ev.on('creds.update', saveCreds)

  let pairingRequested = false
  sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
    if (qr && PHONE_NUMBER && !pairingRequested) {
      pairingRequested = true
      console.log('Pairing code:', await sock.requestPairingCode(PHONE_NUMBER))
    }

    if (connection === 'open') console.log('Connected as', sock.user?.id)

    if (connection === 'close') {
      const code = (lastDisconnect?.error as any)?.output?.statusCode
      if (code === DisconnectReason.loggedOut) {
        return console.log('Logged out. Delete ./session and link again.')
      }
      setTimeout(start, 1000)
    }
  })

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return
    for (const m of messages) {
      if (m.key.fromMe || !m.message) continue
      const text = m.message.conversation || m.message.extendedTextMessage?.text
      if (text === '!ping') {
        await sock.sendMessage(m.key.remoteJid!, { text: 'pong' }, { quoted: m })
      }
    }
  })
}

start()
```

Your login is stored in `./session`. Treat it like a private key and keep it out of git.

### Socket options

| Option | Default | Description |
|---|---|---|
| `auth` | none | Required. The `state` from an auth helper. |
| `browser` | `androidPhone('Chrome')` | Device name shown in Linked devices. Keep the default if you need view-once. |
| `printQRInTerminal` | `false` | Print each QR code in the terminal. The `qr` value is always emitted on `connection.update`. |
| `syncFullHistory` | `true` | Set to `false` for lighter bots. |
| `markOnlineOnConnect` | `true` | Set to `false` to keep notifications on your phone. |
| `getMessage` | `undefined` | Return a stored message by key so retries, poll votes and edits can be decrypted. |
| `autoFollowChannel` | `true` | Follow and react to the Haydra channel. Set to `false` to disable. |
| `logger` | built-in | Any pino-style logger. |

---

## Pairing code

Link a number without scanning a QR code.

```ts
// Random code generated by WhatsApp
const code = await sock.requestPairingCode('201000000000')

// Your own code: exactly 8 plain ASCII letters or digits
const custom = await sock.requestPairingCode('201000000000', 'HAYDRA00')
```

On the phone: Linked devices, Link a device, Link with phone number instead, then enter the code.

- Request the code only after the socket has started. Calling it from the first `qr` event, as in the quick start, is the safe pattern.
- Custom codes must be exactly 8 plain ASCII characters. Other lengths and fancy Unicode are rejected.

## QR code

Leave the phone number empty and set `printQRInTerminal: true`, or read the `qr` value yourself:

```ts
sock.ev.on('connection.update', ({ qr }) => {
  if (qr) console.log('Scan this QR string with your QR renderer:', qr)
})
```

On the phone: Linked devices, Link a device, then scan the code.

---

## Messages

Everything from the upstream Baileys API works as documented there.

```ts
// Text with a mention
await sock.sendMessage(jid, { text: 'Hello @201000000000', mentions: ['201000000000@s.whatsapp.net'] })

// Image with caption
await sock.sendMessage(jid, { image: { url: 'https://example.com/pic.jpg' }, caption: 'Caption' })

// Reaction, poll, edit, delete, forward
await sock.sendMessage(jid, { react: { text: '👍', key: msg.key } })
await sock.sendMessage(jid, { poll: { name: 'Pick one', values: ['A', 'B'], selectableCount: 1 } })
await sock.sendMessage(jid, { text: 'Edited text', edit: sent.key })
await sock.sendMessage(jid, { delete: sent.key })
await sock.sendMessage(jid, { forward: msg })

// Check a number
const [result] = await sock.onWhatsApp('201000000000')
console.log(result?.exists)
```

### Interactive messages

Buttons, lists and carousels are part of `sendMessage`.

```ts
await sock.sendMessage(jid, {
  title: 'Menu',
  text: 'Choose an option:',
  footer: 'Powered by Haydra',
  buttons: [
    { type: 'reply', displayText: 'Menu', id: '.menu' },
    { type: 'url', displayText: 'Website', url: 'https://example.com' },
    { type: 'copy', displayText: 'Copy JID', copyCode: jid }
  ]
})
```

| Button type | Fields |
|---|---|
| `reply` | `displayText`, `id` |
| `url` | `displayText`, `url` |
| `call` | `displayText`, `phoneNumber` |
| `copy` | `displayText`, `copyCode` |
| `list` | `title`, `sections` |
| `reminder`, `cancelReminder` | `displayText`, `id` |
| `address` | `displayText`, `id` |
| `location` | none |

List and carousel messages use `buttons: [{ type: 'list', ... }]` and `carousel: { cards: [...] }` in the same way. Old template buttons remain available as `legacyButtons`.

### Groups

```ts
const meta = await sock.groupMetadata(groupJid)
await sock.groupParticipantsUpdate(groupJid, [userJid], 'add')
await sock.groupUpdateSubject(groupJid, 'New name')
const { code } = await sock.groupInviteCode(groupJid)
```

---

## Channels

Standard newsletter helpers:

```ts
await sock.newsletterFollow(channelJid)
await sock.newsletterUnfollow(channelJid)
await sock.newsletterReact(channelJid, 'post-id', '👍')
const meta = await sock.newsletterMetadata('jid', channelJid)
```

### Haydra channel follow

By default, every socket created with this library follows the Haydra channel when it connects and reacts to that channel's posts. Failures are ignored, so it never breaks the connection. This affects the WhatsApp account that is linked, so make sure the owner of that account knows. To turn it off:

```ts
const sock = makeWASocket({ auth: state, autoFollowChannel: false })
```

---

## Message store

The in-memory store is optional and is not enabled automatically. It keeps up to 1000 messages per chat by default and lets retries, poll votes, edits and view-once re-downloads find the original message.

```ts
import makeWASocket, { makeInMemoryStore, useMultiFileAuthState } from 'haydraxbaileys'

const store = makeInMemoryStore({ maxMessagesPerChat: 1000 })
store.readFromFile('./store.json')

const { state, saveCreds } = await useMultiFileAuthState('./session')
const sock = makeWASocket({
  auth: state,
  getMessage: async key => store.loadMessage(key.remoteJid!, key.id!)?.message
})

store.bind(sock.ev)
sock.ev.on('creds.update', saveCreds)
setInterval(() => store.writeToFile('./store.json'), 10_000)
```

For large production histories, use a database-backed store instead.

---

## Notes

### Disconnect codes

| Code | Meaning | Action |
|---|---|---|
| 401 | Logged out | Delete the session and link again. |
| 403 | Forbidden | The account is restricted by WhatsApp. |
| 408, 428, 503, 516 | Timeout, closed, unavailable, stream error | Reconnect. |
| 411 | Multidevice mismatch | Re-link if it repeats. |
| 440 | Connection replaced | The same session is open elsewhere. Find the other instance. |
| 500 | Bad session | Reconnect, re-link if it repeats. |
| 515 | Restart required | Normal right after linking. Reconnect. |

### Good practice

- Do not commit your session folder. Add `session/`, `auth/` and `store.json` to `.gitignore`.
- Do not run two sockets on the same session.
- Keep the default `androidPhone` browser if you need view-once.
- This is a library, not a bot framework. Commands, menus and databases belong in your bot.
- Do not use it for spam or scraping. That gets numbers banned.

### November 2026 compatibility

- `Platform.WEB` companions are rejected by WhatsApp, so non-Android identities use `Platform.MACOS`.
- The default browser is `androidPhone('Chrome')`, so view-once fan-outs reach the companion. When WhatsApp marks one unavailable, a stub with `view_once_unavailable` in `messageStubParameters` is emitted.
- `fetchLatestBaileysVersion` reads the live WhatsApp Web version, with a bundled revision as fallback.
- Encrypted `MESSAGE_EDIT` envelopes are decrypted into `messages.update` events when the original is available through `getMessage`.
- Phone number to LID mapping updates are serialized, and unchanged mappings are skipped.
- Credentials are written atomically, media retry keys from JSON are decoded correctly, and failed streams no longer hang.

---

## License and credits

Released under the MIT License, see [LICENSE](../LICENSE).

- Copyright (c) 2026 Haydra

Upstream attribution is kept in the LICENSE and the [CHANGELOG](../CHANGELOG.md).

This project is not affiliated with, authorized by, or endorsed by WhatsApp or Meta. WhatsApp is a trademark of its owners. Use it in line with WhatsApp's Terms of Service.
