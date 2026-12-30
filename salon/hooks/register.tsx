import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import { CROSS, discussion, GAME_H, gameButton, gameCard, isEmoji, large, linkCard, MEMBER_H, MEMBER_W, memberCard, shot, signCard, SMILE, voiceCard } from './discussion'
import type { Past as PastView, PastLine, ChatLine, Mic, Person, Photos, Private, PrivatePhoto, PrivateVoice, Project, Room, Seen, View } from '../types'

const seenA = atom({ plugin: 'salon', key: 'seen' } as const, null as Seen | null)
const photosA = atom({ plugin: 'salon', key: 'photos' } as const, {} as Photos)
const toldA = atom({ plugin: 'salon', key: 'told' } as const, '')
const biosA = atom({ plugin: 'salon', key: 'bios' } as const, {} as Record<string, string>)
// Le nom de la personne dont le profil est ouvert.
const profileA = atom({ plugin: 'salon', key: 'profile' } as const, '')
// Place au salon → clé publique ; nom → discussion privée ; combien de messages récents sont passés en remontant.
const keysA = atom({ plugin: 'salon', key: 'keys' } as const, {} as Record<string, string>)
const threadsA = atom({ plugin: 'salon', key: 'threads' } as const, {} as Record<string, Private[]>)
const backA = atom({ plugin: 'salon', key: 'back' } as const, 0)
// Fichier de la miniature au salon → l'image, déchiffrée (JPEG, base64).
const minisA = atom({ plugin: 'salon', key: 'minis' } as const, {} as Record<string, string>)
// Le micro, le vocal en écoute, et la rangée d'emojis.
const micA = atom({ plugin: 'salon', key: 'mic' } as const, null as Mic | null)
const hearingA = atom({ plugin: 'salon', key: 'hearing' } as const, null as { id: string; on: boolean } | null)
// Le message à qui on choisit une réaction.
const pickA = atom({ plugin: 'salon', key: 'picking' } as const, '')
const emojiA = atom({ plugin: 'salon', key: 'emoji' } as const, false)
const EMOJIS = [['😂', '❤️', '🔥', '👍', '😭', '😍', '💀', '🥶'], ['😎', '😡', '🙏', '👀', '🎉', '💯', '👋', '🤝']]
// Le mode « supprimer », et la photo ouverte en grand.
const eraseA = atom({ plugin: 'salon', key: 'erase' } as const, false)
const viewA = atom({ plugin: 'salon', key: 'view' } as const, null as View | null)
// La discussion en texte simple, pour copier un message ou un lien.
const asTextA = atom({ plugin: 'salon', key: 'asText' } as const, false)
const workingA = atom({ plugin: 'shared-session', key: 'working' } as const, null as { by: string } | null)
const policyA = atom({ plugin: 'shared-session', key: 'policy' } as const, { approvals: 'edits' })
const trustedA = atom({ plugin: 'shared-session', key: 'trusted' } as const, [] as { seat: string }[])
const roomA = atom({ plugin: 'shared-session', key: 'room' } as const, null as Room | null)
const chatA = atom({ plugin: 'shared-session', key: 'chat' } as const, [] as ChatLine[])
const peopleA = atom({ plugin: 'shared-session', key: 'people' } as const, [] as Person[])
const namesA = atom({ plugin: 'surnom', key: 'names' } as const, {} as Record<string, string>)

const MAX = 2000
// Au plus autant d'anciens messages d'un coup, en rejoignant un salon.
const CATCH_UP = 10
// Les lignes que d'autres modules posent dans le chat ne sont pas des messages.
const SIGNAL = /^(?:\u{1F3A4} Vocal \d|\u{1F3A8} Fond : |\u{1F5BC}\u{FE0F} (?:Photo de profil|Image) · |\u{1FAAA} Bio · |\u{1F511} Clé · |\u{1F512} Privé · )/u
const KEY = /^\u{1F511} Clé · ([A-Za-z0-9+/]{96})$/u
const PRIVATE = /^\u{1F512} Privé · (\S{1,80}) · ([A-Za-z0-9+/=]{80,1900})$/u
const PRIVATE_MAX = 1200
const THREAD_MAX = 300
const BIO = /^\u{1FAAA} Bio · ([\s\S]*)$/u
const BIO_MAX = 160
const PROFILE = 'salon-profil'
const MEMBERS = 'salon-membres'
// Les adresses du projet se lisent en ligne : elles changent sans mise à jour du module.
const PROJECT_AT = 'https://raw.githubusercontent.com/xaviergrondin2008-tech/claude-mods/main/salon/projet.json'
const NO_PROJECT: Project = { play: '', zip: '', version: '' }
const projectA = atom({ plugin: 'salon', key: 'project' } as const, NO_PROJECT)
const WEB = /^https:\/\/[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+(?:[/?#][\w\-.~:/?#@!$&'()*+,;=%]*)?$/
const webOnly = (value: unknown) => (typeof value === 'string' && value.length <= 500 && WEB.test(value) ? value : '')

async function loadProject($: EngineInterface) {
  try {
    const res = await $.http.fetch(PROJECT_AT)
    if (!res.ok) return
    const got = JSON.parse(res.text) as Record<string, unknown>
    const next = { play: webOnly(got.jouer), zip: webOnly(got.zip), version: typeof got.version === 'string' ? got.version.slice(0, 40) : '' }
    if (JSON.stringify(next) !== JSON.stringify(await read($, projectA))) await update($, projectA, () => next)
  } catch (error) {
    $.ui.log(`salon, projet : ${String((error as Error)?.message ?? error)}`, { to: 'debug' })
  }
}

// Ouvre une page dans le navigateur de la personne, sur son clic.
async function browse($: EngineInterface, url: string) {
  const ran = webOnly(url) ? await $.process.run(['rundll32.exe', 'url.dll,FileProtocolHandler', url], { timeoutMs: 15_000 }).catch(() => null) : null
  if (ran?.exitCode !== 0) $.ui.toast('La page ne s’ouvre pas. Réessaie.')
}

// La conversation, relue au salon : elle est entière même quand celle affichée ici ne s'est pas remise à jour.
const PAST_PANE = 'salon-historique'
const pastA = atom({ plugin: 'salon', key: 'past' } as const, null as PastView | null)
const PAST_LINES = 40
const PAST_CHARS = 80_000
const PAST_STEP = 3000
type PastPage = { seq: number; more?: boolean; events: { seq: number; type: string; ts: number; body?: { kind?: unknown; text?: unknown; who?: unknown } }[] }

async function eventsOf($: EngineInterface, room: Room, after: number): Promise<PastPage> {
  if (!/^https:\/\//.test(room.server)) throw new Error('serveur de partage non sécurisé')
  const res = await $.http.fetch(`${room.server}/api/rooms/${room.id}/events?after=${after}&wait=0&max=3000000`, { headers: { authorization: `Bearer ${room.token}` } })
  if (!res.ok) throw new Error(`le serveur a répondu ${res.status}`)
  const page = JSON.parse(res.text) as PastPage
  if (!Array.isArray(page.events) || !Number.isInteger(page.seq)) throw new Error('réponse inattendue du serveur')
  return page
}

// Une page : les derniers messages, ou ceux d'avant `before`.
async function readPast($: EngineInterface, before?: number): Promise<PastView> {
  const room = await read($, roomA)
  if (!room) throw new Error('la conversation n’est plus partagée')
  const host = (await read($, peopleA)).find(p => p.role === 'host')?.name ?? 'Hôte'
  const found = new Map<number, PastLine>()
  const take = (page: PastPage, until: number) => {
    for (const { seq, type, ts, body } of page.events) {
      if (type !== 'row' || seq > until || (body?.kind !== 'user' && body?.kind !== 'assistant') || typeof body.text !== 'string') continue
      const text = body.text.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, 12_000)
      if (text) found.set(seq, { seq, ts, who: body.kind === 'assistant' ? '' : typeof body.who === 'string' && body.who ? body.who : host, text })
    }
  }
  // Lit de `after` à `until`, et rend où la lecture s'arrête.
  const span = async (after: number, until: number) => {
    let at = after
    for (let i = 0; i < 20 && at < until; i++) {
      const page = await eventsOf($, room, at)
      take(page, until)
      if (!page.more || page.seq <= at) return Math.max(at, page.seq)
      at = page.seq
    }
    return at
  }
  let from = before ?? room.seq ?? 0
  // Ce que cette session n'a pas encore reçu.
  if (before === undefined) await span(from, Number.MAX_SAFE_INTEGER)
  for (let i = 0; i < 12 && from > 0 && found.size < PAST_LINES; i++) {
    const start = Math.max(0, from - PAST_STEP)
    await span(start, from)
    from = start
  }
  const lines: PastLine[] = []
  let chars = 0
  for (const line of [...found.values()].sort((a, b) => b.seq - a.seq)) {
    chars += line.text.length
    if (lines.length && (lines.length >= PAST_LINES || chars > PAST_CHARS)) {
      from = lines[0]!.seq - 1
      break
    }
    lines.unshift(line)
  }
  return { phase: 'ready', lines, from, latest: before === undefined }
}

async function showPast($: EngineInterface, before?: number) {
  await update($, pastA, was => ({ phase: 'loading' as const, lines: was?.lines ?? [], from: was?.from ?? 0, latest: was?.latest ?? true }))
  try {
    const past = await readPast($, before)
    await update($, pastA, () => past)
    for (const wait of [150, 600]) $.clock.after(wait, () => void $.ui.scroll({ in: PAST_PANE, to: 'end' }).catch(error => $.ui.log(`salon, défilement : ${String((error as Error)?.message ?? error)}`, { to: 'debug' })))
  } catch (error) {
    $.ui.log(`salon, historique : ${String((error as Error)?.message ?? error)}`, { to: 'debug' })
    await update($, pastA, was => ({ phase: 'failed' as const, lines: was?.lines ?? [], from: was?.from ?? 0, latest: was?.latest ?? true }))
  }
}

function openPast($: EngineInterface) {
  $.clock.after(0, () => void showPast($))
  return $.ui.open({ id: PAST_PANE, title: 'Historique', closeOnEscape: true })
}

function openMembers($: EngineInterface) {
  $.clock.after(0, () => void loadProject($))
  return $.ui.open({ id: MEMBERS, title: 'Participants', closeOnEscape: true })
}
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
async function files($: EngineInterface, room: Room, path: string, lines: string[], seconds = 30) {
  if (!/^https:\/\//.test(room.server)) throw new Error('serveur de partage non sécurisé')
  const config = [`url = ${quoted(`${room.server}/api/rooms/${room.id}/${path}`)}`, `header = ${quoted(`Authorization: Bearer ${room.token}`)}`, 'silent', 'fail', 'globoff', `max-time = ${seconds}`, ...lines]
  const ran = await $.process.run(['curl', '-K', '-'], { stdin: `${config.join('\n')}\n`, timeoutMs: (seconds + 10) * 1000 })
  if (ran.exitCode !== 0) throw new Error(`échange avec le serveur impossible (curl ${ran.exitCode})`)
  return ran.stdout
}

// Une image JPEG de petite taille, rien d'autre.
async function jpegOf($: EngineInterface, path: string, max = PHOTO_MAX): Promise<string> {
  const { base64 } = await $.fs.read(path, { as: 'bytes' })
  // « /9j/ » : les trois premiers octets d’un JPEG.
  if (base64.length > (max * 4) / 3 + 4 || !/^\/9j\/[A-Za-z0-9+/]+=*$/.test(base64)) throw new Error('photo illisible')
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
      const bios = { ...(await read($, biosA)) }
      for (const line of chat) {
        const found = PHOTO.exec(line.text)
        if (found) last.set(line.who, found[1] ?? '')
        const bio = BIO.exec(line.text)
        if (bio) bios[line.who] = oneLine(bio[1] ?? '')
      }
      if (JSON.stringify(bios) !== JSON.stringify(await read($, biosA))) await update($, biosA, () => bios)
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
      const bio = await $.store.get('bio')
      if (typeof bio === 'string' && bio && !chat.some(line => line.seat === room.seat && BIO.test(line.text))) await post($, `\u{1FAAA} Bio · ${bio}`)
      const said = chat.some(line => line.seat === room.seat && PHOTO.test(line.text))
      if (!said && (await $.store.get('photo')) === true) await tellPhoto($, room)
    })
    .catch(error => $.ui.log(`salon, photos : ${String((error as Error)?.message ?? error)}`, { to: 'debug' }))
}

const oneLine = (text: string) => tidy(text.replace(/\s+/g, ' ')).slice(0, BIO_MAX)
const isMe = (p: Person, room: Room) => p.id === room.seat || Boolean(p.seats?.includes(room.seat))

// Garde ma bio et la dit au salon ; dit pourquoi quand elle n'est pas partie.
async function setBio($: EngineInterface, text: string): Promise<string | null> {
  const bio = oneLine(text)
  await $.store.set('bio', bio)
  return (await read($, roomA)) ? post($, `\u{1FAAA} Bio · ${bio}`) : null
}

// Le titre suit les vrais droits du partage : il n'en donne aucun.
async function titleOf($: EngineInterface, p: Person): Promise<string> {
  if (p.role === 'host') return 'Hôte'
  const free = (await read($, policyA)).approvals === 'none' || (await read($, trustedA)).some(t => t.seat && (t.seat === p.id || p.seats?.includes(t.seat)))
  return free ? 'Administrateur' : 'Invité'
}

// La discussion se montre par la fin, une fois redessinée : le dernier message et le champ.
function toBottom($: EngineInterface, ...waits: number[]) {
  for (const wait of waits) $.clock.after(wait, () => void $.ui.scroll({ in: PROFILE, to: 'end' }).catch(error => $.ui.log(`salon, défilement : ${String((error as Error)?.message ?? error)}`, { to: 'debug' })))
}

// Appelé par un clic : le panneau s'ouvre avant toute attente.
async function openProfile($: EngineInterface, name: string) {
  const before = await read($, profileA)
  const opened = $.ui.open({ id: PROFILE, title: 'Profil', closeOnEscape: true })
  await update($, profileA, () => name)
  await update($, eraseA, () => false)
  await update($, emojiA, () => false)
  await update($, backA, () => 0)
  await update($, pickA, () => '')
  if (before !== name) await stopMic($, false)
  await opened
  if ((await read($, threadsA))[name]?.length) toBottom($, 100, 500)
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

type Faces = { photos: Photos; names: Set<string>; Button: any; open: (name: string) => void; count: number }

// Ce qu'il faut pour redessiner les ronds : les photos, qui est au salon, et l'ouverture d'un profil.
async function facesFor($: EngineInterface, Button: any): Promise<Faces> {
  return { photos: await read($, photosA), names: new Set((await read($, peopleA)).map(p => p.name)), Button, open: name => void openProfile($, name).catch(() => {}), count: 0 }
}

// Le même dessin, la photo à la place du rond de couleur, et un clic dessus ouvre le profil.
function faces(node: any, f: Faces): any {
  if (Array.isArray(node)) {
    const next = node.map(child => faces(child, f))
    return next.some((child, i) => child !== node[i]) ? next : node
  }
  if (!node || typeof node !== 'object') return node
  if (node.type === 'Svg') {
    const { alt, width, height } = node.props ?? {}
    if (typeof alt !== 'string' || width !== height) return node
    const photo = Object.hasOwn(f.photos, alt) ? f.photos[alt] : undefined
    if (!photo && !f.names.has(alt)) return node
    const size = Math.max(Number(width) || 0, 28)
    const face = photo ? { ...node, props: { ...node.props, source: round(photo.jpeg, size), width: size, height: size } } : node
    const { Button } = f
    return (
      <Button key={`profil-${f.count++}`} label={`Profil de ${alt}`} plain onPress={() => f.open(alt)}>
        {face}
      </Button>
    )
  }
  if (node.type !== 'Box' || node.children === undefined) return node
  const children = faces(node.children, f)
  return children === node.children ? node : { ...node, children }
}

const listOf = (children: any): any[] => (Array.isArray(children) ? children : children === undefined ? [] : [children])
const isFace = (node: any, name: string) => node?.type === 'Svg' && node.props?.alt === name && node.props.width === node.props.height

// Mes propres messages : la bulle est à droite, donc ma photo se met juste à côté, à droite.
function beside(tree: any, name: string, f: Faces, el: any): any {
  const { Box } = el
  const [head, ...rest] = tree?.type === 'Box' ? listOf(tree.children) : []
  const drawn = head?.type === 'Box' && rest.length ? listOf(head.children).find(child => isFace(child, name)) : undefined
  const photo = Object.hasOwn(f.photos, name) ? f.photos[name] : undefined
  if (!photo && !drawn) return tree
  const face = faces(photo ? <el.Svg source="" alt={name} width={32} height={32} /> : drawn, f)
  const line = drawn ? { ...head, props: { ...head.props, justifyContent: 'flex-end' }, children: listOf(head.children).filter(child => child !== drawn) } : null
  return (
    <Box flexDirection="column">
      {line}
      <Box flexDirection="row" gap={1} alignItems="flex-start">
        <Box flexDirection="column" flexGrow={1} flexShrink={1}>
          {drawn ? rest : tree}
        </Box>
        <Box flexShrink={0}>{face}</Box>
      </Box>
    </Box>
  )
}

// Le chiffrement se fait dans un script de Windows ; la clé secrète ne quitte jamais ce PC.
type Sealed = { peer: string; sealed: string; mine: boolean }
const to64 = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text)))
// Par morceaux : l'historique est trop long pour un seul appel.
function big64(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let raw = ''
  for (let i = 0; i < bytes.length; i += 8192) raw += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(raw)
}
const from64 = (text: string) => new TextDecoder().decode(Uint8Array.from(atob(text), c => c.charCodeAt(0)))
async function secret($: EngineInterface, ask: { seal?: { peer: string; text: string }; open?: Sealed[]; sealFiles?: { peer: string; in: string; out: string }[]; openFile?: { peer: string; mine: boolean; in: string; out: string; keep?: boolean }; history?: { load?: true; save?: string } }) {
  const ran = await $.process.run([...PS, `${$.plugin.root}/scripts/prive.ps1`, '-Dir', await folder($)], { stdin: JSON.stringify(ask), timeoutMs: 30_000 })
  if (ran.exitCode !== 0) throw new Error('chiffrement impossible')
  return JSON.parse(ran.stdout) as { key: string; sealed?: string; opened?: string[]; history?: string }
}

const seatsOf = (p: Person) => [p.id, ...(p.seats ?? [])]
// La clé de quelqu'un, par ses places au salon : le nom seul ne prouve rien.
const keyOf = (p: Person, keys: Record<string, string>) => seatsOf(p).map(seat => keys[seat]).filter(Boolean).at(-1)

const PHOTO_VIEW = 'salon-photo'
const VIEW_MAX = 92_000
// Un message est désigné par le début de son texte chiffré : tiré au hasard, et le même sur les deux PC.
const ID = 22
const ERASED = /^\u{1F5D1}\u{FE0F} Supprimé · ([A-Za-z0-9+/]{22})$/u
const HIDDEN_MAX = 300
const REACTED = /^\u{1F49F} Réaction · ([A-Za-z0-9+/]{22}) · (\S{1,16})$/u
const PICTURE = /^\u{1F4F7} Photo · (\d{1,3})x(\d{1,3}) · mini:([0-9a-f]{64}) · photo:([0-9a-f]{64})$/u
const VOICE = /^\u{1F3A4} Vocal · (\d{1,3}) s · onde:(\d{28}) · voix:([0-9a-f]{64})$/u
const VOICE_SECONDS = 120
const VOICE_FILE_MAX = 5_000_000
const MINI_MAX = 16_000
const FULL_MAX = 4_000_000
const MINIS = 12
// Un message privé lu : du texte, ou une photo rangée au salon.
function readLine(text: string, peer: string): { text: string; photo?: PrivatePhoto; voice?: PrivateVoice } {
  const [, seconds, wave, file] = VOICE.exec(text) ?? []
  if (wave && file && Number(seconds)) return { text: `\u{1F3A4} Vocal de ${Number(seconds)} s`, voice: { peer, file, seconds: Number(seconds), wave } }
  const [, w, h, mini, full] = PICTURE.exec(text) ?? []
  if (!mini || !full || !Number(w) || !Number(h)) return { text }
  return { text: '\u{1F4F7} Photo', photo: { peer, mini, full, w: Number(w), h: Number(h) } }
}

const kept = (id: string) => `garde-${id.slice(0, 40)}.bin`
// Garde un fichier du salon sur ce PC, tel quel : chiffré. Il survit ainsi à la fin du partage.
async function keepFile($: EngineInterface, id: string, max: number) {
  const path = `${await folder($)}/${kept(id)}`
  if (await $.fs.exists(path)) return
  const room = await read($, roomA)
  if (!room) throw new Error('la conversation n’est plus partagée')
  await files($, room, `files/${id}`, [`output = ${quoted(`${path}.part`)}`, `max-filesize = ${max}`], 120)
  await $.fs.rename(`${path}.part`, path)
}

// Déchiffre un fichier gardé, le temps de s'en servir.
async function fetchPhoto($: EngineInterface, id: string, from: { peer: string }, mine: boolean, max: number, kind = 'jpg'): Promise<string> {
  await keepFile($, id, max)
  const name = `recu-${id.slice(0, 32)}`
  await secret($, { openFile: { peer: from.peer, mine, in: kept(id), out: `${name}.${kind}`, keep: true } })
  return `${name}.${kind}`
}

async function dropFiles($: EngineInterface, lines: Private[]) {
  for (const id of lines.flatMap(l => [l.photo?.mini, l.photo?.full, l.voice?.file])) if (id) await $.fs.remove(`${await folder($)}/${kept(id)}`).catch(() => {})
}

// Les miniatures des dernières photos ; une qui échoue est retentée deux fois, pas plus.
const tries = new Map<string, number>()
let loading: Promise<void> = Promise.resolve()
// À part de la lecture : une photo lente ne retarde pas les messages.
function showMinis($: EngineInterface) {
  loading = loading.then(() => loadMinis($)).then(() => keepAhead($)).catch(error => $.ui.log(`salon, miniatures : ${String((error as Error)?.message ?? error)}`, { to: 'debug' }))
}
async function loadMinis($: EngineInterface) {
  const photos = Object.values(await read($, threadsA)).flat().filter(line => line.photo).sort((a, b) => a.ts - b.ts).slice(-MINIS)
  for (const line of photos) {
    const photo = line.photo!
    const tried = tries.get(photo.mini) ?? 0
    if (tried > 2 || (await read($, minisA))[photo.mini]) continue
    tries.set(photo.mini, tried + 1)
    try {
      const jpeg = await jpegOf($, `${await folder($)}/${await fetchPhoto($, photo.mini, photo, line.mine, MINI_MAX)}`)
      const keep = new Set(photos.map(p => p.photo!.mini))
      await update($, minisA, all => ({ ...Object.fromEntries(Object.entries(all).filter(([id]) => keep.has(id))), [photo.mini]: jpeg }))
    } catch (error) {
      $.ui.log(`salon, miniature : ${String((error as Error)?.message ?? error)}`, { to: 'debug' })
    }
  }
}

// Les photos entières et les vocaux récents, gardés d'avance.
const KEEP_AHEAD = 40
async function keepAhead($: EngineInterface) {
  const lines = Object.values(await read($, threadsA)).flat().filter(l => l.photo || l.voice).sort((a, b) => a.ts - b.ts).slice(-KEEP_AHEAD)
  for (const line of lines) {
    const [id, max] = line.photo ? [line.photo.full, FULL_MAX] : [line.voice!.file, VOICE_FILE_MAX]
    const tried = tries.get(id) ?? 0
    if (tried > 2) continue
    tries.set(id, tried + 1)
    await keepFile($, id, max).then(() => tries.set(id, 9)).catch(() => {})
  }
}

// Les messages lus par une version d'avant n'ont pas d'identifiant : le chat le donne.
async function nameOld($: EngineInterface, chat: ChatLine[]) {
  if (!Object.values(await read($, threadsA)).flat().some(line => !line.id)) return
  const ids = new Map(chat.flatMap(line => { const sealed = PRIVATE.exec(line.text)?.[2]; return sealed ? [[line.ts, sealed.slice(0, ID)] as const] : [] }))
  await update($, threadsA, all => Object.fromEntries(Object.entries(all).map(([name, lines]) => [name, lines.map(line => (line.id || !ids.has(line.ts) ? line : { ...line, id: ids.get(line.ts)! }))])))
}

const hiddenHere = async ($: EngineInterface) => { const kept = await $.store.get('hidden'); return Array.isArray(kept) ? kept.filter((id): id is string => typeof id === 'string') : [] }

// Les miens s'effacent des deux côtés ; ceux de l'autre, seulement ici.
async function erase($: EngineInterface, name: string, line: Private) {
  try {
    if (!line.id) throw new Error('message trop ancien')
    const id = line.id
    if (line.mine) await deliver($, await recipient($, name), `\u{1F5D1}\u{FE0F} Supprimé · ${id}`)
    await $.store.set('hidden', [...(await hiddenHere($)).filter(old => old !== id), id].slice(-HIDDEN_MAX))
    await update($, threadsA, all => ({ ...all, [name]: (all[name] ?? []).filter(l => l.id !== id) }))
    await dropFiles($, [line])
    remember($)
    $.ui.toast(line.mine ? 'Message supprimé pour vous deux' : 'Message supprimé chez toi')
  } catch (error) {
    $.ui.toast(`Message non supprimé : ${String((error as Error)?.message ?? error)}`)
  }
}

// L'historique gardé sur ce PC, par clé de l'autre personne : elle ne change pas d'une session à l'autre.
type Past = Record<string, Private[]>
const HISTORY_CHARS = 500_000
const ASK_PAST = '\u{1F501} Historique ?'
const PAST = /^\u{1F501} Historique · fichier:([0-9a-f]{64})$/u
let past: Past | null = null
let myKey = ''
const done = new Set<string>()
const answered = new Set<string>()
const asked = new Set<string>()

const isText = (value: unknown, form: RegExp) => typeof value === 'string' && form.test(value)
const HEX = /^[0-9a-f]{64}$/
// Une ligne lue dans un fichier : seules les formes connues passent.
function asLine(value: any, peer: string): Private[] {
  if (!value || typeof value !== 'object' || typeof value.mine !== 'boolean' || typeof value.text !== 'string' || value.text.length > 4000 || !Number.isFinite(value.ts) || !isText(value.id, /^[A-Za-z0-9+/]{22}$/)) return []
  const { photo: p, voice: v } = value
  const photo = p && isText(p.mini, HEX) && isText(p.full, HEX) && Number.isInteger(p.w) && Number.isInteger(p.h) && p.w > 0 && p.h > 0 && p.w < 1000 && p.h < 1000 ? { peer, mini: p.mini, full: p.full, w: p.w, h: p.h } : undefined
  const voice = v && isText(v.file, HEX) && isText(v.wave, /^\d{28}$/) && Number.isInteger(v.seconds) && v.seconds > 0 && v.seconds < 1000 ? { peer, file: v.file, seconds: v.seconds, wave: v.wave } : undefined
  const signs = (['mine', 'theirs'] as const).flatMap(who => (typeof value.reactions?.[who] === 'string' && isEmoji(value.reactions[who]) ? [[who, value.reactions[who]] as const] : []))
  return [{ mine: value.mine, text: tidy(value.text), ts: value.ts, id: value.id, ...(signs.length ? { reactions: Object.fromEntries(signs) } : {}), ...(photo ? { photo } : {}), ...(voice ? { voice } : {}) }]
}
const linesOf = (value: unknown, peer: string) => (Array.isArray(value) ? value.slice(-THREAD_MAX).flatMap(line => asLine(line, peer)) : [])

function union(a: Private[], b: Private[], hidden: Set<string>): Private[] {
  const seen = new Set<string>()
  return [...a, ...b].filter(l => !l.id || (!hidden.has(l.id) && !seen.has(l.id) && seen.add(l.id))).sort((x, y) => x.ts - y.ts).slice(-THREAD_MAX)
}

async function loadPast($: EngineInterface): Promise<Past> {
  const got = await secret($, { history: { load: true } })
  myKey = got.key
  const raw = got.history ? (JSON.parse(from64(got.history)) as Record<string, unknown>) : {}
  return Object.fromEntries(Object.entries(raw).filter(([peer]) => /^[A-Za-z0-9+/]{96}$/.test(peer)).map(([peer, lines]) => [peer, linesOf(lines, peer)]))
}

const others = async ($: EngineInterface, room: Room) => {
  const keys = await read($, keysA)
  return (await read($, peopleA)).filter(p => !isMe(p, room)).flatMap(p => { const peer = keyOf(p, keys); return peer && peer !== myKey ? [{ name: p.name, peer }] : [] })
}

// Écrit l'historique, une écriture à la fois ; ce qu'une autre session d'ici a gardé reste.
let saving: Promise<void> = Promise.resolve()
let queued = false
function remember($: EngineInterface) {
  if (queued) return
  queued = true
  saving = saving
    .then(async () => {
      queued = false
      const room = await read($, roomA)
      if (!room || !past) return
      const hidden = new Set(await hiddenHere($))
      const next: Past = Object.fromEntries(Object.entries({ ...past, ...(await loadPast($)) }).map(([peer, lines]) => [peer, union(lines, [], hidden)]))
      const threads = await read($, threadsA)
      for (const { name, peer } of await others($, room)) if (threads[name]) next[peer] = union((threads[name] ?? []).filter(l => l.id), next[peer] ?? [], hidden)
      let text = JSON.stringify(next)
      while (text.length > HISTORY_CHARS) {
        const longest = Object.keys(next).sort((a, b) => next[b]!.length - next[a]!.length)[0]!
        next[longest] = next[longest]!.slice(Math.ceil(next[longest]!.length / 4))
        text = JSON.stringify(next)
      }
      past = next
      await secret($, { history: { save: big64(text) } })
    })
    .catch(error => $.ui.log(`salon, historique : ${String((error as Error)?.message ?? error)}`, { to: 'debug' }))
}

// Envoie à l'autre votre discussion à deux, chiffrée pour lui, quand son PC l'a perdue.
async function givePast($: EngineInterface, name: string) {
  const lines = ((await read($, threadsA))[name] ?? []).filter(l => l.id)
  const room = await read($, roomA)
  if (!lines.length || !room) return
  const to = await recipient($, name)
  await $.fs.write(`${await folder($)}/envoi-histo.txt`, JSON.stringify(lines))
  await secret($, { sealFiles: [{ peer: to.peer, in: 'envoi-histo.txt', out: 'envoi-histo.bin' }] })
  await deliver($, to, `\u{1F501} Historique · fichier:${await upload($, room, 'envoi-histo.bin')}`)
}

async function takePast($: EngineInterface, name: string, peer: string, id: string) {
  const path = `${await folder($)}/${await fetchPhoto($, id, { peer }, false, FULL_MAX, 'txt')}`
  try {
    // Ce qui est à moi pour l'autre est à lui pour moi.
    const lines = linesOf(JSON.parse(await $.fs.read(path)), peer).map(l => ({ ...l, mine: !l.mine, ...(l.reactions ? { reactions: { ...(l.reactions.theirs ? { mine: l.reactions.theirs } : {}), ...(l.reactions.mine ? { theirs: l.reactions.mine } : {}) } } : {}) }))
    const hidden = new Set(await hiddenHere($))
    await update($, threadsA, all => ({ ...all, [name]: union(all[name] ?? [], lines, hidden) }))
  } finally {
    await $.fs.remove(path).catch(() => {})
    await $.fs.remove(`${await folder($)}/${kept(id)}`).catch(() => {})
  }
}

// Une réaction par personne et par message : la nouvelle remplace l'ancienne, « aucune » la retire.
const withReaction = (line: Private, mine: boolean, sign: string): Private => {
  const { [mine ? 'mine' : 'theirs']: _old, ...rest } = line.reactions ?? {}
  const reactions = isEmoji(sign) ? { ...rest, [mine ? 'mine' : 'theirs']: sign } : rest
  const { reactions: _all, ...bare } = line
  return Object.keys(reactions).length ? { ...bare, reactions } : bare
}

async function react($: EngineInterface, name: string, line: Private, sign: string) {
  try {
    await update($, pickA, () => '')
    const next = isEmoji(sign) && sign !== line.reactions?.mine ? sign : 'aucune'
    await deliver($, await recipient($, name), `\u{1F49F} Réaction · ${line.id} · ${next}`)
    await update($, threadsA, all => ({ ...all, [name]: (all[name] ?? []).map(l => (l.id === line.id ? withReaction(l, true, next) : l)) }))
  } catch (error) {
    $.ui.toast(`Réaction non envoyée : ${String((error as Error)?.message ?? error)}`)
  }
}

let keyTold = { room: '', at: 0 }
let reading: Promise<void> = Promise.resolve()
function readPrivate($: EngineInterface) {
  reading = reading
    .then(async () => {
      const room = await read($, roomA)
      if (!room || (await $.session.info()).platform !== 'windows') return
      past ??= await loadPast($)
      const chat = await read($, chatA)
      await nameOld($, chat)
      const people = await read($, peopleA)
      const keys = { ...(await read($, keysA)) }
      for (const line of chat) {
        const key = KEY.exec(line.text)?.[1]
        if (key) keys[line.seat] = key
      }
      if (JSON.stringify(keys) !== JSON.stringify(await read($, keysA))) await update($, keysA, () => keys)
      // Ma clé est dite au salon, et redite quand elle est sortie de l'historique du chat.
      const now = await $.clock.now()
      if (!chat.some(line => line.seat === room.seat && KEY.test(line.text)) && (keyTold.room !== room.id || now - keyTold.at > 60_000)) {
        keyTold = { room: room.id, at: now }
        await post($, `\u{1F511} Clé · ${myKey}`)
      }
      const hidden = new Set(await hiddenHere($))
      const known = await others($, room)
      const nameOf = new Map(known.map(o => [o.peer, o.name]))
      // Ce que ce PC avait gardé revient dès que la personne est là.
      const had = await read($, threadsA)
      const before = JSON.stringify(had)
      await update($, threadsA, all => {
        const next = { ...all }
        for (const { name, peer } of known) if (past?.[peer]?.length) next[name] = union(next[name] ?? [], past[peer]!, hidden)
        return JSON.stringify(next) === before ? all : next
      })
      const here = new Set([...hidden, ...done, ...Object.values(await read($, threadsA)).flat().flatMap(l => l.id ?? [])])
      const me = people.find(p => isMe(p, room))
      // Une reconnexion donne une nouvelle place : les anciennes se reconnaissent à la clé.
      const my = new Set([room.seat, ...(me ? seatsOf(me) : []), ...Object.keys(keys).filter(seat => keys[seat] === myKey)])
      const found: { name: string; ts: number; id: string; ask: Sealed }[] = []
      for (const line of chat) {
        const parts = PRIVATE.exec(line.text)
        const id = parts?.[2]!.slice(0, ID)
        if (!parts || !id || here.has(id)) continue
        const mine = my.has(line.seat)
        if (!mine && !my.has(parts[1]!)) continue
        const seat = mine ? parts[1]! : line.seat
        const peer = keys[seat]
        // Clé ou personne pas encore connue : le message attend, il n'est pas perdu.
        const name = peer && (nameOf.get(peer) ?? (mine ? people.find(p => seatsOf(p).includes(seat))?.name : line.who))
        if (peer && name) found.push({ name, ts: line.ts, id, ask: { peer, sealed: parts[2]!, mine } })
      }
      const opened = found.length ? ((await secret($, { open: found.map(f => f.ask) })).opened ?? []) : []
      const read_ = found.flatMap((f, i) => (opened[i] ? [{ name: f.name, peer: f.ask.peer, line: { mine: f.ask.mine, ...readLine(tidy(from64(opened[i]!)), f.ask.peer), ts: f.ts, id: f.id } }] : []))
      for (const f of found) done.add(f.id)
      const erased: Private[] = []
      const reacted = new Map<string, string>()
      await update($, threadsA, all => {
        erased.length = 0
        reacted.clear()
        const next = { ...all }
        for (const { name, line } of read_) {
          const gone = ERASED.exec(line.text)?.[1]
          // Chacun n'efface que ses propres messages.
          if (gone) {
            erased.push(...(next[name] ?? []).filter(l => l.id === gone && l.mine === line.mine))
            next[name] = (next[name] ?? []).filter(l => l.id !== gone || l.mine !== line.mine)
            continue
          }
          const [, target, sign = ''] = REACTED.exec(line.text) ?? []
          if (target) {
            next[name] = (next[name] ?? []).map(l => {
              if (l.id !== target) return l
              const changed = withReaction(l, line.mine, sign)
              if (!line.mine && l.mine && changed.reactions?.theirs && changed.reactions.theirs !== l.reactions?.theirs) reacted.set(name, changed.reactions.theirs)
              return changed
            })
          } else if (line.text !== ASK_PAST && !PAST.test(line.text)) next[name] = union(next[name] ?? [], [line], hidden)
        }
        return read_.length ? next : all
      })
      if (erased.length) {
        await $.store.set('hidden', [...new Set([...hidden, ...erased.flatMap(l => l.id ?? [])])].slice(-HIDDEN_MAX))
        await dropFiles($, erased)
      }
      if (following && read_.some(m => m.line.mine)) {
        following = false
        toBottom($, 100)
      }
      const left = await read($, threadsA)
      const writers = new Set<string>()
      for (const { name, line } of read_) if (!line.mine && left[name]?.some(l => l.id === line.id)) writers.add(name)
      const open = await read($, viewA)
      if (open && !Object.values(left).flat().some(l => l.id === open.line.id)) await update($, viewA, () => null)
      const nicks = await read($, namesA)
      for (const name of writers) {
        const who = Object.hasOwn(nicks, name) ? nicks[name] : name
        await $.session.append({ message: { type: 'system', content: [{ type: 'text', text: `\u{1F512} ${who} t’a écrit en privé : clique sur sa photo pour lire et répondre.` }] } })
      }
      for (const [name, sign] of reacted) {
        const who = Object.hasOwn(nicks, name) ? nicks[name] : name
        await $.session.append({ message: { type: 'system', content: [{ type: 'text', text: `\u{1F512} ${who} a réagi ${sign} à ton message privé.` }] } })
      }
      // L'historique perdu d'un des deux PC revient de l'autre.
      for (const { name, peer, line } of read_) {
        if (line.mine) continue
        const file = PAST.exec(line.text)?.[1]
        const replied = read_.some(r => r.line.mine && r.name === name && PAST.test(r.line.text) && r.line.ts > line.ts)
        try {
          if (file && asked.has(peer)) await takePast($, name, peer, file)
          else if (line.text === ASK_PAST && !replied && !answered.has(line.id)) {
            answered.add(line.id)
            await givePast($, name)
          }
        } catch (error) {
          $.ui.log(`salon, historique : ${String((error as Error)?.message ?? error)}`, { to: 'debug' })
        }
      }
      for (const { name, peer } of known) {
        if (past?.[peer] || had[name]?.length || asked.has(peer)) continue
        asked.add(peer)
        await deliver($, await recipient($, name), ASK_PAST).catch(() => {})
      }
      if (read_.length || known.some(o => left[o.name]?.length && !past?.[o.peer])) remember($)
      showMinis($)
    })
    .catch(error => $.ui.log(`salon, privé : ${String((error as Error)?.message ?? error)}`, { to: 'debug' }))
}

// La place et la clé d'une personne, si on peut lui écrire en privé.
async function recipient($: EngineInterface, name: string) {
  const people = (await read($, peopleA)).filter(p => p.name === name)
  if (people.length !== 1) throw new Error(people.length ? 'deux personnes ont ce nom' : 'cette personne n’est plus là')
  const keys = await read($, keysA)
  const seat = seatsOf(people[0]!).filter(s => keys[s]).at(-1)
  if (!seat) throw new Error('cette personne n’a pas encore les messages privés')
  return { seat, peer: keys[seat]! }
}

// Un message que je viens d'envoyer : la discussion redescend dès qu'il s'affiche.
let following = false
async function deliver($: EngineInterface, to: { seat: string; peer: string }, text: string, show = false) {
  const { sealed } = await secret($, { seal: { peer: to.peer, text: to64(text) } })
  if (!sealed) throw new Error('chiffrement impossible')
  const failed = await post($, `\u{1F512} Privé · ${to.seat} · ${sealed}`)
  if (failed) throw new Error(failed)
  if (show) following = true
}

async function runImage($: EngineInterface, args: string[]): Promise<string> {
  let out = ''
  for await (const { stream, text } of $.process.spawn({ argv: [...PS, `${$.plugin.root}/scripts/image.ps1`, '-Dir', await folder($), ...args] })) if (stream !== 'stderr') out += text
  return out
}

// Choisir une image, la chiffrer pour une seule personne, l'envoyer. Une à la fois.
let sending = false
async function sendPhoto($: EngineInterface, name: string) {
  if (sending) return $.ui.toast('Une photo est déjà en cours d’envoi')
  sending = true
  try {
    const to = await recipient($, name)
    const picked = await runImage($, [])
    if (/^CANCEL/m.test(picked)) return
    const size = /^OK (\d{1,3}x\d{1,3})/m.exec(picked)?.[1]
    if (!size) throw new Error('cette image ne s’ouvre pas')
    const room = await read($, roomA)
    if (!room) throw new Error('la conversation n’est pas partagée')
    $.ui.toast('Envoi de la photo…')
    await secret($, { sealFiles: ['photo', 'mini'].map(part => ({ peer: to.peer, in: `envoi-${part}.jpg`, out: `envoi-${part}.bin` })) })
    const ids: string[] = []
    for (const part of ['mini', 'photo']) ids.push(await upload($, room, `envoi-${part}.bin`))
    await deliver($, to, `\u{1F4F7} Photo · ${size} · mini:${ids[0]} · photo:${ids[1]}`, true)
    $.ui.toast('Photo envoyée')
  } catch (error) {
    $.ui.toast(`Photo non envoyée : ${String((error as Error)?.message ?? error)}`)
  } finally {
    sending = false
  }
}

// Envoie un fichier déjà chiffré du dossier du module ; répond son numéro au salon.
async function upload($: EngineInterface, room: Room, file: string): Promise<string> {
  const answer = await files($, room, 'files', ['request = "POST"', `header = ${quoted('x-file-name: prive.bin')}`, `header = ${quoted('content-type: application/octet-stream')}`, `data-binary = ${quoted(`@${await folder($)}/${file}`)}`], 120)
  const id = String((JSON.parse(answer) as { id?: unknown }).id ?? '')
  if (!/^[0-9a-f]{64}$/.test(id)) throw new Error('réponse inattendue du serveur')
  return id
}

// Le micro ne s'ouvre que sur un clic, et se ferme à l'envoi, à l'annulation, à la limite ou avec le profil.
async function recordVoice($: EngineInterface, name: string) {
  if (await read($, micA)) return
  const base = `envoi-voix-${await $.clock.now()}`
  await update($, micA, () => ({ phase: 'starting', to: name, base }) as Mic)
  try {
    const to = await recipient($, name)
    const room = await read($, roomA)
    if (!room) throw new Error('la conversation n’est pas partagée')
    let out = ''
    for await (const { stream, text } of $.process.spawn({ argv: [...PS, `${$.plugin.root}/scripts/voix.ps1`, '-Dir', await folder($), '-Rec', base, '-Max', String(VOICE_SECONDS)] })) {
      if (stream !== 'stderr') out += text
      if (/^REC/m.test(out) && (await read($, micA))?.phase === 'starting') await update($, micA, was => was && { ...was, phase: 'recording' as const })
    }
    if (/^CANCEL/m.test(out)) return
    if (/^LIMIT/m.test(out)) throw new Error(`${VOICE_SECONDS / 60} minutes au plus`)
    const done = /^DONE (\d{1,3}) (\d{28})/m.exec(out)
    if (!done) throw new Error('le micro n’a pas démarré')
    await secret($, { sealFiles: [{ peer: to.peer, in: `${base}.wav`, out: 'envoi-voix.bin' }] })
    await deliver($, to, `\u{1F3A4} Vocal · ${done[1]} s · onde:${done[2]} · voix:${await upload($, room, 'envoi-voix.bin')}`, true)
    $.ui.toast('Vocal envoyé')
  } catch (error) {
    $.ui.toast(`Vocal non envoyé : ${String((error as Error)?.message ?? error)}`)
  } finally {
    await update($, micA, () => null)
  }
}

async function stopMic($: EngineInterface, send: boolean) {
  const mic = await read($, micA)
  if (!mic || mic.phase === 'sending' || (send && mic.phase !== 'recording')) return
  await $.fs.write(`${await folder($)}/${mic.base}.${send ? 'stop' : 'annule'}`, 'x')
  await update($, micA, was => was && { ...was, phase: 'sending' as const })
}

// Un clic écoute, un deuxième arrête.
async function hear($: EngineInterface, line: Private) {
  const voice = line.voice!
  const name = `recu-${voice.file.slice(0, 32)}`
  const now = await read($, hearingA)
  if (now) {
    if (now.id === voice.file && now.on) await $.fs.write(`${await folder($)}/${name}.stop`, 'x')
    return
  }
  await update($, hearingA, () => ({ id: voice.file, on: false }))
  try {
    await fetchPhoto($, voice.file, voice, line.mine, VOICE_FILE_MAX, 'wav')
    let out = ''
    for await (const { stream, text } of $.process.spawn({ argv: [...PS, `${$.plugin.root}/scripts/voix.ps1`, '-Dir', await folder($), '-Play', name] })) {
      if (stream !== 'stderr') out += text
      if (/^PLAY/m.test(out) && !(await read($, hearingA))?.on) await update($, hearingA, () => ({ id: voice.file, on: true }))
    }
    if (!/^END/m.test(out)) throw new Error('le son ne se lit pas')
  } catch (error) {
    $.ui.toast(`Écoute impossible : ${String((error as Error)?.message ?? error)}`)
  } finally {
    await update($, hearingA, () => null)
  }
}

// La photo en grand : le panneau s'ouvre avec la miniature, la vraie la remplace dès qu'elle est là.
async function viewPhoto($: EngineInterface, line: Private) {
  const opened = $.ui.open({ id: PHOTO_VIEW, title: 'Photo', placement: 'full', closeOnEscape: true })
  const photo = line.photo!
  try {
    const mini = (await read($, minisA))[photo.mini] ?? ''
    await update($, viewA, () => ({ line, jpeg: mini, w: photo.w, h: photo.h, sharp: false }))
    await opened
    const file = await fetchPhoto($, photo.full, photo, line.mine, FULL_MAX)
    const size = /^OK (\d{1,4})x(\d{1,4})/m.exec(await runImage($, ['-View', file]))
    if (!size) throw new Error('fichier illisible')
    const jpeg = await jpegOf($, `${await folder($)}/vue.jpg`, VIEW_MAX)
    await update($, viewA, was => (was?.line.ts === line.ts ? { line, jpeg, w: Number(size[1]), h: Number(size[2]), sharp: true } : was))
  } catch (error) {
    $.ui.toast(`Photo pas chargée en grand : ${String((error as Error)?.message ?? error)}`)
  }
}

// Sur un clic seulement : la photo entière va dans Téléchargements, puis s'ouvre.
async function openPhoto($: EngineInterface, line: Private) {
  try {
    $.ui.toast('Ouverture de la photo…')
    const file = await fetchPhoto($, line.photo!.full, line.photo!, line.mine, FULL_MAX)
    if (!/^OK/m.test(await runImage($, ['-Open', file]))) throw new Error('fichier illisible')
  } catch (error) {
    $.ui.toast(`Photo non ouverte : ${String((error as Error)?.message ?? error)}`)
  }
}

// Chiffre pour une seule personne, puis pose le message illisible dans le chat du salon.
async function sendPrivate($: EngineInterface, name: string, typed: string) {
  try {
    const text = tidy(typed)
    if (!text) return
    if (new TextEncoder().encode(text).length > PRIVATE_MAX) throw new Error('message trop long')
    await deliver($, await recipient($, name), text, true)
    await update($, backA, () => 0)
    $.ui.toast('Message privé envoyé')
  } catch (error) {
    $.ui.toast(`Message privé non envoyé : ${String((error as Error)?.message ?? error)}`)
  }
}

// Les images jointes à un message pour Claude. Le plugin de partage les transporte avec des outils absents de Windows :
// elles passent donc par ici, sur le salon, juste avant le message.
const modeA = atom({ plugin: 'shared-session', key: 'mode' } as const, 'idle')
// Les images déjà remises à Claude.
const takenA = atom({ plugin: 'salon', key: 'taken' } as const, [] as string[])
const IMAGE = /^\u{1F5BC}\u{FE0F} Image · (png|jpg|gif|webp) · fichier:([0-9a-f]{64})$/u
const IMAGE_MAX = 8_000_000
const IMAGE_AGE = 30 * 60_000
const KINDS: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' }

function picturesIn(content: unknown): { kind: string; base64: string }[] {
  if (!Array.isArray(content)) return []
  return content.flatMap((block: any) => {
    const kind = block?.type === 'image' && block.source?.type === 'base64' ? KINDS[block.source.media_type] : undefined
    return kind && typeof block.source.data === 'string' ? [{ kind, base64: block.source.data as string }] : []
  })
}

// Invité : les images montent au salon avant que le message ne parte.
async function sendPictures($: EngineInterface, content: unknown) {
  const pictures = picturesIn(content)
  if (!pictures.length) return
  const room = await read($, roomA)
  if (!room) return
  for (const [i, { kind, base64 }] of pictures.slice(0, 5).entries()) {
    try {
      if (base64.length * 0.75 > IMAGE_MAX) throw new Error('elle dépasse 8 Mo')
      const file = `envoi-image-${i}.${kind}`
      const path = `${await folder($)}/${file}`
      await $.fs.write(path, { base64 })
      const id = await upload($, room, file)
      await $.fs.remove(path).catch(() => {})
      const failed = await post($, `\u{1F5BC}\u{FE0F} Image · ${kind} · fichier:${id}`)
      if (failed) throw new Error(failed)
    } catch (error) {
      $.ui.toast(`Image non envoyée : ${String((error as Error)?.message ?? error)}`)
    }
  }
}

// Hôte : les images pas encore remises, d'une personne ou de toutes. Chacune n'est prise qu'une fois.
const claimed = new Set<string>()
async function takePictures($: EngineInterface, who?: string): Promise<string[]> {
  const room = await read($, roomA)
  if (!room || (await read($, modeA)) !== 'host' || (await $.session.info()).platform !== 'windows') return []
  const taken = await read($, takenA)
  const now = await $.clock.now()
  const said: string[] = []
  for (const line of await read($, chatA)) {
    const found = IMAGE.exec(line.text)
    const key = `${line.ts}:${found?.[2]}`
    if (!found || line.seat === room.seat || (who !== undefined && line.who !== who) || now - line.ts > IMAGE_AGE || taken.includes(key) || claimed.has(key)) continue
    claimed.add(key)
    await update($, takenA, all => [...all, key].slice(-100))
    const from = tidy(line.who).slice(0, 40)
    const path = `${await folder($)}/image-${found[2]!.slice(0, 16)}.${found[1]}`
    try {
      await files($, room, `files/${found[2]}`, [`output = ${quoted(path)}`, `max-filesize = ${IMAGE_MAX}`])
      said.push(`${from} a joint une image à son message. Elle est ici, à ouvrir avec l’outil Read : ${path}`)
      $.clock.after(0, () => void $.session.append({ message: { type: 'system', content: [{ type: 'text', text: `\u{1F5BC}\u{FE0F} Image de ${from} reçue.` }] } }).catch(() => {}))
    } catch {
      said.push(`${from} a joint une image à son message, mais elle n’est pas arrivée : dis-lui de la renvoyer.`)
    }
  }
  return said
}

// Une image arrivée sans son message, ou après lui, est quand même remise.
function latePictures($: EngineInterface) {
  $.clock.after(20_000, () =>
    void takePictures($)
      .then(async said => { if (said.length) await $.session.append({ message: { type: 'user', content: [{ type: 'text', text: said.join('\n') }] } }) })
      .catch(error => $.ui.log(`salon, images : ${String((error as Error)?.message ?? error)}`, { to: 'debug' })))
}

export const register: Register = on => {
  on('session.append', { door: 'prompt' }, async ($, e, next) => {
    if (e.agentId === undefined && PERSON.has(e.origin.kind) && (await read($, modeA)) === 'guest') await sendPictures($, e.message.content).catch(() => {})
    return next(e)
  })

  on('session.start', async ($, e, next) => {
    const started = await next(e)
    await $.command.register({ name: 'dm', description: 'Écrire aux autres dans la conversation, sans faire répondre Claude', argumentHint: '<message>', immediate: true })
    await $.command.register({ name: 'photo', description: 'Choisir ta photo de profil dans la session partagée', argumentHint: '[chemin de l’image | off]', immediate: true })
    await $.command.register({ name: 'profil', description: 'Voir ton profil, ou changer ta bio', argumentHint: '[ta bio | off]', immediate: true })
    await $.command.register({ name: 'membres', description: 'Voir qui est dans la conversation partagée', immediate: true })
    await $.command.register({ name: 'historique', description: 'Revoir les messages de la conversation partagée', immediate: true })
    // Un rechargement a coupé le micro et l'écoute, s'il y en avait.
    await stopMic($, false).catch(() => {})
    await update($, micA, () => null)
    await update($, hearingA, () => null)
    $.clock.after(0, () => (show($), sync($), readPrivate($)))
    // Une image arrivée pendant un rechargement.
    latePictures($)
    return started
  })

  on('state.set', { plugin: 'shared-session', key: 'chat' }, async ($, e, next) => {
    const set = await next(e)
    const last = Array.isArray(e.value) ? (e.value.at(-1) as ChatLine | undefined) : undefined
    if (last && IMAGE.test(last.text)) latePictures($)
    $.clock.after(0, () => (show($), sync($), readPrivate($)))
    return set
  })

  // Fermer le profil ferme aussi le micro.
  on('ui.close', { id: 'salon-profil' }, async ($, e, next) => {
    await stopMic($, false).catch(() => {})
    return next(e)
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

  on('ui.render', { component: 'UserMessage' }, async ($, e, next) => {
    const tree = await next(e)
    const el = $.ui.resolve(e)
    const f = await facesFor($, el.Button)
    const room = await read($, roomA)
    const me = room && PERSON.has(e.props.origin.kind) && 'Svg' in el ? (await read($, peopleA)).find(p => isMe(p, room)) : undefined
    return me ? beside(tree, me.name, f, el) : faces(tree, f)
  })
  on('ui.render', { component: 'CommandOutput' }, async ($, e, next) => faces(await next(e), await facesFor($, $.ui.resolve(e).Button)))
  on('ui.render', { component: 'Pane', requestId: 'shared-room' }, async ($, e, next) => faces(await next(e), await facesFor($, $.ui.resolve(e).Button)))

  on('command.run', { command: 'historique' }, async $ => {
    if (!(await read($, roomA))) return { text: 'Rejoins d’abord la session partagée pour revoir ses messages.', isTextDisplayOnly: true }
    await openPast($)
    return { text: 'Voici les messages de la conversation.', isTextDisplayOnly: true }
  })

  on('ui.render', { component: 'Pane', requestId: 'salon-historique' }, async ($, e) => {
    const el = $.ui.resolve(e)
    const { Box, Button, Text } = el
    if (!(await read($, roomA))) return <Text dimColor>La conversation n’est plus partagée.</Text>
    const past = await read($, pastA)
    const nicks = await read($, namesA)
    const loading = !past || past.phase === 'loading'
    const time = (ts: number) => new Date(ts).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
    return (
      <Box flexDirection="column" gap={1} paddingY={1}>
        {loading ? <Text dimColor>Je cherche les messages…</Text> : null}
        {past?.phase === 'failed' ? <Text dimColor>Les messages n’ont pas pu être lus. Réessaie.</Text> : null}
        {!loading && past.from > 0 ? <Button key="avant" label="⬆ Messages précédents" onPress={() => void showPast($, past.from)} /> : null}
        {past?.phase === 'ready' && !past.lines.length ? <Text dimColor>Aucun message ici.</Text> : null}
        {(past?.lines ?? []).map(line => (
          <Box key={`passe-${line.seq}`} flexDirection="column">
            <Text bold>{`${line.who ? (Object.hasOwn(nicks, line.who) ? nicks[line.who] : line.who) : 'Claude'} · ${time(line.ts)}`}</Text>
            {'Markdown' in el ? <el.Markdown text={line.text} /> : <Text>{line.text}</Text>}
          </Box>
        ))}
        {!loading ? <Button key="derniers" label={past.latest ? '🔄 Actualiser' : '⬇ Derniers messages'} onPress={() => void showPast($)} /> : null}
      </Box>
    )
  })

  on('command.run', { command: 'membres' }, async $ => {
    if (!(await read($, roomA))) return { text: 'Partage ou rejoins une session pour voir les participants.', isTextDisplayOnly: true }
    await openMembers($)
    return { text: 'Voici les participants.', isTextDisplayOnly: true }
  })

  // Le bouton au-dessus du message, sur la ligne de ce module.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey || !(await read($, roomA))) return next(e)
    const { Box, Button } = $.ui.resolve(e)
    const count = (await read($, peopleA)).filter(p => p.online).length
    return (
      <Box flexDirection="row" justifyContent="flex-end" gap={1}>
        <Button key="historique" label="🕘 Historique" plain onPress={() => void openPast($)} />
        <Button key="membres" label={`\u{1F465} Participants · ${count} en ligne`} plain onPress={() => void openMembers($)} />
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: 'salon-membres' }, async ($, e) => {
    const el = $.ui.resolve(e)
    const { Box, Button, Text } = el
    const room = await read($, roomA)
    if (!room) return <Text dimColor>La conversation n’est plus partagée.</Text>
    const nicks = await read($, namesA)
    const photos = await read($, photosA)
    const project = await read($, projectA)
    const both = Boolean(project.play && project.zip)
    const go = (key: string, label: string, url: string, kind: 'main' | 'side') => {
      const w = both ? 180 : MEMBER_W
      return (
        <Button key={key} label={label} plain onPress={() => $.clock.after(0, () => void browse($, url))}>
          {'Svg' in el ? <el.Svg source={gameButton(label, w, kind)} alt={label} width={w} height={46} /> : <Text bold>{label}</Text>}
        </Button>
      )
    }
    const by = (await read($, workingA))?.by
    const rank = (p: Person) => (p.online ? 0 : 2) + (p.role === 'host' ? 0 : 1)
    const people = [...(await read($, peopleA))].sort((a, b) => rank(a) - rank(b))
    const rows = await Promise.all(people.map(async p => {
      const nick = Object.hasOwn(nicks, p.name) ? nicks[p.name] : undefined
      const busy = by === p.name
      const state = busy ? 'Claude travaille sur sa demande' : p.online ? 'En ligne' : 'Pas connecté'
      return { id: p.id, real: p.name, name: nick ?? p.name, tag: isMe(p, room) ? 'Toi' : '', busy, online: Boolean(p.online), under: `${state} · ${await titleOf($, p)}`, photo: Object.hasOwn(photos, p.name) ? (photos[p.name]?.jpeg ?? '') : '' }
    }))
    return (
      <Box flexDirection="column" gap={1} alignItems="center" paddingY={1}>
        <Text bold>{`${rows.length} dans la conversation · ${rows.filter(r => r.online).length} en ligne`}</Text>
        {rows.map(r => (
          <Button key={`membre-${r.id}`} label={`Profil de ${r.name}`} plain onPress={() => void openProfile($, r.real).catch(() => {})}>
            {'Svg' in el ? <el.Svg source={memberCard(r)} alt={`${r.name}${r.tag ? ' (toi)' : ''}, ${r.under}`} width={MEMBER_W} height={MEMBER_H} /> : <Text>{`${r.online ? '●' : '○'} ${r.name}${r.tag ? ' (toi)' : ''} · ${r.under}`}</Text>}
          </Button>
        ))}
        <Text dimColor size="caption">Clique sur une personne pour ouvrir son profil.</Text>
        {'Svg' in el ? <el.Svg source={gameCard(project.version)} alt="Projet Outraze" width={MEMBER_W} height={GAME_H} /> : <Text bold>Projet Outraze</Text>}
        {project.play || project.zip ? (
          <Box flexDirection="row" gap={1} justifyContent="center">
            {project.play ? go('jouer', '▶ Jouer', project.play, 'main') : null}
            {project.zip ? go('zip', '⬇ Télécharger', project.zip, 'side') : null}
          </Box>
        ) : 'Svg' in el ? (
          <el.Svg source={gameButton('Bientôt disponible', MEMBER_W, 'wait')} alt="Bientôt disponible" width={MEMBER_W} height={46} />
        ) : (
          <Text dimColor>Bientôt disponible</Text>
        )}
      </Box>
    )
  })

  on('command.run', { command: 'profil' }, async ($, e) => {
    const text = oneLine(e.args)
    const room = await read($, roomA)
    if (!text) {
      const me = room && (await read($, peopleA)).find(p => isMe(p, room))
      if (!me) return { text: 'Partage ou rejoins une session pour voir ton profil.', isTextDisplayOnly: true }
      await openProfile($, me.name)
      return { text: 'Voici ton profil.', isTextDisplayOnly: true }
    }
    return { text: (await setBio($, text.toLowerCase() === 'off' ? '' : text)) ?? 'Bio changée.', isTextDisplayOnly: true }
  })

  on('ui.render', { component: 'Pane', requestId: 'salon-profil' }, async ($, e) => {
    const el = $.ui.resolve(e)
    const { Box, Button, Input, Text } = el
    const name = await read($, profileA)
    const room = await read($, roomA)
    const person = (await read($, peopleA)).find(p => p.name === name)
    if (!room || !person) return <Text dimColor>Cette personne n’est plus dans le salon.</Text>
    const nicks = await read($, namesA)
    const nick = Object.hasOwn(nicks, name) ? nicks[name] : undefined
    const photo = (await read($, photosA))[name]
    const bio = (await read($, biosA))[name] ?? ''
    const me = isMe(person, room)
    const busy = (await read($, workingA))?.by === name
    const thread = me ? [] : ((await read($, threadsA))[name] ?? [])
    const reachable = !me && Boolean(keyOf(person, await read($, keysA)))
    const shown = nick ?? name
    const title = await titleOf($, person)
    const plainText = !('Svg' in el) || (!me && (await read($, asTextA)))
    // Le dernier message envoyé vide le champ ; un message reçu n'efface pas ce qui est en train d'être écrit.
    const sent = thread.filter(line => line.mine).at(-1)?.ts ?? 0
    const under = `${person.online ? 'Connecté' : 'Pas connecté'} · ${title}${nick ? ` · ${name}` : ''}`
    const erasing = !me && thread.length > 0 && (await read($, eraseA))
    const minis = await read($, minisA)
    const mic = await read($, micA)
    const hearing = await read($, hearingA)
    const emoji = !me && reachable && !mic && (await read($, emojiA))
    const back = Math.min(await read($, backA), Math.max(0, thread.length - 1))
    const part = back ? thread.slice(0, -back) : thread
    const scene = plainText ? null : discussion({ name: shown, under, online: Boolean(person.online), bio: bio || (me ? 'Pas encore de bio : écris la tienne.' : ''), busy, photo: photo?.jpeg ?? '', thread: me ? null : part, newer: back > 0, picking: erasing ? '' : await read($, pickA), minis, cards: !erasing, tall: emoji, note: me ? '' : erasing ? 'Les tiens s’effacent pour vous deux, les siens chez toi' : '\u{1F512} Lisible sur vos deux PC seulement', now: await $.clock.now() })
    const link = (key: string, label: string, run: () => void) => (
      <Button key={key} label={label} plain onPress={run}>
        <Text color="#ffffff" size="caption">{label}</Text>
      </Button>
    )
    // Ce qui se touche, posé sur la plaque de verre du bas. Les couleurs sont fixes : le fond est toujours sombre.
    const controls = me ? (
      <Box flexDirection="column" gap={1} width="86%">
        <Input
          key="bio"
          placeholder="Ta bio"
          value={bio}
          submitLabel="enregistrer"
          onSubmit={(text: string) => $.clock.after(0, () => void setBio($, text).then(failed => $.ui.toast(failed ?? 'Bio changée')).catch(() => $.ui.toast('Bio non changée')))}
        />
        <Box justifyContent="center">
          <Button key="photo" label="Changer ma photo" onPress={() => $.clock.after(0, () => void choose($, ''))} />
        </Box>
      </Box>
    ) : (
      <Box flexDirection="column" gap={0.5} width="86%">
        {reachable ? (
          <Input
            key={`dm-${sent}`}
            placeholder={`Écrire à ${shown}`}
            submitLabel="envoyer"
            onSubmit={(text: string) => $.clock.after(0, () => void sendPrivate($, name, text))}
          />
        ) : (
          <Text color="#ffffff">Cette personne doit mettre à jour le module salon pour recevoir tes messages privés.</Text>
        )}
        {emoji ? EMOJIS.map((row, i) => (
          <Box key={`emojis-${i}`} flexDirection="row" justifyContent="space-between">
            {row.map(sign => (
              <Button key={`emoji-${sign}`} label={`Envoyer ${sign}`} plain onPress={() => $.clock.after(0, () => void sendPrivate($, name, sign))}>
                <Text size="heading">{sign}</Text>
              </Button>
            ))}
          </Box>
        )) : null}
        {mic ? (
          <Box flexDirection="row" gap={1} justifyContent="space-between" alignItems="center">
            <Text color={mic.phase === 'recording' ? '#ff8d92' : '#cfc8f2'} size="caption">{mic.phase === 'recording' ? '● Le micro enregistre' : mic.phase === 'starting' ? 'Ouverture du micro…' : 'Un instant…'}</Text>
            {mic.phase === 'recording' ? link('vocal-envoyer', 'Envoyer', () => $.clock.after(0, () => void stopMic($, true).catch(() => $.ui.toast('Le vocal ne s’arrête pas')))) : null}
            {mic.phase === 'recording' ? link('vocal-annuler', 'Annuler', () => $.clock.after(0, () => void stopMic($, false).catch(() => $.ui.toast('Le vocal ne s’arrête pas')))) : null}
          </Box>
        ) : (
        <Box flexDirection="row" gap={1} justifyContent="space-between" alignItems="center">
          {reachable ? link('envoi-vocal', '\u{1F3A4} Vocal', () => $.clock.after(0, () => void recordVoice($, name))) : null}
          {reachable ? link('emojis', emoji ? 'Fermer' : '😀 Emoji', () => void update($, emojiA, was => !was)) : null}
          {reachable ? link('envoi-photo', '\u{1F4F7} Photo', () => $.clock.after(0, () => void sendPhoto($, name))) : null}
          {thread.length ? link('supprimer', erasing ? 'Terminé' : 'Supprimer', () => void update($, eraseA, was => !was)) : null}
          {thread.length && 'Svg' in el ? link('texte', plainText ? 'Bulles' : 'Copier', () => void update($, asTextA, was => !was)) : null}
        </Box>
        )}
      </Box>
    )
    if (scene && 'Svg' in el) {
      const spots = scene.spots.filter(spot => spot.line.id || spot.line.photo || spot.line.voice)
      const alt = [`${shown}, ${under}`, bio, ...thread.slice(-10).map(line => `${line.mine ? 'Toi' : shown} : ${line.text}`)].filter(Boolean).join('\n')
      return (
        <Box flexDirection="column" alignItems="center" paddingY={1}>
          <Box position="relative">
            <el.Svg source={scene.source} alt={alt} width={scene.width} height={scene.height} />
            <Box position="absolute" top={0} left={0} width="100%" height="100%" flexDirection="column">
              {[...scene.links.filter(l => l.key === 'older'), ...spots.flatMap(spot => (scene.picker?.line === spot.line ? [spot, scene.picker] : [spot])), ...scene.links.filter(l => l.key === 'newer')].flatMap((spot, i, all) => {
                const above = all[i - 1]
                const gap = <Box key={`vide-${i}`} height={0} flexGrow={spot.y - (above ? above.y + above.h : 0)} />
                if ('label' in spot) {
                  return [
                    gap,
                    <Box key={spot.key} height={0} flexGrow={spot.h} flexDirection="row" alignItems="center" justifyContent="center">
                      <Button key={`page-${spot.key}`} label={spot.label} plain onPress={() => void update($, backA, was => (spot.key === 'older' ? was + scene.shown : 0)).then(() => toBottom($, 100))}>
                        <el.Svg source={linkCard(spot)} alt={spot.label} width={spot.w} height={spot.h} />
                      </Button>
                    </Box>,
                  ]
                }
                if ('signs' in spot) {
                  return [
                    gap,
                    <Box key="choix" height={0} flexGrow={spot.h} flexDirection="row" alignItems="center">
                      <Box width={0} flexGrow={spot.x + 7} />
                      {spot.signs.map(sign => (
                        <Box key={`choix-${sign}`} width={0} flexGrow={36}>
                          <Button key={`reagir-${sign}`} label={sign === '✕' ? 'Retirer ma réaction' : `Réagir ${sign}`} plain onPress={() => $.clock.after(0, () => void react($, name, spot.line, sign))}>
                            <el.Svg source={signCard(sign, sign === spot.line.reactions?.mine)} alt={sign} width={34} height={34} />
                          </Button>
                        </Box>
                      ))}
                      <Box width={0} flexGrow={scene.width - spot.x - 7 - spot.signs.length * 36} />
                    </Box>,
                  ]
                }
                const { line, x, w, h: tall } = spot
                const jpeg = line.photo ? minis[line.photo.mini] : ''
                // Du côté libre de la bulle : une croix en mode supprimer, sinon de quoi réagir. Une photo et un vocal se touchent aussi.
                const side = line.mine ? x - 32 : x + w + 8
                const touch = !erasing && (line.photo || line.voice)
                return [
                  gap,
                  <Box key={`rang-${line.ts}`} height={0} flexGrow={tall} flexDirection="row" alignItems="center">
                    <Box width={0} flexGrow={line.mine ? side : x} />
                    {(line.mine ? ['side', 'gap', 'body'] : ['body', 'gap', 'side']).map(part =>
                      part === 'gap' ? (
                        <Box key={part} width={0} flexGrow={8} />
                      ) : part === 'side' ? (
                        <Box key={part} width={0} flexGrow={24}>
                          {!line.id ? null : erasing ? (
                            <Button key={`efface-${line.ts}`} label="Supprimer ce message" plain onPress={() => $.clock.after(0, () => void erase($, name, line))}>
                              <el.Svg source={CROSS} alt="Supprimer ce message" width={24} height={24} />
                            </Button>
                          ) : reachable ? (
                            <Button key={`reaction-${line.ts}`} label="Réagir à ce message" plain onPress={() => void update($, pickA, was => (was === line.id ? '' : line.id!))}>
                              <el.Svg source={SMILE} alt="Réagir à ce message" width={24} height={24} />
                            </Button>
                          ) : null}
                        </Box>
                      ) : (
                        <Box key={part} width={0} flexGrow={w}>
                          {!touch ? null : line.voice ? (
                            <Button key={`ecoute-${line.ts}`} label="Écouter le vocal" plain onPress={() => $.clock.after(0, () => void hear($, line))}>
                              <el.Svg source={voiceCard(spot, Boolean(hearing?.on && hearing.id === line.voice.file))} alt={line.text} width={w} height={tall} />
                            </Button>
                          ) : (
                            <Button key={`grand-${line.ts}`} label="Voir la photo en grand" plain onPress={() => viewPhoto($, line)}>
                              {jpeg ? <el.Svg source={shot(jpeg, spot)} alt="Voir la photo en grand" width={w} height={tall} /> : <Text color="#ffffff">Voir la photo</Text>}
                            </Button>
                          )}
                        </Box>
                      ),
                    )}
                    <Box width={0} flexGrow={Math.max(1, scene.width - (line.mine ? x + w : side + 24))} />
                  </Box>,
                ]
              })}
              <Box height={0} flexGrow={scene.height - Math.max(0, ...[...spots, ...scene.links, ...(scene.picker ? [scene.picker] : [])].map(o => o.y + o.h))} />
            </Box>
            <Box position="absolute" left={0} bottom={0} width="100%" height={`${scene.dock}%`} flexDirection="column" alignItems="center" justifyContent="center">
              {controls}
            </Box>
          </Box>
        </Box>
      )
    }
    return (
      <Box flexDirection="column" gap={1} alignItems="center" padding={1} borderStyle="round" borderColor="#7a5cf0" backgroundColor="#1d1147">
        <Text bold color="#ffffff">{shown}</Text>
        <Text color="#cfc8f2">{busy ? 'Claude travaille sur sa demande' : under}</Text>
        {bio ? <Text color="#ffffff">{bio}</Text> : null}
        <Box flexDirection="column" gap={1} width="86%">
          {part.length > 20 ? link('page-older', '↑ Messages plus anciens', () => void update($, backA, was => was + 20)) : null}
          {part.slice(-20).map(line => (
            <Box key={`mp-${line.ts}`} flexDirection="column">
              <Text color="#b9a8ff" size="caption">{line.mine ? 'Toi' : shown}</Text>
              {line.photo ? link(`photo-${line.ts}`, '\u{1F4F7} Voir la photo', () => void viewPhoto($, line)) : line.voice ? link(`ecoute-${line.ts}`, `▶ ${line.text}`, () => $.clock.after(0, () => void hear($, line))) : <Text color="#ffffff">{line.text}</Text>}
              {line.reactions ? <Text size="caption">{[line.reactions.theirs, line.reactions.mine].filter(Boolean).join(' ')}</Text> : null}
              {erasing && line.id ? link(`efface-${line.ts}`, '✕ Supprimer', () => $.clock.after(0, () => void erase($, name, line))) : null}
            </Box>
          ))}
          {back ? link('page-newer', '↓ Revenir aux derniers', () => void update($, backA, () => 0)) : null}
        </Box>
        {controls}
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: 'salon-photo' }, async ($, e) => {
    const el = $.ui.resolve(e)
    const { Box, Button, Text } = el
    const view = await read($, viewA)
    if (!view) return <Text dimColor>Cette photo n’est plus là.</Text>
    const k = Math.min(1200 / view.w, 720 / view.h, view.sharp ? 1.5 : 4)
    const [wide, tall] = [Math.round(view.w * k), Math.round(view.h * k)]
    return (
      <Box flexDirection="column" gap={1} alignItems="center" justifyContent="center" paddingY={1}>
        {view.jpeg && 'Svg' in el ? <el.Svg source={large(view.jpeg, wide, tall)} alt="Photo en grand" width={wide} height={tall} /> : <Text dimColor>Chargement de la photo…</Text>}
        <Box flexDirection="row" gap={1}>
          <Button key="telecharger" label="Télécharger" onPress={() => $.clock.after(0, () => void openPhoto($, view.line))} />
          <Button key="fermer" label="Fermer" onPress={() => $.ui.close({ id: PHOTO_VIEW })} />
        </Box>
      </Box>
    )
  })

  on('command.run', { command: 'dm' }, async ($, e) => {
    const text = tidy(e.args)
    if (!text) return { text: 'Écris ton message après la commande. Exemple : /dm t’es là ?', isTextDisplayOnly: true }
    return { text: (await post($, text)) ?? `\u{1F4AC} Toi : ${text}`, isTextDisplayOnly: true }
  })

  // « @nom … » va à la personne et n'entre pas dans la conversation avec Claude.
  on('prompt.submit', async ($, e, next) => {
    // Le message d'un invité, posé ici par le plugin de partage : « Nom: texte ».
    if (e.origin.kind === 'plugin' && /^shared-session(?:@|$)/.test(e.origin.name)) {
      const who = /^([^\n:]{1,40}): /.exec(e.text)?.[1]
      const said = who ? await takePictures($, who).catch(() => []) : []
      return next(said.length ? { ...e, context: [...(e.context ?? []), ...said] } : e)
    }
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
