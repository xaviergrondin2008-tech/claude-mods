import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { ChatLine, Room, Seen } from '../types'

const seenA = atom({ plugin: 'salon', key: 'seen' } as const, null as Seen | null)
const roomA = atom({ plugin: 'shared-session', key: 'room' } as const, null as Room | null)
const chatA = atom({ plugin: 'shared-session', key: 'chat' } as const, [] as ChatLine[])
const namesA = atom({ plugin: 'surnom', key: 'names' } as const, {} as Record<string, string>)

const MAX = 2000
// Au plus autant d'anciens messages d'un coup, en rejoignant un salon.
const CATCH_UP = 10
// Les lignes que d'autres modules posent dans le chat ne sont pas des messages.
const SIGNAL = /^(?:\u{1F3A4} Vocal \d|\u{1F3A8} Fond : )/u
const tidy = (text: string) => text.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim()

// L'un après l'autre, pour que deux arrivées proches ne s'affichent pas deux fois.
let showing: Promise<void> = Promise.resolve()
function show($: EngineInterface) {
  showing = showing
    .then(async () => {
      const room = await read($, roomA)
      const chat = await read($, chatA)
      const last = chat.at(-1)
      if (!room || !last) return
      const seen = await read($, seenA)
      const from = seen?.room === room.id ? seen.ts : 0
      const fresh = chat.filter(line => line.ts > from)
      if (!fresh.length) return
      await update($, seenA, () => ({ room: room.id, ts: Math.max(...fresh.map(line => line.ts)) }), { lasts: 'transcript' })
      const names = await read($, namesA)
      for (const line of fresh.filter(l => l.seat !== room.seat && !SIGNAL.test(l.text)).slice(-CATCH_UP)) {
        const who = Object.hasOwn(names, line.who) ? names[line.who] : line.who
        const text = tidy(line.text)
        if (text) await $.session.append({ message: { type: 'system', content: [{ type: 'text', text: `\u{1F4AC} ${tidy(who ?? '').slice(0, 40)} : ${text}` }] } })
      }
    })
    .catch(error => $.ui.log(`salon: ${String((error as Error)?.message ?? error)}`, { to: 'debug' }))
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    await $.command.register({ name: 'dm', description: 'Écrire aux autres dans la conversation, sans faire répondre Claude', argumentHint: '<message>', immediate: true })
    $.clock.after(0, () => show($))
    return started
  })

  on('state.set', { plugin: 'shared-session', key: 'chat' }, async ($, e, next) => {
    const set = await next(e)
    $.clock.after(0, () => show($))
    return set
  })

  on('command.run', { command: 'dm' }, async ($, e) => {
    const text = tidy(e.args)
    if (!text) return { text: 'Écris ton message après la commande. Exemple : /dm t’es là ?', isTextDisplayOnly: true }
    if (text.length > MAX) return { text: `Message trop long : ${text.length} caractères, ${MAX} au maximum. Rien n’est parti.`, isTextDisplayOnly: true }
    const room = await read($, roomA)
    if (!room || !/^https:\/\//.test(room.server)) return { text: 'Cette session n’est pas partagée : ton message n’est pas parti.', isTextDisplayOnly: true }
    try {
      const res = await $.http.fetch(`${room.server}/api/rooms/${room.id}/events`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${room.token}` },
        body: JSON.stringify({ events: [{ type: 'chat', body: { text } }] }),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      return { text: `\u{1F4AC} Toi : ${text}`, isTextDisplayOnly: true }
    } catch {
      return { text: 'Ton message n’est pas parti. Réessaie.', isTextDisplayOnly: true }
    }
  })
}
