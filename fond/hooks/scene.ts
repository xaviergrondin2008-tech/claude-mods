import type { SceneName } from '../types'
import { STORM } from './storm'

type Bay = Exclude<SceneName, 'orage'>

type Palette = { sky: string[]; sun: string[]; far: string; near: string; sea: string[]; glow: string; stars: number }

const PALETTES: Record<Bay, Palette> = {
  coucher: { sky: ['#1a0b33', '#4a1458', '#b52d6f', '#ff8a5c'], sun: ['#ffe08a', '#ff5f8f'], far: '#5c1c5e', near: '#1d0a2e', sea: ['#7a2468', '#160825'], glow: '#ffb38a', stars: 26 },
  nuit: { sky: ['#050816', '#0b1430', '#152550', '#27407a'], sun: ['#f4f7ff', '#b9c9f2'], far: '#121d42', near: '#060a1c', sea: ['#1a2c5c', '#050816'], glow: '#9fc0ff', stars: 60 },
}

// Toujours le même tirage : la scène ne change pas d'un dessin à l'autre.
function draw(seed: number) {
  let n = seed
  return () => (n = (n * 16807) % 2147483647) / 2147483647
}

function skyline(seed: number, top: number, spread: number, fill: string, lights: string | null): string {
  const next = draw(seed)
  let d = 'M0 640'
  let windows = ''
  for (let x = 0; x < 1600; ) {
    const w = Math.round(36 + next() * 56)
    const y = Math.round(top + next() * spread)
    d += `V${y}H${x + w}`
    if (lights) for (let i = 0; i < 5; i++) windows += `M${Math.round(x + 6 + next() * (w - 14))} ${Math.round(y + 10 + next() * (620 - y - 14))}h4v6h-4z`
    x += w
  }
  return `<path d="${d}V640Z" fill="${fill}"/>${lights ? `<path d="${windows}" fill="${lights}" opacity="0.55"/>` : ''}`
}

function palm(x: number, y: number, size: number, fill: string, cls: string): string {
  const leaf = 'M0 0C30 -46 92 -50 128 -8C92 -26 46 -22 0 0Z'
  const leaves = [-8, 28, 62, 172, 208, 240, 275].map(a => `<path d="${leaf}" transform="rotate(${a})${a > 90 && a < 260 ? ' scale(1 -1)' : ''}"/>`).join('')
  return `<g transform="translate(${x} ${y}) scale(${size})" fill="${fill}"><path d="M-9 420C-2 270 -22 130 -4 0H7C-6 130 18 270 13 420Z"/><g class="${cls}">${leaves}</g></g>`
}

function build(name: Bay): string {
  const p = PALETTES[name]
  const next = draw(77)
  let stars = ''
  for (let i = 0; i < p.stars; i++)
    stars += `<circle cx="${Math.round(next() * 1600)}" cy="${Math.round(next() * 330)}" r="${(0.8 + next() * 1.4).toFixed(1)}"${i % 4 === 0 ? ' class="t"' : ''}/>`
  const moon = name === 'nuit'
  const cy = moon ? 210 : 470
  const r = moon ? 70 : 190
  const bands = moon ? '' : [0, 1, 2, 3, 4].map(i => {
    const y = 440 + i * 34
    const half = Math.floor(Math.sqrt(r * r - (y - cy) ** 2)) - 2
    return `<rect x="${800 - half}" y="${y}" width="${half * 2}" height="${5 + i * 3}" fill="#c43a72" opacity="0.8"/>`
  }).join('')
  let waves = ''
  for (let i = 0; i < 16; i++) {
    const w = Math.round(70 + next() * 260)
    waves += `<rect x="${Math.round(800 - w / 2 + (next() - 0.5) * 220)}" y="${656 + i * 15}" width="${w}" height="3" rx="1.5"${i % 3 === 0 ? ' class="w"' : ''}/>`
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1">${p.sky
    .map((c, i) => `<stop offset="${[0, 0.4, 0.75, 1][i]}" stop-color="${c}"/>`)
    .join('')}</linearGradient><linearGradient id="u" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.sun[0]}"/><stop offset="1" stop-color="${p.sun[1]}"/></linearGradient><linearGradient id="e" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.sea[0]}"/><stop offset="1" stop-color="${p.sea[1]}"/></linearGradient><radialGradient id="g"><stop offset="0" stop-color="${p.glow}" stop-opacity="0.55"/><stop offset="1" stop-color="${p.glow}" stop-opacity="0"/></radialGradient></defs><style>.t{animation:t 7s ease-in-out infinite alternate}.w{animation:w 14s ease-in-out infinite alternate}.a{animation:a 11s ease-in-out infinite alternate}@keyframes t{to{opacity:.35}}@keyframes w{to{transform:translateX(26px)}}@keyframes a{to{transform:rotate(2.5deg)}}</style><rect width="1600" height="640" fill="url(#s)"/><g fill="#ffffff" opacity="0.8">${stars}</g><circle cx="800" cy="${cy}" r="${r * 2.1}" fill="url(#g)"/><circle cx="800" cy="${cy}" r="${r}" fill="url(#u)"/>${bands}${skyline(11, 500, 90, p.far, null)}${skyline(29, 545, 70, p.near, p.glow)}<rect y="638" width="1600" height="262" fill="url(#e)"/><g fill="${p.glow}" opacity="0.5">${waves}</g>${palm(150, 470, 1.15, p.near, 'a')}${palm(300, 600, 0.8, p.near, 'a')}${palm(1470, 490, 1.1, p.near, 'a')}</svg>`
}

export const SCENES: Record<SceneName, string> = { coucher: build('coucher'), nuit: build('nuit'), orage: STORM }
