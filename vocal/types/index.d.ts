export type Phase = 'idle' | 'starting' | 'recording' | 'sending'

export type Room = { server: string; id: string; token: string; seat: string }
export type ChatLine = { ts: number; who: string; seat: string; text: string }

declare module 'claude-code' {
  interface PluginState {
    vocal: { phase: Phase; playing: string | null; seen: number }
    // Lu seulement : l'état du plugin de partage.
    'shared-session': { room: Room | null; chat: ChatLine[] }
  }
}
