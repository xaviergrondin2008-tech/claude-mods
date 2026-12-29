import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Phase } from '../types'

const phaseA = atom({ plugin: 'vocal', key: 'phase' } as const, 'idle' as Phase)
const playingA = atom({ plugin: 'vocal', key: 'playing' } as const, null as string | null)
// L'heure, au salon, du dernier vocal déjà mis dans la conversation.
const seenA = atom({ plugin: 'vocal', key: 'seen' } as const, 0)
const roomA = atom({ plugin: 'shared-session', key: 'room' } as const, null)
const chatA = atom({ plugin: 'shared-session', key: 'chat' } as const, [])

const MAX_SECONDS = 120
const MARK = /^🎤 Vocal (\d{1,3}) s · vocal:([0-9a-f]{64})$/u
// La ligne d'un vocal dans la conversation : son texte porte tout ce qu'il faut pour l'écouter.
const ROW = 'message-vocal'
const LINE = /^(?:\u{1F3A4} )?(.{1,60}) · (\d{1,3}) s · vocal:([0-9a-f]{64})$/u
const PS = ['powershell.exe', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File']

type $ = EngineInterface
type Take = { wav: string; stop: string; cancelled: boolean }

let take: Take | null = null

const slash = (path: string) => path.replace(/\\/g, '/')
const quoted = (value: string) => `"${value.replace(/[\r\n]/g, ' ').replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
const platform = async ($: $) => (await $.session.info()).platform
const folder = async ($: $) => slash((await $.process.hookEnv()).CLAUDE_PLUGIN_DATA ?? '')

// Le jeton du salon passe par l'entrée standard, jamais par les arguments.
async function curl($: $, path: string, lines: string[]) {
  const room = await read($, roomA)
  if (!room) throw new Error('la session n’est plus partagée')
  if (!/^https:\/\//.test(room.server)) throw new Error('serveur de partage non sécurisé')
  const config = [
    `url = ${quoted(`${room.server}/api/rooms/${room.id}/${path}`)}`,
    `header = ${quoted(`Authorization: Bearer ${room.token}`)}`,
    'silent',
    'fail',
    'globoff',
    'max-time = 60',
    ...lines,
  ].join('\n')
  const ran = await $.process.run(['curl', '-K', '-'], { stdin: `${config}\n`, timeoutMs: 70_000 })
  if (ran.exitCode !== 0) throw new Error(`échange avec le serveur impossible (curl ${ran.exitCode})`)
  return ran.stdout
}

async function remove($: $, ...paths: string[]) {
  const windows = (await platform($)) === 'windows'
  const list = paths.map(p => (windows ? `'${p.replace(/'/g, "''")}'` : p))
  const argv = windows
    ? ['powershell.exe', '-NoProfile', '-Command', `Remove-Item -Force -ErrorAction SilentlyContinue -LiteralPath ${list.join(',')}`]
    : ['rm', '-f', '--', ...list]
  await $.process.run(argv).catch(() => {})
}

async function record($: $): Promise<string | null> {
  if (!(await read($, roomA))) return 'Partage ou rejoins d’abord une session.'
  if (take || (await read($, phaseA)) !== 'idle') return 'Un vocal est déjà en cours.'
  const os = await platform($)
  if (os !== 'windows' && os !== 'linux') return 'L’enregistrement marche sur Windows et Linux pour l’instant.'
  const base = `${await folder($)}/vocal-${await $.clock.now()}`
  const mine: Take = { wav: `${base}.wav`, stop: `${base}.stop`, cancelled: false }
  take = mine
  await update($, phaseA, () => 'starting' as Phase)
  void (async () => {
    try {
      const argv =
        os === 'windows'
          ? [...PS, `${$.plugin.root}/scripts/rec.ps1`, '-Out', mine.wav, '-Stop', mine.stop, '-Max', String(MAX_SECONDS)]
          : ['/bin/sh', `${$.plugin.root}/scripts/rec.sh`, mine.wav, mine.stop, String(MAX_SECONDS)]
      let out = ''
      let err = ''
      const child = $.process.spawn({ argv })
      for await (const { stream, text } of child) {
        if (stream === 'stderr') err += text
        else out += text
        if (/^REC/m.test(out) && (await read($, phaseA)) === 'starting') await update($, phaseA, () => 'recording' as Phase)
      }
      const seconds = Number(/^DONE (\d+)/m.exec(out)?.[1] ?? 0)
      if (mine.cancelled) return
      if (!seconds) throw new Error(err.trim().split('\n')[0]?.slice(0, 120) || 'le micro n’a pas démarré')
      // À la limite de durée, personne n'a appuyé sur Envoyer : on n'envoie pas.
      if ((await read($, phaseA)) !== 'sending') {
        $.ui.toast(`Vocal arrêté à ${MAX_SECONDS} s, non envoyé.`)
        return
      }
      const answer = await curl($, 'files', [
        'request = "POST"',
        `header = ${quoted('x-file-name: vocal.wav')}`,
        `header = ${quoted('content-type: audio/wav')}`,
        `data-binary = ${quoted(`@${mine.wav}`)}`,
      ])
      const id = String((JSON.parse(answer) as { id?: unknown }).id ?? '')
      if (!/^[0-9a-f]{64}$/.test(id)) throw new Error('réponse inattendue du serveur')
      const body = JSON.stringify({ events: [{ type: 'chat', body: { text: `🎤 Vocal ${seconds} s · vocal:${id}` } }] })
      await curl($, 'events', ['request = "POST"', `header = ${quoted('content-type: application/json')}`, `data-binary = ${quoted(body)}`])
      $.ui.toast('Vocal envoyé 🎤')
    } catch (error) {
      $.ui.toast(`Vocal non envoyé : ${String((error as Error)?.message ?? error)}`)
    } finally {
      if (take === mine) take = null
      await remove($, mine.wav, mine.stop)
      await update($, phaseA, () => 'idle' as Phase)
    }
  })()
  return null
}

async function finish($: $, send: boolean) {
  const mine = take
  if (!mine || (await read($, phaseA)) !== 'recording') return
  mine.cancelled = !send
  await update($, phaseA, () => 'sending' as Phase)
  await $.fs.write(mine.stop, 'stop')
}

async function listen($: $, id: string) {
  if (!/^[0-9a-f]{64}$/.test(id) || (await read($, playingA))) return
  await update($, playingA, () => id)
  const file = `${await folder($)}/recu-${id.slice(0, 16)}.wav`
  try {
    await curl($, `files/${id}`, [`output = ${quoted(file)}`, 'max-filesize = 10485760'])
    const os = await platform($)
    const argv = os === 'windows' ? [...PS, `${$.plugin.root}/scripts/play.ps1`, '-File', file] : [os === 'macos' ? 'afplay' : 'aplay', file]
    const ran = await $.process.run(argv, { timeoutMs: (MAX_SECONDS + 30) * 1000 })
    if (ran.exitCode !== 0) throw new Error('le son n’a pas pu être lu')
  } catch (error) {
    $.ui.toast(`Écoute impossible : ${String((error as Error)?.message ?? error)}`)
  } finally {
    await remove($, file)
    await update($, playingA, () => null)
  }
}

// Les vocaux arrivés depuis la dernière fois, les siens compris, chacun à sa
// place dans la conversation. L'un après l'autre, dans l'ordre du salon.
let placing: Promise<void> = Promise.resolve()
function place($: $) {
  placing = placing
    .then(async () => {
      const room = await read($, roomA)
      for (const line of await read($, chatA)) {
        const found = MARK.exec(line.text)
        if (!found || line.ts <= (await read($, seenA))) continue
        await update($, seenA, () => line.ts, { lasts: 'transcript' })
        const who = line.seat === room?.seat ? 'Toi' : line.who.replace(/[\r\n·]/g, ' ').trim().slice(0, 40) || 'Quelqu’un'
        await $.command.run({ command: ROW, args: `${who} · ${found[1]} s · vocal:${found[2]}` })
      }
    })
    .catch(error => $.ui.toast(`Vocal non affiché : ${String((error as Error)?.message ?? error)}`))
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
// Un dessin d'onde propre à chaque vocal, tiré de son identifiant.
const wave = (id: string) => [...id.slice(0, 24)].map(c => '▁▂▃▄▅▆▇█'[parseInt(c, 16) >> 1]).join('')

// Un clic doit répondre en moins de 10 s : le travail part d'un minuteur à lui.
function later($: $, work: () => Promise<unknown>) {
  $.clock.after(0, () => void work().catch(error => $.ui.toast(`Vocal : ${String((error as Error)?.message ?? error)}`)))
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    // Un rechargement a tué l'enregistrement en cours, s'il y en avait un.
    await update($, phaseA, () => 'idle' as Phase)
    await update($, playingA, () => null)
    await $.command.register({ name: 'vocal', description: 'Enregistrer un message vocal, puis l’envoyer' })
    await $.command.register({ name: ROW, description: 'Affiche un vocal reçu', isHidden: true, immediate: true })
    $.clock.after(0, () => place($))
    return started
  })

  on('command.run', { command: 'vocal' }, async $ => {
    if ((await read($, phaseA)) === 'recording') {
      await finish($, true)
      return { text: 'Envoi du vocal…' }
    }
    return { text: (await record($)) ?? 'Micro ouvert. Appuie sur Envoyer, ou retape /vocal, pour envoyer.' }
  })

  on('state.set', { plugin: 'shared-session', key: 'chat' }, async ($, e, next) => {
    const set = await next(e)
    $.clock.after(0, () => place($))
    return set
  })

  on('command.run', { command: 'message-vocal' }, ($, e) => ({ text: `\u{1F3A4} ${e.args}`, isTextDisplayOnly: true }))

  // L'écho de la commande n'apprend rien : la ligne du vocal suffit.
  on('ui.render', { component: 'UserMessage' }, ($, e, next) => {
    if (!/^\/(vocal:)?message-vocal /.test(e.props.text)) return next(e)
    const { Box } = $.ui.resolve(e)
    return <Box />
  })

  on('ui.render', { component: 'CommandOutput', props: { command: ['message-vocal', 'vocal:message-vocal'] } }, async ($, e, next) => {
    // Un module ne répond pas à la commande qu’il lance lui-même : la ligne se lit dans les arguments.
    const found = LINE.exec(e.props.args.trim()) ?? LINE.exec(e.props.text.trim())
    if (!found) return next(e)
    const [, who, seconds, id] = found as unknown as [string, string, string, string]
    const playing = (await read($, playingA)) === id
    const { Box, Button, Text } = $.ui.resolve(e)
    return (
      <Box gap="sm" alignItems="center">
        <Button key="play" label={playing ? '♪' : '▶'} onPress={() => later($, () => listen($, id))} />
        <Text bold>{`\u{1F3A4} ${who}`}</Text>
        <Text color={playing ? 'success' : 'claude'}>{wave(id)}</Text>
        <Text dimColor>{clock(Number(seconds))}</Text>
      </Box>
    )
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const room = await read($, roomA)
    if (!room) return next(e)
    const phase = await read($, phaseA)
    const { Box, Button, Text } = $.ui.resolve(e)
    return (
      <Box gap="sm" flexWrap="wrap">
        {phase === 'idle' && (
          <Button
            key="rec"
            label="🎤 Vocal"
            onPress={() => later($, async () => {
              const why = await record($)
              if (why) $.ui.toast(why)
            })}
          />
        )}
        {phase === 'starting' && <Text dimColor>Ouverture du micro…</Text>}
        {phase === 'recording' && <Text color="error">● Enregistrement</Text>}
        {phase === 'recording' && <Button key="send" label="Envoyer" onPress={() => later($, () => finish($, true))} />}
        {phase === 'recording' && <Button key="cancel" label="Annuler" onPress={() => later($, () => finish($, false))} />}
        {phase === 'sending' && <Text dimColor>Un instant…</Text>}
      </Box>
    )
  })
}
