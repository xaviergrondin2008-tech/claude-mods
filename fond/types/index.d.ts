export type FontName = 'normale' | 'manuscrite' | 'livre' | 'machine' | 'code' | 'simple'
export type SceneName = 'coucher' | 'nuit' | 'orage'
export type Room = { server: string; id: string; token: string }
export type ChatLine = { ts: number; text: string }

declare module 'claude-code' {
  interface PluginState {
    /** `at` : l'heure, au salon, du dernier choix appliqué ici. */
    fond: { font: FontName; scene: SceneName | null; at: number }
    // Lu seulement : l'état du plugin de partage.
    'shared-session': { mode: 'idle' | 'host' | 'guest'; room: Room | null; chat: ChatLine[] }
  }
}
