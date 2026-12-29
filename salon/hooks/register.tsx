import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { ChatLine, Person, Photos, Room, Seen } from '../types'

const seenA = atom({ plugin: 'salon', key: 'seen' } as const, null as Seen | null)
const photosA = atom({ plugin: 'salon', key: 'photos' } as const, {} as Photos)
const toldA = atom({ plugin: 'salon', key: 'told' } as const, '')
const roomA = atom({ plugin: 'shared-session', key: 'room' } as const, null as Room | null)
const chatA = atom({ plugin: 'shared-session', key: 'chat' } as const, [] as ChatLine[])
const peopleA = atom({ plugin: 'shared-session', key: 'people' } as const, [] as Person[])
const namesA = atom({ plugin: 'surnom', key: 'names' } as const, {} as Record<string, string>)

const MAX = 2000
// Au plus autant d'anciens messages d'un coup, en rejoignant un salon.
const CATCH_UP = 10
// Les lignes que d'autres modules posent dans le chat ne sont pas des messages.
const SIGNAL = /^(?:\u{1F3A4} Vocal \d|\u{1F3A8} Fond : |\u{1F5BC}\u{FE0F} Photo de profil · )/u
const PHOTO = /^\u{1F5BC}\u{FE0F} Photo de profil · (?:photo:([0-9a-f]{64})|aucune)$/u
const PHOTO_MAX = 60_000
const PS = ['powershell.exe', '-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-File']
const tidy = (text: string) => text.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim()

const PERSON = new Set(['composer', 'sdk', 'bridge', 'unclassified'])
const EVERYONE = ['tous', 'all']
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

// « @nom message » : à qui, et le message. Rien si le nom n'est pas dans le salon (un fichier, par exemple).
function addressed(text: string, names: string[]): { to: string; said: string } | null {
  if (!text.startsWith('@')) return null
  for (const name of [...names].sort((a, b) => b.length - a.length)) {
    const rest = text.slice(1 + name.length)
    if (name && plain(text.slice(1, 1 + name.length)) === plain(name) && /^(?:[\s:,]|$)/.test(rest)) return { to: name, said: rest.replace(/^[\s:,]+/, '') }
  }
  return null
}

// Envoie au salon ; dit pourquoi quand rien n'est parti.
async function post($: EngineInterface, text: string): Promise<string | null> {
  if (text.length > MAX) return `Message trop long : ${text.length} caractères, ${MAX} au maximum. Rien n’est parti.`
  const room = await read($, roomA)
  if (!room || !/^https:\/\//.test(room.server)) return 'Cette session n’est pas partagée : ton message n’est pas parti.'
  try {
    const res = await $.http.fetch(`${room.server}/api/rooms/${room.id}/events`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${room.token}` },
      body: JSON.stringify({ events: [{ type: 'chat', body: { text } }] }),
    })
    if (res.ok) return null
  } catch {}
  return 'Ton message n’est pas parti. Réessaie.'
}

async function notice($: EngineInterface, text: string) {
  await $.session.append({ message: { type: 'system', content: [{ type: 'text', text: `\u{1F4AC} ${text}` }] } })
}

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
        if (text) await notice($, `${tidy(who ?? '').slice(0, 40)} : ${text}`)
      }
    })
    .catch(error => $.ui.log(`salon: ${String((error as Error)?.message ?? error)}`, { to: 'debug' }))
}

const quoted = (value: string) => `"${value.replace(/[\r\n]/g, ' ').replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
const folder = async ($: EngineInterface) => ((await $.process.hookEnv()).CLAUDE_PLUGIN_DATA ?? '').replace(/\\/g, '/')
const mineAt = async ($: EngineInterface) => `${await folder($)}/moi.jpg`

// Les fichiers du salon. Le jeton passe par l'entrée standard, jamais par les arguments.
async function files($: EngineInterface, room: Room, path: string, lines: string[]) {
  if (!/^https:\/\//.test(room.server)) throw new Error('serveur de partage non sécurisé')
  const config = [`url = ${quoted(`${room.server}/api/rooms/${room.id}/${path}`)}`, `header = ${quoted(`Authorization: Bearer ${room.token}`)}`, 'silent', 'fail', 'globoff', 'max-time = 30', ...lines]
  const ran = await $.process.run(['curl', '-K', '-'], { stdin: `${config.join('\n')}\n`, timeoutMs: 40_000 })
  if (ran.exitCode !== 0) throw new Error(`échange avec le serveur impossible (curl ${ran.exitCode})`)
  return ran.stdout
}

// Une image JPEG de petite taille, rien d'autre.
async function jpegOf($: EngineInterface, path: string): Promise<string> {
  const { base64 } = await $.fs.read(path, { as: 'bytes' })
  // « /9j/ » : les trois premiers octets d’un JPEG.
  if (base64.length > (PHOTO_MAX * 4) / 3 || !/^\/9j\/[A-Za-z0-9+/]+=*$/.test(base64)) throw new Error('photo illisible')
  return base64
}

// Envoie ma photo au salon, puis l'annonce dans le chat.
async function tellPhoto($: EngineInterface, room: Room) {
  const answer = await files($, room, 'files', ['request = "POST"', `header = ${quoted('x-file-name: profil.jpg')}`, `header = ${quoted('content-type: image/jpeg')}`, `data-binary = ${quoted(`@${await mineAt($)}`)}`])
  const id = String((JSON.parse(answer) as { id?: unknown }).id ?? '')
  if (!/^[0-9a-f]{64}$/.test(id)) throw new Error('réponse inattendue du serveur')
  const failed = await post($, `\u{1F5BC}\u{FE0F} Photo de profil · photo:${id}`)
  if (failed) throw new Error(failed)
}

// Les photos annoncées dans le salon, la dernière de chacun ; la mienne, dite une fois par salon.
let syncing: Promise<void> = Promise.resolve()
function sync($: EngineInterface) {
  syncing = syncing
    .then(async () => {
      const room = await read($, roomA)
      if (!room) return
      const chat = await read($, chatA)
      const last = new Map<string, string>()
      for (const line of chat) {
        const found = PHOTO.exec(line.text)
        if (found) last.set(line.who, found[1] ?? '')
      }
      for (const [who, id] of last) {
        const had = (await read($, photosA))[who]
        if ((had?.id ?? '') === id) continue
        let jpeg = ''
        if (id) {
          const file = `${await folder($)}/photo-${id.slice(0, 16)}.jpg`
          await files($, room, `files/${id}`, [`output = ${quoted(file)}`, `max-filesize = ${PHOTO_MAX}`])
          jpeg = await jpegOf($, file)
        }
        await update($, photosA, all => {
          const { [who]: _old, ...rest } = all
          return id ? { ...rest, [who]: { id, jpeg } } : rest
        })
      }
      if ((await read($, toldA)) === room.id) return
      await update($, toldA, () => room.id)
      const said = chat.some(line => line.seat === room.seat && PHOTO.test(line.text))
      if (!said && (await $.store.get('photo')) === true) await tellPhoto($, room)
    })
    .catch(error => $.ui.log(`salon, photos : ${String((error as Error)?.message ?? error)}`, { to: 'debug' }))
}

async function choose($: EngineInterface, from: string) {
  try {
    let out = ''
    let err = ''
    const argv = [...PS, `${$.plugin.root}/scripts/photo.ps1`, '-Out', await mineAt($), ...(from ? ['-In', from] : [])]
    for await (const { stream, text } of $.process.spawn({ argv })) {
      if (stream === 'stderr') err += text
      else out += text
    }
    if (/^CANCEL/m.test(out)) return
    if (!/^OK/m.test(out)) throw new Error(err.trim() ? 'cette image ne s’ouvre pas' : 'aucune image choisie')
    await jpegOf($, await mineAt($))
    await $.store.set('photo', true)
    const room = await read($, roomA)
    if (!room) return $.ui.toast('Photo gardée : elle sera envoyée au prochain partage.')
    await update($, toldA, () => room.id)
    await tellPhoto($, room)
    $.ui.toast('Photo de profil changée')
  } catch (error) {
    $.ui.toast(`Photo non changée : ${String((error as Error)?.message ?? error)}`)
  }
}

const round = (jpeg: string, size: number) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 96 96"><defs><clipPath id="c"><circle cx="48" cy="48" r="47"/></clipPath></defs><image href="data:image/jpeg;base64,${jpeg}" width="96" height="96" clip-path="url(#c)"/></svg>`

// Le même dessin, la photo à la place du rond de couleur de chacun.
function faces(node: any, photos: Photos): any {
  if (Array.isArray(node)) {
    const next = node.map(child => faces(child, photos))
    return next.some((child, i) => child !== node[i]) ? next : node
  }
  if (!node || typeof node !== 'object') return node
  if (node.type === 'Svg') {
    const { alt, width, height } = node.props ?? {}
    if (typeof alt !== 'string' || width !== height || !Object.hasOwn(photos, alt)) return node
    const size = Math.max(Number(width) || 0, 28)
    return { ...node, props: { ...node.props, source: round(photos[alt]!.jpeg, size), width: size, height: size } }
  }
  if (node.type !== 'Box' || node.children === undefined) return node
  const children = faces(node.children, photos)
  return children === node.children ? node : { ...node, children }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    await $.command.register({ name: 'dm', description: 'Écrire aux autres dans la conversation, sans faire répondre Claude', argumentHint: '<message>', immediate: true })
    await $.command.register({ name: 'photo', description: 'Choisir ta photo de profil dans la session partagée', argumentHint: '[chemin de l’image | off]', immediate: true })
    $.clock.after(0, () => (show($), sync($)))
    return started
  })

  on('state.set', { plugin: 'shared-session', key: 'chat' }, async ($, e, next) => {
    const set = await next(e)
    $.clock.after(0, () => (show($), sync($)))
    return set
  })

  on('command.run', { command: 'photo' }, async ($, e) => {
    const asked = e.args.trim().replace(/^["']|["']$/g, '')
    if (asked.toLowerCase() === 'off') {
      await $.store.set('photo', false)
      const failed = (await read($, roomA)) ? await post($, '\u{1F5BC}\u{FE0F} Photo de profil · aucune') : null
      return { text: failed ? 'Photo oubliée ici, mais les autres ne le savent pas : réessaie.' : 'Photo de profil retirée.', isTextDisplayOnly: true }
    }
    if ((await $.session.info()).platform !== 'windows') return { text: 'Choisir une photo marche seulement sur Windows pour l’instant.', isTextDisplayOnly: true }
    $.clock.after(0, () => void choose($, asked))
    return { text: asked ? 'Je prépare ta photo…' : 'Choisis ta photo dans la fenêtre qui s’ouvre.', isTextDisplayOnly: true }
  })

  on('ui.render', { component: ['UserMessage', 'CommandOutput'] }, async ($, e, next) => faces(await next(e), await read($, photosA)))
  on('ui.render', { component: 'Pane', requestId: 'shared-room' }, async ($, e, next) => faces(await next(e), await read($, photosA)))

  on('command.run', { command: 'dm' }, async ($, e) => {
    const text = tidy(e.args)
    if (!text) return { text: 'Écris ton message après la commande. Exemple : /dm t’es là ?', isTextDisplayOnly: true }
    return { text: (await post($, text)) ?? `\u{1F4AC} Toi : ${text}`, isTextDisplayOnly: true }
  })

  // « @nom … » va à la personne et n'entre pas dans la conversation avec Claude.
  on('prompt.submit', async ($, e, next) => {
    const text = tidy(e.text)
    if (!text.startsWith('@') || e.isMeta || !PERSON.has(e.origin.kind)) return next(e)
    const room = await read($, roomA)
    if (!room) return next(e)
    const nicks = await read($, namesA)
    const others = (await read($, peopleA)).filter(p => p.id !== room.seat && !p.seats?.includes(room.seat)).map(p => p.name)
    const known = others.flatMap(name => (Object.hasOwn(nicks, name) ? [name, nicks[name] ?? ''] : [name]))
    const found = addressed(text, [...known, ...EVERYONE])
    if (!found) return next(e)
    if (!found.said) return { drop: `Écris ton message après @${found.to}.` }
    if (e.attachments?.length) return { drop: `Les fichiers ne partent pas avec un @. Rien n’est parti : ${text}` }
    const failed = await post($, text)
    if (failed) return { drop: `${failed} (${text})` }
    await notice($, `Toi : ${text}`)
    return { drop: `Envoyé à ${found.to}, sans passer par Claude.` }
  })
}
