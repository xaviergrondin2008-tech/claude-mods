import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, ThemeSetArgs, ThemeTypeRule } from 'claude-code'

import type { ChatLine, FontName, SceneName } from '../types'
import { makeColors } from './make-colors.js'
import { SCENES } from './scene'

const sceneA = atom({ plugin: 'fond', key: 'scene' } as const, null as SceneName | null)

// La police choisie ici : une affaire de goût, elle ne part pas au salon.
const fontA = atom({ plugin: 'fond', key: 'font' } as const, 'normale' as FontName)
const atA = atom({ plugin: 'fond', key: 'at' } as const, 0)
const modeA = atom({ plugin: 'shared-session', key: 'mode' } as const, 'idle')
const roomA = atom({ plugin: 'shared-session', key: 'room' } as const, null)
const chatA = atom({ plugin: 'shared-session', key: 'chat' } as const, [])

// Le choix voyage dans le chat du salon : qui rejoint plus tard le reçoit aussi.
const MARK = /^\u{1F3A8} Fond : (coucher|nuit|orage|off)$/u

const ORDER: SceneName[] = ['coucher', 'nuit', 'orage']
const isScene = (name: string): name is SceneName => (ORDER as string[]).includes(name)
const ALTS: Record<SceneName, string> = {
  coucher: 'Un coucher de soleil sur une baie avec des palmiers',
  nuit: 'Une baie la nuit, sous la lune',
  orage: 'Un orage violet au-dessus d’une ville, avec des éclairs blancs',
}

const LOOKS = {
  coucher: makeColors({
    label: 'Coucher de soleil',
    only: 'dark',
    roles: { accent: '#ff7eb0', danger: '#ff6b6b', success: '#5fd39a', warning: '#ffb454', pro: '#b79bff' },
    dark: { gray: { anchors: { 'surface-0': '#170b26', 'surface-1': '#1e1030', 'surface-2': '#25153a', 'surface-3': '#2b1a42', 'text-primary': '#fbf0ff', 'text-secondary': '#ddcbe8', 'text-muted': '#bba6c9' } } },
  }),
  nuit: makeColors({
    label: 'Nuit sur la baie',
    only: 'dark',
    roles: { accent: '#7fb0ff', danger: '#ff7b7b', success: '#5fd3a4', warning: '#f0be62', pro: '#b0a4ff' },
    dark: { gray: { anchors: { 'surface-0': '#080d1e', 'surface-1': '#0e1529', 'surface-2': '#141d35', 'surface-3': '#1a2440', 'text-primary': '#f0f5ff', 'text-secondary': '#c9d5ee', 'text-muted': '#a0afcd' } } },
  }),
  orage: makeColors({
    label: 'Orage violet',
    only: 'dark',
    roles: { accent: '#b98aff', danger: '#ff7b93', success: '#6fd8ae', warning: '#f0c26a', pro: '#d3b8ff' },
    dark: { gray: { anchors: { 'surface-0': '#060609', 'surface-1': '#0d0d12', 'surface-2': '#14141a', 'surface-3': '#1b1b23', 'text-primary': '#ffffff', 'text-secondary': '#d6d5e0', 'text-muted': '#a9a8b8' } } },
  }),
}
const BUBBLES = {
  coucher: { mine: '#5a1f58', reply: '#170b26f0', tint: '#170b26' },
  nuit: { mine: '#1f3a75', reply: '#080d1ef0', tint: '#080d1e' },
  orage: { mine: '#25252ef0', reply: '#0e0e13ee', tint: '#0a0a0f' },
} as const

// Du verre fumé : un reflet en haut, un corps presque noir, un bord clair très fin.
type Hex = `#${string}`
const smoked = (top: Hex, middle: Hex, foot: Hex) =>
  ({ fill: { gradient: { angle: 165, stops: [{ at: 0, color: top }, { at: 0.45, color: middle }, { at: 1, color: foot }] } }, borderWidth: 1, shadow: { y: 4, blur: 14, color: '#00000080' } }) as const
const GLASS = {
  mine: { ...smoked('#43434ff0', '#25252ef0', '#2d2d38f0'), borderColor: '#ffffff40', radius: 20 },
  reply: { ...smoked('#23232bee', '#0e0e13ee', '#15151bee'), borderColor: '#ffffff26', radius: 20 },
  tool: { ...smoked('#1d1d24ee', '#0e0e13ee', '#121217ee'), borderColor: '#ffffff1f', radius: 12, shadow: 'none' },
} as const

function lookOf(name: SceneName): ThemeSetArgs {
  const c = BUBBLES[name]
  const g = name === 'orage' ? GLASS : null
  return {
    colors: LOOKS[name].theme,
    backdrop: { scene: name, glass: g ? { blur: 28, tint: c.tint, opacity: 0.55 } : { blur: 18, tint: c.tint, opacity: 0.7 } },
    style: {
      UserMessage: { backgroundColor: c.mine, color: '#ffffff', radius: 16, paddingX: 14, paddingY: 10, ...g?.mine },
      AssistantMessage: { backgroundColor: c.reply, radius: 16, paddingX: 16, paddingY: 12, ...g?.reply },
      ToolUse: { backgroundColor: c.reply, radius: 10, paddingX: 10, paddingY: 4, ...g?.tool },
    },
  }
}

const FONTS = {
  normale: null,
  manuscrite: { fontFamily: ['cursive'], fontSize: 17, lineHeight: 26 },
  livre: { fontFamily: ['serif'], fontSize: 16, lineHeight: 25 },
  machine: { fontFamily: ['mono'], fontSize: 14, lineHeight: 23 },
  code: { fontFamily: ['code'], fontSize: 14, lineHeight: 23 },
  simple: { fontFamily: ['sans'], fontSize: 15, lineHeight: 24 },
} as const satisfies Record<FontName, ThemeTypeRule | null>
const FONT_ORDER = Object.keys(FONTS) as FontName[]
const isFont = (name: unknown): name is FontName => (FONT_ORDER as unknown[]).includes(name)

// Le fond et la police ne font qu'un seul thème : ils se posent ensemble.
async function wear($: EngineInterface, name: SceneName | null) {
  const font = FONTS[await read($, fontA)]
  const look = name ? lookOf(name) : null
  if (!look && !font) {
    await $.theme.clear()
    return { isDrawn: true as const }
  }
  if (!font) return $.theme.set(look!)
  const { fontFamily } = font
  return $.theme.set({ ...look, style: { ...look?.style, Text: font, Heading: { fontFamily }, ToolUse: { ...look?.style?.ToolUse, fontFamily } } })
}

function lastChoice(chat: readonly ChatLine[]): { at: number; scene: SceneName | null } | null {
  for (const line of [...chat].reverse()) {
    const found = MARK.exec(line.text)?.[1]
    if (found) return { at: line.ts, scene: found === 'off' ? null : (found as SceneName) }
  }
  return null
}

// Le dernier choix du salon, de qui que ce soit, s'applique ici une fois.
async function follow($: EngineInterface, chat: readonly ChatLine[]) {
  const choice = lastChoice(chat)
  if (!choice || choice.at <= (await read($, atA))) return
  const now = await read($, sceneA)
  await update($, atA, () => choice.at)
  if (choice.scene === now) return
  await update($, sceneA, () => choice.scene)
  await wear($, choice.scene)
}

// Dit le choix au salon ; faux quand la session n'est pas partagée.
async function tell($: EngineInterface, choice: SceneName | 'off'): Promise<boolean> {
  const room = await read($, roomA)
  if (!room || !/^https:\/\//.test(room.server)) return false
  const res = await $.http.fetch(`${room.server}/api/rooms/${room.id}/events`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${room.token}` },
    body: JSON.stringify({ events: [{ type: 'chat', body: { text: `\u{1F3A8} Fond : ${choice}` } }] }),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return true
}

async function told($: EngineInterface, choice: SceneName | 'off'): Promise<string> {
  try {
    return (await tell($, choice)) ? ' Envoyé aussi aux autres.' : ''
  } catch {
    return ' Les autres ne l’ont pas reçu : réessaie.'
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    await $.command.register({ name: 'fond', description: 'Fond d’écran : /fond coucher, /fond nuit, /fond orage, /fond off' })
    await $.command.register({ name: 'police', description: 'Police du chat : /police pour essayer la suivante, ou /police manuscrite, livre, machine, code, simple, normale' })
    const font = await $.store.get('font')
    if (isFont(font)) await update($, fontA, () => font)
    const kept = await read($, sceneA)
    if (kept || (await read($, fontA)) !== 'normale') await wear($, kept)
    const chat = await read($, chatA)
    await follow($, chat)
    // Un fond choisi avant la synchronisation : l'hôte le dit au salon.
    if (kept && !lastChoice(chat) && (await read($, modeA)) === 'host') await told($, kept)
    return started
  })

  on('state.set', { plugin: 'shared-session', key: 'chat' }, async ($, e, next) => {
    const set = await next(e)
    $.clock.after(0, () => void read($, chatA).then(chat => follow($, chat)).catch(error => $.ui.log(`fond: ${String(error)}`, { to: 'debug' })))
    return set
  })

  on('command.run', { command: 'fond' }, async ($, e) => {
    const asked = e.args.trim().toLowerCase()
    if (asked === 'off') {
      await update($, sceneA, () => null)
      await wear($, null)
      return { text: `Fond retiré.${await told($, 'off')}` }
    }
    const now = await read($, sceneA)
    const name: SceneName | null = isScene(asked) ? asked : asked === '' ? (ORDER[(ORDER.indexOf(now as SceneName) + 1) % ORDER.length] ?? 'coucher') : null
    if (!name) return { text: 'Choix possibles : /fond coucher, /fond nuit, /fond orage, /fond off' }
    await update($, sceneA, () => name)
    const set = await wear($, name)
    const sent = await told($, name)
    return { text: (set.isDrawn ? `Fond « ${name} » activé. /fond off pour l’enlever.` : `Fond non affiché : ${set.reason}`) + sent }
  })

  on('command.run', { command: 'police' }, async ($, e) => {
    const asked = e.args.trim().toLowerCase()
    const now = await read($, fontA)
    const name = asked === '' ? FONT_ORDER[(FONT_ORDER.indexOf(now) + 1) % FONT_ORDER.length] : asked === 'off' ? 'normale' : asked
    if (!isFont(name)) return { text: `Choix possibles : ${FONT_ORDER.map(f => `/police ${f}`).join(', ')}` }
    await update($, fontA, () => name)
    await $.store.set('font', name)
    const set = await wear($, await read($, sceneA))
    return { text: set.isDrawn ? `Police « ${name} ». Tape /police pour essayer la suivante.` : `Police non affichée : ${set.reason}` }
  })

  on('ui.render', { component: 'Backdrop' }, ($, e, next) => {
    if (e.surface !== 'desktop' && e.surface !== 'mobile') return next(e)
    const scene = e.props.scene
    if (!isScene(scene)) return next(e)
    const { Svg } = $.ui.resolve(e)
    return <Svg source={SCENES[scene]} alt={ALTS[scene]} />
  })
}
