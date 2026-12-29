export type Room = { server: string; id: string; token: string; seat: string }
export type ChatLine = { ts: number; who: string; seat: string; text: string }
export type Person = { id: string; name: string; seats?: string[] }
/** Le dernier message du salon déjà affiché ici. */
export type Seen = { room: string; ts: number }

declare module 'claude-code' {
  interface PluginState {
    salon: { seen: Seen | null }
    // Lus seulement : l'état du plugin de partage et les surnoms choisis ici.
    'shared-session': { room: Room | null; people: Person[]; chat: ChatLine[] }
    surnom: { names: Record<string, string> }
  }
}
