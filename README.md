<p align="center">
  <img src="Media/haydra-banner.svg" alt="HaydraxBaileys" width="100%">
</p>

<p align="center">
  <img src="Media/haydra-logo.svg" alt="HaydraxBaileys logo" width="72" height="72">
</p>

<h1 align="center">HaydraxBaileys</h1>

<p align="center">WhatsApp Web API لـ Node.js — TypeScript, ESM, من غير متصفح.</p>
<p align="center">WhatsApp Web API for Node.js — TypeScript, ESM, no browser required.</p>
<p align="center">البوت المبني عليها: <a href="https://haydraxbot.duckdns.org">haydraxbot.duckdns.org</a></p>

---

# العربية

## ما هي المكتبة

**HaydraxBaileys** مكتبة TypeScript بتتكلم مع WhatsApp Web مباشرة: بتفتح WebSocket، بتعمل مصافحة Noise وبروتوكول protobuf الثنائي، وبتديك socket فيه event emitter ودالة `sendMessage`. مفيش Selenium، مفيش Chrome مخفي، ومفيش قراءة صورة QR — واتساب بيبعت الـQR كنص وانت اللي تقرر تعرضه إزاي.

هي **fork من Baileys** لـ WhatsApp متعدد الأجهزة (multi-device)، متظبطة على بروتوكول واتساب الحالي، ومعاها الرسائل التفاعلية (أزرار، قوائم، كاروسيل) وشوية إصلاحات في الاعتمادية.

- **الصيانة**: 0xBx2
- **الحزمة على npm**: `haydraxbaileys` (آخر إصدار 1.0.2)
- **الترخيص**: MIT — زي Baileys الأصلية

## التركيب

محتاج **Node.js 20** أو أحدث. في سكربت `preinstall` بيتأكد من إصدار Node ويرفض التركيب على أي إصدار أقدم.

```bash
npm install haydraxbaileys
```

لو عايز آخر كوميت على main بدل آخر إصدار منشور:

```bash
npm install github:0xBx2/HaydraxBaileys
```

التركيب من GitHub بيشغّل `prepare`، فالـ`src/` بيتحوّل لـ`lib/` وقت التركيب — بياخد وقت أطول شوية من الحزمة الجاهزة.

اسم الحزمة `haydraxbaileys`، فالاستيراد بيه:

```ts
import makeWASocket from 'haydraxbaileys'
```

## البدء السريع

اربط رقم، وبعدين ابعت `!ping`:

```ts
import makeWASocket, {
  DisconnectReason,
  fetchLatestBaileysVersion,
  useMultiFileAuthState
} from 'haydraxbaileys'

const PHONE_NUMBER = '' // مثال: '201234567890' عشان تربط بكود بدل QR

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

### ربط الرقم

| الطريقة | الخطوات |
| --- | --- |
| QR | سيب `PHONE_NUMBER` فاضي. الـ`qr` بيوصل على `connection.update`؛ اعرضه بأي مكتبة QR، وامسحه من *الأجهزة المرتبطة → ربط جهاز*. |
| كود الربط | حدد `PHONE_NUMBER`، اختار *الربط برقم الهاتف* على الموبايل، واكتب الكود اللي بيرجعه `requestPairingCode`. |
| كود مخصص | مرر حجة تانية لـ`requestPairingCode(phone, customCode)` — لازم 8 حروف ASCII بالظبط، وأي حاجة تانية بترمي خطأ. |

حافظ على مجلد `./session` سرّي: فيه مفاتيح Signal وبيانات الجهاز، وأي حد معاه المجلد ده يقدر يتصرف كأنه الرقم المربوط.

## قبل ما تستخدمها

حاجتين لازم تعرفهم قبل ما تربط أي رقم:

1. **دي مكتبة غير رسمية.** المشروع مش تابع لواتساب ولا Meta ولا معتمد منهم. تشغيل حساب واتساب آليًا مخالف لشروط استخدام واتساب في حالات كتير، **وممكن يتسبب في حظر الرقم**. استخدمها على أرقام بتملكها وعلى مسؤوليتك.
2. **في رسالة موافقة واحدة بتيجي من المكتبة نفسها، ومالهاش مفتاح إيقاف.** أول مرة الحساب يتصل، المكتبة بتبعت **استطلاع (poll) في شات الحساب مع نفسه** بيسأل إذا كان مسموح لها تتابع قنوات المطوّر وتعمل رياكشن على بوستاتها، والخيارات «موافق» و«مش عايز». **مفيش أي قناة بتتابع ومفيش أي رياكشن بيحصل قبل ما الحساب يختار «موافق»**. الإجابة بتتخزن لكل حساب في ملف `./haydra-newsletter.json` جنب التشغيل، وبيتسأل مرة واحدة بس — لو مسحت سطر الحساب من الملف هيتسأل تاني. لو مش عايز الخاصية دي خالص، ده سبب كفاية إنك تستخدم Baileys الأصلية بدل دي.

## الميزات

- **Socket متعدد الأجهزة.** `makeWASocket` واحد لكل جلسة، وevent emitter للرسائل والإيصالات والحضور والمكالمات والدردشات وجهات الاتصال والمجموعات.
- **الإرسال.** نص، منشن، صور، فيديو، صوت ورسائل صوتية، ملفات، استيكر، لوكيشن، كروت جهات اتصال، استطلاعات، رياكشن، تعديل، حذف، وإعادة توجيه — كلهم من `sendMessage`.
- **رسائل تفاعلية.** أزرار وقوائم وكاروسيل جوّه `sendMessage` نفسها، من غير `relayMessage` ولا مكتبة مساعدة. أنواع الأزرار: `reply`, `url`, `call`, `copy`, `reminder`, `cancelReminder`, `address`, `location`, `list`، وأزرار native-flow خام بصيغة `{ name, params }`. أزرار القوالب القديمة موجودة كـ`legacyButtons`.
- **المجموعات والقنوات.** بيانات المجموعة، إنشاء، أعضاء، اسم، كود دعوة، وطلبات الانضمام. وللقنوات: متابعة، إلغاء متابعة، كتم، إنشاء، تحديث، بيانات، عدد المشتركين، ورياكشن.
- **مساعدات الهوية.** `onWhatsApp`, `getLIDForPN`, `getPNForLID` للربط بين الرقم والـLID، ومعاهم مساعدات الـJID (`jidDecode`, `jidNormalizedUser`, `isJidGroup`, `isJidNewsletter`, `areJidsSameUser` وغيرهم).
- **أمان الجلسة.** `useMultiFileAuthState` بيكتب كل ملف في ملف مؤقت وبعدين يعيد تسميته، فلو العملية وقعت في نص الكتابة بيفضل `creds.json` القديم سليم مش مقطوع.
- **تعديل الرسائل.** رسائل `MESSAGE_EDIT` المشفّرة بتتفك لحدث `messages.update` لما الرسالة الأصلية تكون متاحة عن طريق `getMessage`.
- **مخزن اختياري.** `makeInMemoryStore` بيحفظ الدردشات وجهات الاتصال والرسائل في الذاكرة بتاريخ محدود لكل دردشة ولقطات JSON، للـretries وأصوات الاستطلاعات والتعديلات.
- **إصدار واتساب الحالي.** `fetchLatestBaileysVersion` بيقرا إصدار WhatsApp Web من `web.whatsapp.com/sw.js` ويرجع للإصدار المرفق لو فشل.

### أمثلة إرسال

```ts
// نص مع منشن
await sock.sendMessage(jid, { text: 'Hello @201234567890', mentions: ['201234567890@s.whatsapp.net'] })

// وسائط
await sock.sendMessage(jid, { image: { url: './photo.jpg' }, caption: 'Caption' })
await sock.sendMessage(jid, { document: { url: './file.pdf' }, fileName: 'file.pdf', mimetype: 'application/pdf' })

// رياكشن، تعديل، حذف، إعادة توجيه
await sock.sendMessage(jid, { react: { text: '👍', key: message.key } })
await sock.sendMessage(jid, { text: 'fixed text', edit: sent.key })
await sock.sendMessage(jid, { delete: sent.key })
await sock.sendMessage(jid, { forward: message })

// استطلاع
await sock.sendMessage(jid, { poll: { name: 'Lunch?', values: ['Pizza', 'Koshary'], selectableCount: 1 } })
```

```ts
// أزرار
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

// قائمة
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

// كاروسيل (كل كارت محتاج صورة أو فيديو في الهيدر)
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

## الإعدادات

`makeWASocket` بياخد object اختيارات. `auth` هو الوحيد المطلوب، والباقي من `DEFAULT_CONNECTION_CONFIG` في `src/Defaults/index.ts`.

| الاختيار | الافتراضي | بيعمل إيه |
| --- | --- | --- |
| `auth` | مطلوب | الـ`state` من `useMultiFileAuthState` أو `{ creds, keys }` من عندك. |
| `version` | `[2, 3000, 1054670094]` | إصدار WhatsApp Web في المصافحة. |
| `browser` | `Browsers.androidPhone('Chrome')` | هوية الجهاز في *الأجهزة المرتبطة*. |
| `logger` | pino بـ`class: 'baileys'` | أي logger متوافق مع pino. |
| `syncFullHistory` | `false` | `true` لطلب السجل الكامل وقت الربط. |
| `markOnlineOnConnect` | `true` | `false` عشان الموبايل يفضل يستقبل إشعارات والسوكيت شغال. |
| `connectTimeoutMs` | `15000` | مهلة المصافحة. |
| `keepAliveIntervalMs` | `20000` | فترة ping للـWebSocket. |
| `defaultQueryTimeoutMs` | `30000` | مهلة استعلامات السيرفر. |
| `maxMsgRetryCount` | `5` | عدد محاولات فك التشفير قبل الاستسلام. |
| `emitOwnEvents` | `true` | إطلاق أحداث لرسائل حسابك نفسه. |
| `getMessage` | `async () => undefined` | إرجاع رسالة مخزّنة بالـkey — لازم للـretries وأصوات الاستطلاعات والتعديلات. |
| `msgRetryCounterCache` | لا يوجد | `CacheStore` زي `NodeCache` لعدّادات المحاولات. |
| `cachedGroupMetadata` | `async () => undefined` | بيانات المجموعة من الكاش بتاعك بدل رحلة للسيرفر. |
| `shouldIgnoreJid` | `() => false` | `true` لتجاهل JID معين زي البرودكاست. |
| `generateHighQualityLinkPreview` | `false` | معاينة لينك بصورة أكبر. |
| `countryCode` | `'US'` | كود الدولة في client payload. |

### المخزن (اختياري)

```ts
import { makeInMemoryStore } from 'haydraxbaileys'

const store = makeInMemoryStore({ maxMessagesPerChat: 1000 })
store.readFromFile('./store.json')

const sock = makeWASocket({
  auth: state,
  getMessage: async key =>
    key.remoteJid && key.id ? store.loadMessage(key.remoteJid, key.id)?.message : undefined
})

store.bind(sock.ev)
const timer = setInterval(() => store.writeToFile('./store.json'), 10_000)
timer.unref()
```

### كاش مخزن المفاتيح

```ts
import { makeCacheableSignalKeyStore } from 'haydraxbaileys'

const sock = makeWASocket({
  auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, logger) },
  logger
})
```

## المجموعات

```ts
const meta = await sock.groupMetadata('120363000000000000@g.us')
await sock.groupParticipantsUpdate('120363000000000000@g.us', ['923001234567@s.whatsapp.net'], 'add')
await sock.groupUpdateSubject('120363000000000000@g.us', 'New name')
const { code } = await sock.groupInviteCode('120363000000000000@g.us')

await sock.groupRequestParticipantsList('120363000000000000@g.us')
await sock.groupRequestParticipantsUpdate('120363000000000000@g.us', ['923001234567@s.whatsapp.net'], 'approve')
```

## ملاحظات

- **أكواد الانقطاع.** `lastDisconnect.error` من نوع `Boom`؛ اقرا `error.output.statusCode` وقارنه بـ`DisconnectReason`: `401` خروج، `403` ممنوع، `408` مهلة أو فقد اتصال، `411` تعارض multi-device، `428` اتصال مقفول، `440` اتصال اتحل مكانه، `500` جلسة تالفة، `503` الخدمة مش متاحة، `515` إعادة تشغيل مطلوبة بعد الربط. على `401` الجلسة ميتة: امسحها واربط تاني. على `440` نفس الجلسة مفتوحة في مكان تاني — دور على النسخة التانية بدل حلقة إعادة اتصال.
- **جلسات على أقراص مؤقتة.** على استضافات بتفقد القرص (كونتينرات، dynos مجانية)، احفظ مجلد الجلسة أو JSON الاعتمادات على `creds.update` ورجّعه قبل تشغيل السوكيت.
- **مش إطار بوت.** مفيش command handler ولا منيو ولا قاعدة بيانات هنا؛ دول بتوع البوت بتاعك.
- **الشروط.** المشروع غير تابع لواتساب ولا Meta وغير معتمد منهم، والتشغيل الآلي لحساب واتساب ممكن يسبب حظر الرقم.

## الشكر والحقوق

مبنية على [Baileys](https://github.com/WhiskeySockets/Baileys) من WhiskeySockets (MIT)؛ الريبو ده fork وبيضم شغل forks مجتمع سابقة. الترخيص زي ما هو في [LICENSE](./LICENSE) — MIT.

البوت المبني عليها: [haydraxbot.duckdns.org](https://haydraxbot.duckdns.org)

---

# English

## What it is

**HaydraxBaileys** is a TypeScript library that talks to WhatsApp Web directly. It opens a WebSocket to WhatsApp, runs the Noise handshake and the binary protobuf protocol, and gives you a socket object with an event emitter and a `sendMessage` method. There is no Selenium, no headless Chrome and no QR image parsing: WhatsApp renders the QR as a string and you decide how to show it.

It is a **fork of Baileys** for WhatsApp multi-device, kept compatible with the WhatsApp protocol as it stands now, with interactive messages (buttons, lists, carousels) and a few reliability fixes built in.

- **Maintained by**: 0xBx2
- **Published on npm as**: `haydraxbaileys` (current version 1.0.2)
- **License**: MIT, same as upstream Baileys

## Install

Node.js 20 or newer is required. The `preinstall` script checks the runtime and refuses to install on anything older.

```bash
npm install haydraxbaileys
```

If you want the latest commit on `main` instead of the published release:

```bash
npm install github:0xBx2/HaydraxBaileys
```

Installing from GitHub runs `prepare`, which compiles `src/` to `lib/`, so it takes longer than the prebuilt package.

The package name is `haydraxbaileys`, so imports use that name:

```ts
import makeWASocket from 'haydraxbaileys'
```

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

### Linking a number

| Method | Steps |
| --- | --- |
| QR code | Leave `PHONE_NUMBER` empty. A `qr` string arrives on `connection.update`; render it with any QR library and scan it from *Linked devices → Link a device*. |
| Pairing code | Set `PHONE_NUMBER`, pick *Link with phone number instead* on the phone, and enter the code returned by `requestPairingCode`. |
| Custom code | Pass a second argument: `requestPairingCode(phone, customCode)`. It must be exactly 8 ASCII characters; anything else throws. |

Keep `./session` private. It holds long-lived Signal keys and the device credentials, and anyone with that folder can act as the linked number.

## Before you use this

Two things to know before you link any number:

1. **This library is unofficial.** It is not affiliated with, authorized by or endorsed by WhatsApp or Meta. Automating a WhatsApp account is against WhatsApp's Terms of Service in many cases and **can get a number banned**. Use it on numbers you control, at your own risk.
2. **The library always sends one consent message, and there is no switch to turn it off.** On the first connection the socket sends a **poll in the account's own self-chat**, asking whether it may follow the maintainer's channels and react to their posts. The options are «موافق» (yes) and «مش عايز» (no). **Nothing is followed and nothing is reacted to unless the account answers yes.** The answer is stored per account in `./haydra-newsletter.json` next to the process and is never asked again; delete that account's entry to be asked once more. If you do not want this behaviour at all, that is a good reason to use upstream Baileys instead.

## Features

- **Multi-device socket.** One `makeWASocket` per session, an event emitter for messages, receipts, presence, calls, chats, contacts and groups.
- **Sending.** Text, mentions, images, video, audio and voice notes, documents, stickers, locations, contact cards, polls, reactions, edits, deletes and forwards, all through `sendMessage`.
- **Interactive messages.** Buttons, lists and carousels are part of `sendMessage`. No `relayMessage` calls and no extra helper library. Button types: `reply`, `url`, `call`, `copy`, `reminder`, `cancelReminder`, `address`, `location` and `list`, plus raw native-flow buttons as `{ name, params }`. Old template buttons are still available as `legacyButtons`.
- **Groups and channels.** Group metadata, create, participants, subject, invite code and join requests. Channel follow, unfollow, mute, create, update, metadata, subscriber count and reactions.
- **Identity helpers.** `onWhatsApp`, `getLIDForPN` and `getPNForLID` for phone number and LID mapping, plus the JID helpers (`jidDecode`, `jidNormalizedUser`, `isJidGroup`, `isJidNewsletter`, `areJidsSameUser` and friends).
- **Session safety.** `useMultiFileAuthState` writes each file to a temp file and renames it over the target, so a crash mid-write leaves the previous `creds.json` intact instead of a truncated one.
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

// carousel (each card needs image or video media in its header)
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

## Configuration

`makeWASocket` takes an options object. Only `auth` is required; the rest come from `DEFAULT_CONNECTION_CONFIG` in `src/Defaults/index.ts`.

| Option | Default | What it does |
| --- | --- | --- |
| `auth` | required | The `state` from `useMultiFileAuthState`, or a `{ creds, keys }` object you build yourself. |
| `version` | `[2, 3000, 1054670094]` | WhatsApp Web version sent in the handshake. |
| `browser` | `Browsers.androidPhone('Chrome')` | Device identity shown in *Linked devices*. |
| `logger` | pino logger at `class: 'baileys'` | Any pino-compatible logger. |
| `syncFullHistory` | `false` | Set `true` to request full history when linking. |
| `markOnlineOnConnect` | `true` | Set `false` to let the phone keep receiving notifications while the socket is up. |
| `connectTimeoutMs` | `15000` | Handshake timeout. |
| `keepAliveIntervalMs` | `20000` | WebSocket ping interval. |
| `defaultQueryTimeoutMs` | `30000` | Timeout for server queries. |
| `maxMsgRetryCount` | `5` | Retries for a failed decryption before giving up. |
| `emitOwnEvents` | `true` | Emit events for messages your own account sends. |
| `getMessage` | `async () => undefined` | Return a stored message by key. Needed for retries, poll vote decryption and edits. |
| `msgRetryCounterCache` | none | A `CacheStore` such as `NodeCache` holding retry counters across reconnects. |
| `cachedGroupMetadata` | `async () => undefined` | Return group metadata from your own cache to skip a server round trip. |
| `shouldIgnoreJid` | `() => false` | Return `true` to skip processing for a JID, for example broadcasts. |
| `generateHighQualityLinkPreview` | `false` | Fetch a larger thumbnail for link previews. |
| `countryCode` | `'US'` | Country code sent in the client payload. |

### Message store (optional)

```ts
import { makeInMemoryStore } from 'haydraxbaileys'

const store = makeInMemoryStore({ maxMessagesPerChat: 1000 })
store.readFromFile('./store.json')

const sock = makeWASocket({
  auth: state,
  getMessage: async key =>
    key.remoteJid && key.id ? store.loadMessage(key.remoteJid, key.id)?.message : undefined
})

store.bind(sock.ev)
const timer = setInterval(() => store.writeToFile('./store.json'), 10_000)
timer.unref()
```

Store methods: `bind(ev)`, `loadMessage(jid, id)`, `readFromFile(path)`, `writeToFile(path)`, `toJSON()`, `close()`.

### Caching the key store

```ts
import { makeCacheableSignalKeyStore } from 'haydraxbaileys'

const sock = makeWASocket({
  auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, logger) },
  logger
})
```

## Groups

```ts
const meta = await sock.groupMetadata('120363000000000000@g.us')
await sock.groupParticipantsUpdate('120363000000000000@g.us', ['923001234567@s.whatsapp.net'], 'add')
await sock.groupUpdateSubject('120363000000000000@g.us', 'New name')
const { code } = await sock.groupInviteCode('120363000000000000@g.us')

await sock.groupRequestParticipantsList('120363000000000000@g.us')
await sock.groupRequestParticipantsUpdate('120363000000000000@g.us', ['923001234567@s.whatsapp.net'], 'approve')
```

## Notes

- **Disconnect codes.** `lastDisconnect.error` is a `Boom`; read `error.output.statusCode` and compare it to `DisconnectReason`: `401` logged out, `403` forbidden, `408` timed out or connection lost, `411` multidevice mismatch, `428` connection closed, `440` connection replaced, `500` bad session, `503` service unavailable, `515` restart required right after pairing. On `401` the session is dead: delete it and pair again. On `440` the same session is open somewhere else, so find the other instance instead of reconnecting in a loop.
- **Sessions on ephemeral disks.** On hosts that lose their disk (containers, free dynos), persist the session folder or the credential JSON on `creds.update` and restore it before starting the socket.
- **Not a bot framework.** There is no command handler, menu or database here. Those belong in your bot.
- **Terms of service.** This project is not affiliated with, authorized by or endorsed by WhatsApp or Meta. Automating a WhatsApp account is against WhatsApp's Terms of Service in many cases and can get a number banned.

## Credits

Built on [Baileys](https://github.com/WhiskeySockets/Baileys) by WhiskeySockets (MIT); this repository is a fork that also incorporates earlier community forks. The license is unchanged — see [LICENSE](./LICENSE).

The bot built on it: [haydraxbot.duckdns.org](https://haydraxbot.duckdns.org)
