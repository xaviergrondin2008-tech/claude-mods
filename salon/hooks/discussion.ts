import type { Private } from '../types'

// La discussion privée, dessinée d'un bloc : fond lumineux, bulles de verre, photos.
// Tout texte passe par `esc` ; rien ici ne parle à l'extérieur.
export type Scene = { name: string; under: string; online: boolean; bio: string; busy: boolean; photo: string; thread: Private[] | null; now: number; minis?: Record<string, string>; note?: string; tall?: boolean; cards?: boolean; newer?: boolean; picking?: string }

const W = 400
const PAD = 16
const SIZE = 14.5
const LINE = 20
const TEXT_MAX = 232
// Un dessin tient dans 131 072 caractères : les messages en prennent moins de la moitié.
const BUDGET = 60_000
const ROOM = 126_000
const FONT = `font-family="'Segoe UI Variable Text','Segoe UI',system-ui,-apple-system,sans-serif"`

const esc = (text: string) =>
  text
    .replace(/\p{Cs}/gu, '')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\ufffe\uffff]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

const GLYPH = /\p{RI}\p{RI}|\p{Extended_Pictographic}[\p{M}\u{1F3FB}-\u{1F3FF}]*(?:\u200d\p{Extended_Pictographic}[\p{M}\u{1F3FB}-\u{1F3FF}]*)*|\P{M}\p{M}*/gu
const EMOJI = /^(?:\p{RI}\p{RI}|\p{Emoji_Presentation}|\p{Extended_Pictographic}\ufe0f)/u
export const isEmoji = (text: string) => text.length <= 16 && text.match(GLYPH)?.length === 1 && EMOJI.test(text)
const glyphs = (text: string): string[] => text.match(GLYPH) ?? []

// Largeur estimée d'un signe, un peu large pour que rien ne dépasse de la bulle.
function wide(glyph: string): number {
  if (EMOJI.test(glyph)) return 1.4
  const c = glyph.normalize('NFD')[0] ?? ''
  if (/[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uff00-\uffef]/.test(c)) return 1.05
  if (/[ijl.,;:!'’|I]/.test(c)) return 0.29
  if (/[ frt()\[\]\-/\\"]/.test(c)) return 0.39
  if (/[mwMW@%—…]/.test(c)) return 0.95
  if (/[A-Z0-9ÆŒ&+=<>#~_]/.test(c)) return 0.69
  return 0.55
}
const widthOf = (text: string, size: number) => glyphs(text).reduce((sum, glyph) => sum + wide(glyph), 0) * size

function wrap(text: string, max: number): string[] {
  const lines: string[] = []
  for (const part of text.split('\n')) {
    let line = ''
    for (let word of part.split(/(?<=\s)/)) {
      if (widthOf((line + word).trimEnd(), SIZE) <= max) {
        line += word
        continue
      }
      if (line.trim()) lines.push(line.trimEnd())
      line = ''
      // Un mot plus large que la bulle, un lien par exemple, est coupé.
      while (widthOf(word.trimEnd(), SIZE) > max) {
        let head = ''
        let taken = 0
        for (const glyph of glyphs(word)) {
          taken += wide(glyph) * SIZE
          if (head && taken > max) break
          head += glyph
        }
        lines.push(head)
        word = word.slice(head.length)
      }
      line = word
    }
    lines.push(line.trimEnd())
  }
  return lines
}

function short(text: string, size: number, max: number): string {
  if (widthOf(text, size) <= max) return text
  let kept = ''
  for (const glyph of glyphs(text)) {
    if (widthOf(`${kept}${glyph}…`, size) > max) break
    kept += glyph
  }
  return `${kept.trimEnd()}…`
}

const two = (n: number) => String(n).padStart(2, '0')
const hour = (ts: number) => `${two(new Date(ts).getHours())}:${two(new Date(ts).getMinutes())}`
const dayOf = (ts: number) => new Date(ts).toDateString()
function dayName(ts: number, now: number): string {
  if (dayOf(ts) === dayOf(now)) return 'Aujourd’hui'
  if (dayOf(ts) === dayOf(now - 86_400_000)) return 'Hier'
  const d = new Date(ts)
  return `${two(d.getDate())}/${two(d.getMonth() + 1)}`
}

// Le contour d'une bulle ; `tail` serre le coin du côté de la personne.
function bubble(x: number, y: number, w: number, h: number, mine: boolean, tail: boolean): string {
  const r = Math.min(20, h / 2)
  const br = mine && tail ? 5 : r
  const bl = !mine && tail ? 5 : r
  return `M${x + r} ${y}H${x + w - r}a${r} ${r} 0 0 1 ${r} ${r}V${y + h - br}a${br} ${br} 0 0 1 ${-br} ${br}H${x + bl}a${bl} ${bl} 0 0 1 ${-bl} ${-bl}V${y + r}a${r} ${r} 0 0 1 ${r} ${-r}Z`
}

function face(id: string, jpeg: string, name: string, cx: number, cy: number, r: number): string {
  const ring = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="url(#edge)" stroke-width="1.5"/>`
  if (!jpeg) return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#mine)"/><text x="${cx}" y="${cy + r * 0.36}" font-size="${r}" font-weight="600" text-anchor="middle">${esc((glyphs(name.trim())[0] ?? '?').toUpperCase())}</text>${ring}`
  return `<g transform="translate(${cx - r} ${cy - r}) scale(${(r * 2) / 96})"><use href="#${id}"/></g>${ring}`
}

// Une personne du panneau Participants : sa photo, son nom, ce qu'elle fait.
export type Member = { name: string; tag: string; under: string; online: boolean; busy: boolean; photo: string }
export const MEMBER_W = 368
export const MEMBER_H = 80
export function memberCard(m: Member): string {
  const [w, h] = [MEMBER_W, MEMBER_H]
  const tag = m.tag ? short(m.tag, 11, 110) : ''
  const tagW = tag ? Math.ceil(widthOf(tag, 11)) + 20 : 0
  const room = w - 84 - 40
  const name = short(m.name, 17, room - (tagW ? tagW + 10 : 0))
  const at = 84 + widthOf(name, 17) + 8
  return svg(w, h,
    `<defs><linearGradient id="fond" x2="1" y2="1"><stop stop-color="#33206f"/><stop offset=".55" stop-color="#1d1147"/><stop offset="1" stop-color="#16204f"/></linearGradient>` +
    `<linearGradient id="mine" x2=".6" y2="1"><stop stop-color="#8a5cf6"/><stop offset="1" stop-color="#3f5fe8"/></linearGradient>` +
    `<linearGradient id="edge" x2=".5" y2="1"><stop stop-color="#fff" stop-opacity=".6"/><stop offset=".5" stop-color="#fff" stop-opacity=".12"/><stop offset="1" stop-color="#fff" stop-opacity=".3"/></linearGradient>` +
    `${m.photo ? `<clipPath id="rond"><circle cx="48" cy="48" r="48"/></clipPath><image id="eux" href="data:image/jpeg;base64,${m.photo}" width="96" height="96" clip-path="url(#rond)"/>` : ''}</defs>` +
    `<rect x=".75" y=".75" width="${w - 1.5}" height="${h - 1.5}" rx="24" fill="url(#fond)" stroke="url(#edge)" stroke-width="1.5"/><g fill="#fff" ${FONT}${m.online ? '' : ' opacity=".72"'}>` +
    face('eux', m.photo, m.name, 44, 40, 25) +
    `<circle cx="62" cy="58" r="6.5" fill="${m.online ? '#34e29b' : '#8a86a3'}" stroke="#241556" stroke-width="2.5"/>` +
    `<text x="84" y="36" font-size="17" font-weight="650">${esc(name)}</text>` +
    (tag ? `<rect x="${at}" y="21" width="${tagW}" height="20" rx="10" fill-opacity=".16"/><text x="${at + tagW / 2}" y="35" font-size="11" text-anchor="middle">${esc(tag)}</text>` : '') +
    `<text x="84" y="57" font-size="12.5" fill="${m.busy ? '#c9b3ff' : '#fff'}" fill-opacity="${m.busy ? 1 : 0.78}">${esc(short(m.under, 12.5, room))}</text>` +
    `<path d="M${w - 26} 33l7 7l-7 7" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></g>`)
}

// La carte du projet, puis ses boutons.
export const GAME_H = 132
export function gameCard(version: string): string {
  const [w, h] = [MEMBER_W, GAME_H]
  const floor = Array.from({ length: 13 }, (_, i) => `M${w / 2 + (i - 6) * 9} 84L${w / 2 + (i - 6) * 74} ${h}`).join('') + [84, 90, 99, 112].map(y => `M0 ${y}H${w}`).join('')
  return svg(w, h,
    `<defs><linearGradient id="nuit" x2="0" y2="1"><stop stop-color="#0b0713"/><stop offset=".62" stop-color="#2a0f4d"/><stop offset="1" stop-color="#0d0818"/></linearGradient><radialGradient id="lueur"><stop stop-color="#c44bff" stop-opacity=".75"/><stop offset="1" stop-color="#c44bff" stop-opacity="0"/></radialGradient>` +
    `<linearGradient id="titre" x2="0" y2="1"><stop stop-color="#fff"/><stop offset="1" stop-color="#d9a8ff"/></linearGradient><clipPath id="cadre"><rect width="${w}" height="${h}" rx="24"/></clipPath></defs>` +
    `<g clip-path="url(#cadre)"><rect width="${w}" height="${h}" fill="url(#nuit)"/><ellipse cx="${w / 2}" cy="84" rx="190" ry="52" fill="url(#lueur)"/><path d="${floor}" stroke="#d58bff" stroke-opacity=".45" fill="none"/>` +
    `<g ${FONT} text-anchor="middle"><text x="${w / 2 + 2}" y="34" font-size="11" letter-spacing="5" fill="#e6ccff">PROJET</text><text x="${w / 2 + 3}" y="74" font-size="40" font-weight="800" letter-spacing="5" fill="none" stroke="#b44dff" stroke-opacity=".35" stroke-width="7" stroke-linejoin="round">OUTRAZE</text><text x="${w / 2 + 3}" y="74" font-size="40" font-weight="800" letter-spacing="5" fill="url(#titre)">OUTRAZE</text>` +
    `${version ? `<text x="${w / 2}" y="118" font-size="11.5" fill="#fff" fill-opacity=".85">${esc(short(`Version ${version}`, 11.5, 300))}</text>` : ''}</g></g><rect x=".75" y=".75" width="${w - 1.5}" height="${h - 1.5}" rx="23.25" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="1.5"/>`)
}
export function gameButton(label: string, w: number, kind: 'main' | 'side' | 'wait'): string {
  const fill = kind === 'main' ? 'url(#b)' : '#fff'
  return svg(w, 46, `<defs><linearGradient id="b" x2="1" y2="1"><stop stop-color="#a24bff"/><stop offset="1" stop-color="#5b3df0"/></linearGradient></defs><rect x=".75" y=".75" width="${w - 1.5}" height="44.5" rx="22.25" fill="${fill}"${kind === 'main' ? '' : ` fill-opacity="${kind === 'side' ? 0.14 : 0.06}"`} stroke="#fff" stroke-opacity="${kind === 'wait' ? 0.14 : 0.35}" stroke-width="1.5"/><text x="${w / 2}" y="28.5" ${FONT} font-size="15" font-weight="600" text-anchor="middle" fill="#fff"${kind === 'wait' ? ' fill-opacity=".6"' : ''}>${esc(label)}</text>`)
}

const SAME = 5 * 60_000

// La plaque du bas, où le panneau pose le champ et les boutons : sa hauteur, marges comprises.
const SHORT = 148
const TALL = 196

// Où se trouve chaque message dans le dessin, pour poser dessus ce qui se clique.
export type Spot = { line: Private; x: number; y: number; w: number; h: number; tail: boolean }

const svg = (w: number, h: number, inside: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${inside}</svg>`
const image = (jpeg: string, w: number, h: number, fit: 'slice' | 'meet') => `<image href="data:image/jpeg;base64,${jpeg}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid ${fit}" clip-path="url(#c)"/>`
// Une photo de la discussion, seule, à la même forme que sa bulle.
export const shot = (jpeg: string, s: Spot) => svg(s.w, s.h, `<clipPath id="c"><path d="${bubble(0, 0, s.w, s.h, s.line.mine, s.tail)}"/></clipPath>${image(jpeg, s.w, s.h, 'slice')}`)
export const large = (jpeg: string, w: number, h: number) => svg(w, h, `<clipPath id="c"><rect width="${w}" height="${h}" rx="16"/></clipPath>${image(jpeg, w, h, 'meet')}`)
const time = (seconds: number) => `${Math.floor(seconds / 60)}:${two(seconds % 60)}`
const VOICE_W = 232
const VOICE_H = 52
// Le bouton et l'onde d'un vocal. Pendant l'écoute, l'onde se remplit au rythme du son.
function sound(id: string, x: number, y: number, seconds: number, wave: string, playing: boolean): string {
  const bars = [...wave].map((level, i) => { const tall = 4 + Number(level) * 2.4; return `<rect x="${x + 50 + i * 4.6}" y="${y + 26 - tall / 2}" width="2.8" height="${tall}" rx="1.4"/>` }).join('')
  const icon = playing ? `<rect x="${x + 20}" y="${y + 19}" width="4.5" height="14" rx="1.5"/><rect x="${x + 28}" y="${y + 19}" width="4.5" height="14" rx="1.5"/>` : `<path d="M${x + 22} ${y + 18.5}v15l12-7.5z" stroke="#4a32c4" stroke-width="1.5" stroke-linejoin="round"/>`
  const fill = playing ? `<clipPath id="${id}"><rect x="${x + 48}" y="${y}" width="0" height="52"><animate attributeName="width" from="0" to="132" dur="${seconds}s" fill="freeze"/></rect></clipPath><g fill="#fff" fill-opacity=".45">${bars}</g><g fill="#fff" clip-path="url(#${id})">${bars}</g>` : `<g fill="#fff">${bars}</g>`
  return `<circle cx="${x + 26}" cy="${y + 26}" r="16" fill="#fff"/><g fill="#4a32c4">${icon}</g>${fill}<text x="${x + VOICE_W - 14}" y="${y + 30.5}" font-size="12" fill="#fff" text-anchor="end">${time(seconds)}</text>`
}
export const voiceCard = (s: Spot, playing: boolean) => svg(s.w, s.h, `<g ${FONT}>${sound('lu', 0, 0, s.line.voice!.seconds, s.line.voice!.wave, playing)}</g>`)
// Le choix d'une réaction, sous le message touché.
export type Picker = { line: Private; signs: string[]; x: number; y: number; w: number; h: number }
export const REACTIONS = ['❤️', '😂', '👍', '😮', '😢', '🔥']
export const signCard = (sign: string, chosen: boolean) => svg(34, 34, `<g ${FONT}>${chosen ? '<circle cx="17" cy="17" r="16" fill="#fff" fill-opacity=".35"/>' : ''}<text x="17" y="24.5" font-size="21" fill="#fff" text-anchor="middle">${esc(sign)}</text></g>`)
export const SMILE = svg(24, 24, '<g fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="1.6" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M8 14.2q4 3.8 8 0M9.2 9.4v.6M14.8 9.4v.6"/></g>')

// Les pastilles pour remonter ou redescendre dans l'historique.
export type Link = { key: 'older' | 'newer'; label: string; x: number; y: number; w: number; h: number }
const pill = (label: string, x: number, y: number, w: number) => `<rect x="${x + 0.5}" y="${y + 0.5}" width="${w - 1}" height="27" rx="13.5" fill="#5b45c9" stroke="#fff" stroke-opacity=".4"/><text x="${x + w / 2}" y="${y + 18.5}" font-size="12" fill="#fff" text-anchor="middle">${label}</text>`
export const linkCard = (l: Link) => svg(l.w, l.h, `<g ${FONT}>${pill(l.label, 0, 0, l.w)}</g>`)
export const CROSS = svg(24, 24, '<circle cx="12" cy="12" r="11" fill="#e5484d" stroke="#fff" stroke-opacity=".6"/><path d="M8 8l8 8M16 8l-8 8" stroke="#fff" stroke-width="2" stroke-linecap="round"/>')

export function discussion(s: Scene): { source: string; width: number; height: number; dock: number; spots: Spot[]; links: Link[]; shown: number; picker: Picker | null } {
  const out: string[] = []
  const spots: Spot[] = []
  const links: Link[] = []
  let picker: Picker | null = null
  let count = 0
  const addLink = (key: Link['key'], label: string, y: number) => {
    const w = 200
    links.push({ key, label, x: (W - w) / 2, y, w, h: 28 })
    out.push(pill(label, (W - w) / 2, y, w))
  }
  const pictures: { at: number; id: string; x: number; y: number; w: number; h: number }[] = []
  // L'en-tête : une plaque de verre avec la photo, le nom et l'état.
  const bio = s.bio ? wrap(s.bio, 250).slice(0, 4) : []
  const head = 88 + (bio.length ? bio.length * 18 + 2 : 0)
  out.push(`<rect x="${PAD}" y="${PAD}" width="${W - PAD * 2}" height="${head}" rx="26" fill="url(#glass)" stroke="url(#edge)"/><path d="M${PAD + 26} ${PAD + 1.5}H${W - PAD - 26}" stroke="#fff" stroke-opacity=".28" stroke-linecap="round"/>`)
  out.push(face('eux', s.photo, s.name, PAD + 46, PAD + 44, 30))
  out.push(`<circle cx="${PAD + 68}" cy="${PAD + 66}" r="7" fill="${s.online ? '#34e29b' : '#8a86a3'}" stroke="#2a1a5e" stroke-width="2.5"/>`)
  out.push(`<text x="${PAD + 90}" y="${PAD + 40}" font-size="19" font-weight="650">${esc(short(s.name, 20, 250))}</text>`)
  out.push(`<text x="${PAD + 90}" y="${PAD + 61}" font-size="12.5" fill="#fff" fill-opacity=".78">${esc(short(s.busy ? 'Claude travaille sur sa demande' : s.under, 12.5, 255))}</text>`)
  bio.forEach((line, i) => out.push(`<text x="${PAD + 90}" y="${PAD + 84 + i * 18}" font-size="13" fill-opacity=".92">${esc(line)}</text>`))
  let y = PAD + head + (s.thread ? 18 : 0)

  if (s.thread) {
    let spent = 0
    const shown: Private[] = []
    for (const line of [...s.thread].reverse()) {
      spent += esc(line.text).length + 700
      if (shown.length && (spent > BUDGET || shown.length >= 30)) break
      shown.unshift(line)
    }
    count = shown.length
    if (count < s.thread.length) {
      addLink('older', '↑ Messages plus anciens', y)
      y += 40
    }
    if (!shown.length) {
      out.push(`<text x="${W / 2}" y="${y + 52}" font-size="34" text-anchor="middle">👋</text><text x="${W / 2}" y="${y + 84}" font-size="14" text-anchor="middle" fill-opacity=".85">Écris le premier message</text>`)
      y += 112
    }
    shown.forEach((line, i) => {
      const before = shown[i - 1]
      const after = shown[i + 1]
      const joined = (a?: Private, b?: Private) => Boolean(a && b && a.mine === b.mine && b.ts - a.ts < SAME && dayOf(a.ts) === dayOf(b.ts))
      if (!before || dayOf(before.ts) !== dayOf(line.ts)) {
        const label = dayName(line.ts, s.now)
        const w = widthOf(label, 11.5) + 24
        out.push(`<rect x="${(W - w) / 2}" y="${y}" width="${w}" height="22" rx="11" fill="#fff" fill-opacity=".12"/><text x="${W / 2}" y="${y + 15}" font-size="11.5" text-anchor="middle" fill-opacity=".85">${label}</text>`)
        y += 34
      }
      const last = !joined(line, after)
      const signs = glyphs(line.text.trim())
      const big = signs.length > 0 && signs.length <= 3 && signs.every(sign => EMOJI.test(sign))
      const left = PAD + 36
      let h: number
      if (line.photo) {
        const k = Math.min(1, 220 / line.photo.w, 260 / line.photo.h)
        const w = Math.max(60, Math.round(line.photo.w * k))
        h = Math.max(60, Math.round(line.photo.h * k))
        const x = line.mine ? W - PAD - w : left
        const shape = bubble(x, y, w, h, line.mine, last)
        spots.push({ line, x, y, w, h, tail: last })
        pictures.push({ at: out.length, id: line.photo.mini, x, y, w, h })
        out.push(`<path d="${shape}" fill="url(#glass)"/><text x="${x + w / 2}" y="${y + h / 2 + 8}" font-size="22" text-anchor="middle">📷</text>`, `<path d="${shape}" fill="none" stroke="url(#edge)" stroke-width="1.5"/>`)
      } else if (line.voice) {
        h = VOICE_H
        const x = line.mine ? W - PAD - VOICE_W : left
        spots.push({ line, x, y, w: VOICE_W, h, tail: last })
        out.push(`<path d="${bubble(x, y, VOICE_W, h, line.mine, last)}" fill="url(#${line.mine ? 'mine' : 'glass'})" stroke="url(#edge)"/>${s.cards ? '' : sound('', x, y, line.voice.seconds, line.voice.wave, false)}`)
      } else if (big) {
        h = 48
        const w = Math.ceil(widthOf(line.text.trim(), 38))
        spots.push({ line, x: line.mine ? W - PAD - w : left, y, w, h, tail: last })
        out.push(`<text x="${line.mine ? W - PAD : left}" y="${y + 38}" font-size="38" text-anchor="${line.mine ? 'end' : 'start'}">${esc(line.text.trim())}</text>`)
      } else {
        const lines = wrap(line.text, TEXT_MAX)
        const w = Math.max(42, Math.min(TEXT_MAX, ...[Math.max(...lines.map(l => widthOf(l, SIZE)))]) + 28)
        h = lines.length * LINE + 18
        const x = line.mine ? W - PAD - w : left
        spots.push({ line, x, y, w, h, tail: last })
        out.push(`<path d="${bubble(x, y, w, h, line.mine, last)}" fill="url(#${line.mine ? 'mine' : 'glass'})" stroke="url(#edge)"/><path d="M${x + 16} ${y + 1.5}H${x + w - 16}" stroke="#fff" stroke-opacity="${line.mine ? '.32' : '.22'}" stroke-linecap="round"/>`)
        out.push(`<text font-size="${SIZE}">${lines.map((l, n) => `<tspan x="${x + 14}" y="${y + 24 + n * LINE}">${esc(l) || ' '}</tspan>`).join('')}</text>`)
      }
      if (last && !line.mine) out.push(face('eux', s.photo, s.name, PAD + 13, y + h - 13, 13))
      const given = [line.reactions?.theirs, line.reactions?.mine].filter((sign): sign is string => Boolean(sign))
      if (given.length) {
        const box = spots.at(-1)!
        // Une photo est posée par-dessus le dessin : la réaction passe dessous.
        const low = line.photo ? 11 : 0
        const same = given.length === 2 && given[0] === given[1]
        const w = given.length === 2 ? 46 : 30
        const x = line.mine ? box.x + 10 : Math.max(box.x + 4, box.x + box.w - 10 - w)
        out.push(`<rect x="${x}" y="${y + h - 9 + low}" width="${w}" height="23" rx="11.5" fill="#3a2a86" stroke="#fff" stroke-opacity=".45"/><text x="${x + w / 2}" y="${y + h + 7.5 + low}" font-size="13" text-anchor="middle">${same ? `${esc(given[0]!)} 2` : given.map(esc).join(' ')}</text>`)
        y += last ? low : 14 + low
      }
      if (line.id && line.id === s.picking) {
        const signs = [...REACTIONS, ...(line.reactions?.mine ? ['✕'] : [])]
        const w = signs.length * 36 + 12
        const x = line.mine ? W - PAD - w : left
        const top = y + h + (given.length ? 18 : 6)
        picker = { line, signs, x, y: top, w, h: 40 }
        out.push(`<rect x="${x}" y="${top}" width="${w}" height="40" rx="20" fill="#4a37a8" stroke="url(#edge)"/>`)
        y = top + 40 - h + 4
      }
      y += h + 4
      if (last) {
        out.push(`<text x="${line.mine ? W - PAD - 4 : left + 4}" y="${y + 11}" font-size="10.5" fill-opacity=".62" text-anchor="${line.mine ? 'end' : 'start'}">${hour(line.ts)}</text>`)
        y += 24
      }
    })
  }
  if (s.newer) {
    addLink('newer', '↓ Revenir aux derniers', Math.ceil(y))
    y = Math.ceil(y) + 40
  }
  if (s.note) {
    out.push(`<text x="${W / 2}" y="${Math.ceil(y) + 8}" font-size="11" text-anchor="middle" fill-opacity=".7">${esc(s.note)}</text>`)
    y += 10
  }
  const DOCK = s.tall ? TALL : SHORT
  // Le panneau place le bas en pourcentage entier de la hauteur : la hauteur s'y ajuste.
  const dock = Math.ceil((100 * DOCK) / (y + DOCK))
  const height = Math.ceil((y * 100) / (100 - dock))
  const top = Math.round(height - (height * dock) / 200 - DOCK / 2)
  out.push(`<rect x="${PAD}" y="${top + PAD}" width="${W - PAD * 2}" height="${DOCK - PAD * 2}" rx="26" fill="url(#glass)" stroke="url(#edge)"/><path d="M${PAD + 26} ${top + PAD + 1.5}H${W - PAD - 26}" stroke="#fff" stroke-opacity=".28" stroke-linecap="round"/>`)
  // Les photos les plus récentes d'abord, tant que le dessin reste assez léger ; les autres gardent leur 📷.
  let free = ROOM - 4_000 - s.photo.length - out.reduce((sum, part) => sum + part.length, 0)
  for (const p of [...pictures].reverse()) {
    const jpeg = s.minis?.[p.id]
    if (!jpeg || jpeg.length + 500 > free) continue
    free -= jpeg.length + 500
    const path = /d="([^"]+)"/.exec(out[p.at]!)![1]
    out[p.at] = `<clipPath id="p${p.at}"><path d="${path}"/></clipPath><image href="data:image/jpeg;base64,${jpeg}" x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" preserveAspectRatio="xMidYMid slice" clip-path="url(#p${p.at})"/>`
  }
  const picture = s.photo ? `<clipPath id="rond"><circle cx="48" cy="48" r="48"/></clipPath><image id="eux" href="data:image/jpeg;base64,${s.photo}" width="96" height="96" clip-path="url(#rond)"/>` : ''
  // Des halos de couleur sous le verre : c'est eux qu'on voit à travers les bulles.
  const glow: [number, number, number, string][] = [[330, 0.04, 210, '#8b5cff'], [40, 0.3, 200, '#e04bc8'], [380, 0.58, 220, '#2f7bff'], [60, 0.9, 210, '#7a3cff']]
  const halo = glow.map(([cx, at, r, color], i) => `<radialGradient id="h${i}"><stop stop-color="${color}" stop-opacity=".5"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>|<circle cx="${cx}" cy="${Math.round(at * height)}" r="${r}" fill="url(#h${i})"/>`.split('|'))
  const source =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${height}" viewBox="0 0 ${W} ${height}"><defs>` +
    `<linearGradient id="fond" x2=".4" y2="1"><stop stop-color="#1d1147"/><stop offset=".55" stop-color="#160d33"/><stop offset="1" stop-color="#0d1236"/></linearGradient>` +
    `<linearGradient id="glass" x2=".35" y2="1"><stop stop-color="#fff" stop-opacity=".26"/><stop offset=".5" stop-color="#fff" stop-opacity=".11"/><stop offset="1" stop-color="#fff" stop-opacity=".17"/></linearGradient>` +
    `<linearGradient id="mine" x2=".6" y2="1"><stop stop-color="#8a5cf6" stop-opacity=".92"/><stop offset="1" stop-color="#3f5fe8" stop-opacity=".88"/></linearGradient>` +
    `<linearGradient id="edge" x2=".5" y2="1"><stop stop-color="#fff" stop-opacity=".65"/><stop offset=".5" stop-color="#fff" stop-opacity=".12"/><stop offset="1" stop-color="#fff" stop-opacity=".32"/></linearGradient>` +
    `<clipPath id="cadre"><rect width="${W}" height="${height}" rx="28"/></clipPath>${halo.map(h => h[0]).join('')}${picture}</defs>` +
    `<g clip-path="url(#cadre)"><rect width="${W}" height="${height}" fill="url(#fond)"/>${halo.map(h => h[1]).join('')}<g fill="#fff" ${FONT}>${out.join('')}</g></g></svg>`
  return { source, width: W, height, dock, spots, links, shown: count, picker }
}
