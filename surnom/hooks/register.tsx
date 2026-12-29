import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Names } from '../types'

const namesA = atom({ plugin: 'surnom', key: 'names' } as const, {} as Names)
const KEY = 'names'
const clean = (text: string) => text.replace(/[\r\n\u0000-\u001f]/g, ' ').trim().slice(0, 40)

// « nom surnom », ou « nom = surnom » quand le nom contient des espaces.
function parse(args: string): [string, string] | null {
  const found = args.includes('=') ? /^([^=]+)=(.+)$/.exec(args) : /^(\S+)\s+(.+)$/.exec(args.trim())
  const name = clean(found?.[1] ?? '')
  const nick = clean(found?.[2] ?? '')
  return name && nick ? [name, nick] : null
}

// Seulement un nom seul, ou « nom's … » : jamais un mot au milieu d'une phrase.
function swap(text: string, names: Names): string {
  const found = /^(\s*(?:\u{1F3A4} )?)(.*?)('s .*|\s*)$/su.exec(text)
  const name = found?.[2] ?? ''
  return found && Object.hasOwn(names, name) ? found[1] + names[name] + found[3] : text
}

// Le même dessin, les noms remplacés ; ce qui ne change pas reste tel quel.
function rename(node: any, names: Names, inText = false): any {
  if (typeof node === 'string') return inText ? swap(node, names) : node
  if (Array.isArray(node)) {
    const next = node.map(child => rename(child, names, inText))
    return next.some((child, i) => child !== node[i]) ? next : node
  }
  if (!node || typeof node !== 'object' || (node.type !== 'Box' && node.type !== 'Text') || node.children === undefined) return node
  const children = rename(node.children, names, node.type === 'Text')
  return children === node.children ? node : { ...node, children }
}

async function save($: EngineInterface, names: Names) {
  await $.store.set(KEY, names)
  await update($, namesA, () => names)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    await $.command.register({ name: 'surnom', description: 'Donner un surnom à quelqu’un, sur ton écran seulement', argumentHint: '<nom affiché> <surnom | off>', immediate: true })
    const kept = (await $.store.get(KEY)) as Names | undefined
    if (kept) await update($, namesA, () => kept)
    return started
  })

  on('command.run', { command: 'surnom' }, async ($, e) => {
    const names = await read($, namesA)
    if (!e.args.trim()) {
      const list = Object.entries(names).map(([name, nick]) => `${name} → ${nick}`)
      return { text: list.length ? list.join('\n') : 'Aucun surnom. Exemple : /surnom teammate Alex' }
    }
    const asked = parse(e.args)
    if (!asked) return { text: 'Écris le nom affiché puis le surnom. Exemple : /surnom teammate Alex' }
    const [name, nick] = asked
    const { [name]: _old, ...rest } = names
    if (nick.toLowerCase() === 'off') {
      await save($, rest)
      return { text: `${name} retrouve son nom.` }
    }
    await save($, { ...rest, [name]: nick })
    return { text: `${name} s’affiche maintenant « ${nick} », sur ton écran seulement.` }
  })

  on('ui.render', { component: ['UserMessage', 'AssistantMessage', 'TurnDuration', 'CommandOutput'] }, async ($, e, next) => {
    const names = await read($, namesA)
    return rename(await next(e), names)
  })

  on('ui.render', { component: 'Pane', requestId: 'shared-room' }, async ($, e, next) => {
    const names = await read($, namesA)
    return rename(await next(e), names)
  })
}
