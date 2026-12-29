// L'orage : ciel noir et violet, éclairs blancs sur les côtés, pluie et ville.
function draw(seed: number) {
  let n = seed
  return () => (n = (n * 16807) % 2147483647) / 2147483647
}

function bolt(seed: number, x: number, y: number, end: number, lean: number): { trunk: string; arms: string } {
  const next = draw(seed)
  let trunk = `M${x} ${y}`
  let arms = ''
  while (y < end) {
    y += 22 + next() * 34
    x += (next() - 0.5) * 62 + lean
    trunk += `L${Math.round(x)} ${Math.round(y)}`
    if (next() > 0.62) {
      const side = next() > 0.5 ? 1 : -1
      let ax = x
      let ay = y
      arms += `M${Math.round(ax)} ${Math.round(ay)}`
      for (let i = 0; i < 4; i++) {
        ax += side * (14 + next() * 26)
        ay += 14 + next() * 26
        arms += `L${Math.round(ax)} ${Math.round(ay)}`
      }
    }
  }
  return { trunk, arms }
}

function strike(cls: string, seed: number, x: number, y: number, end: number, lean: number): string {
  const { trunk, arms } = bolt(seed, x, y, end, lean)
  const line = (d: string, color: string, width: number, opacity: number) => `<path d="${d}" stroke="${color}" stroke-width="${width}" opacity="${opacity}"/>`
  return `<g class="${cls}" opacity="0.85" fill="none" stroke-linejoin="round" stroke-linecap="round"><ellipse cx="${x}" cy="150" rx="420" ry="300" fill="url(#h)"/>${line(trunk, '#7a2cff', 26, 0.16)}${line(trunk, '#9a5cff', 13, 0.35)}${line(arms, '#9a5cff', 6, 0.4)}${line(arms, '#efe4ff', 1.8, 0.95)}${line(trunk, '#ffffff', 4, 1)}</g>`
}

function clouds(seed: number, y: number, fill: string, cls: string): string {
  const next = draw(seed)
  let puffs = ''
  for (let x = -160; x < 1800; x += 74 + next() * 50) puffs += `<ellipse cx="${Math.round(x)}" cy="${Math.round(y + (next() - 0.5) * 50)}" rx="${Math.round(100 + next() * 90)}" ry="${Math.round(42 + next() * 38)}"/>`
  return `<g class="${cls}" fill="${fill}"><rect x="-200" y="-60" width="2000" height="${y + 60}"/>${puffs}</g>`
}

function city(seed: number, top: number, spread: number, fill: string, lights: boolean): string {
  const next = draw(seed)
  let d = 'M0 900'
  let windows = ''
  for (let x = 0; x < 1600; ) {
    const w = Math.round(44 + next() * 62)
    const y = Math.round(top + next() * spread)
    d += `V${y}H${x + w}`
    if (lights) for (let i = 0; i < 4; i++) windows += `M${Math.round(x + 7 + next() * (w - 16))} ${Math.round(y + 14 + next() * (880 - y - 20))}h5v7h-5z`
    x += w
  }
  return `<path d="${d}V900Z" fill="${fill}"/>${lights ? `<path d="${windows}" fill="#b98aff" opacity="0.6"/>` : ''}`
}

function rain(): string {
  const next = draw(41)
  let d = ''
  for (let i = 0; i < 110; i++) {
    const x = Math.round(next() * 1700)
    const y = Math.round(next() * 900)
    const l = 16 + Math.round(next() * 18)
    // Deux fois, l'une au-dessus de l'autre : la pluie tombe sans saut.
    d += `M${x} ${y}l-5 ${l}M${x} ${y - 900}l-5 ${l}`
  }
  return `<path class="r" d="${d}" stroke="#cbb2ff" stroke-width="1.4" opacity="0.3" fill="none"/>`
}

const STYLE = `.a,.b,.c{animation:z 11s linear infinite}.b{animation-duration:17s;animation-delay:-6s}.c{animation-duration:23s;animation-delay:-13s}.d{animation:k 90s ease-in-out infinite alternate}.e{animation:k 60s ease-in-out infinite alternate-reverse}.r{animation:f 1.6s linear infinite}@keyframes z{0%,60%{opacity:0}62%{opacity:1}68%{opacity:0.55}72%{opacity:0.9}86%,100%{opacity:0}}@keyframes k{from{transform:translateX(-60px)}to{transform:translateX(60px)}}@keyframes f{to{transform:translateY(900px)}}`

export const STORM = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#050208"/><stop offset="0.45" stop-color="#1a0a35"/><stop offset="0.8" stop-color="#43177d"/><stop offset="1" stop-color="#6a2bb8"/></linearGradient><radialGradient id="h"><stop offset="0" stop-color="#b98aff" stop-opacity="0.6"/><stop offset="1" stop-color="#7a2cff" stop-opacity="0"/></radialGradient></defs><style>${STYLE}</style><rect width="1600" height="900" fill="url(#s)"/>${strike('b', 23, 1090, 120, 600, 1)}${clouds(9, 120, '#1c0d33', 'd')}${strike('a', 7, 270, 130, 680, 3)}${strike('c', 58, 1390, 110, 660, -4)}${clouds(31, 58, '#0a0512', 'e')}${city(12, 610, 130, '#1d0d38', false)}${city(5, 690, 130, '#07030d', true)}${rain()}</svg>`
