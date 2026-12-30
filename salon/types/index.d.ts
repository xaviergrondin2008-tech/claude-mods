export type Room = { server: string; id: string; token: string; seat: string; seq?: number }
/** Un ancien message de la conversation ; `who` vide : Claude. */
export type PastLine = { seq: number; ts: number; who: string; text: string }
/** Une page de la conversation, relue au salon ; `from` : ce qui précède reste à lire. */
export type Past = { phase: 'loading' | 'ready' | 'failed'; lines: PastLine[]; from: number; latest: boolean }
export type ChatLine = { ts: number; who: string; seat: string; text: string }
export type Person = { id: string; name: string; seats?: string[]; role?: 'host' | 'guest'; online?: boolean }
/** Nom affiché par le partage → sa photo : l'id du fichier au salon et l'image (JPEG, base64). */
export type Photos = Record<string, { id: string; jpeg: string }>
/** Un message privé, déchiffré, gardé dans cette session seulement. */
export type Private = { mine: boolean; text: string; ts: number; photo?: PrivatePhoto; voice?: PrivateVoice; id?: string; reactions?: Reactions }
/** Une réaction par personne au plus : la mienne, la sienne. */
export type Reactions = { mine?: string; theirs?: string }
/** Un vocal privé : la clé publique de l'autre, le fichier chiffré au salon, sa durée, 28 niveaux de 0 à 9. */
export type PrivateVoice = { peer: string; file: string; seconds: number; wave: string }
/** Le micro du panneau : pour qui il est ouvert, et le nom de base de ses fichiers. */
export type Mic = { phase: 'starting' | 'recording' | 'sending'; to: string; base: string }
/** La photo ouverte en grand ; `jpeg` est la miniature, puis la vraie. */
export type View = { line: Private; jpeg: string; w: number; h: number; sharp: boolean }
/** Une photo privée : la clé publique de l'autre, les fichiers chiffrés au salon, la taille de la miniature. */
export type PrivatePhoto = { peer: string; mini: string; full: string; w: number; h: number }
/** Où se joue et se télécharge le projet : lu en ligne, vide tant que rien n'est prêt. */
export type Project = { play: string; zip: string; version: string }
/** Le dernier message du salon déjà affiché ici. */
export type Seen = { room: string; ts: number }

declare module 'claude-code' {
  interface PluginState {
    /** `told` : le salon qui a déjà reçu ma photo. */
    salon: { past: Past | null; taken: string[]; project: Project; seen: Seen | null; photos: Photos; told: string; bios: Record<string, string>; profile: string; keys: Record<string, string>; threads: Record<string, Private[]>; back: number; picking: string; asText: boolean; minis: Record<string, string>; erase: boolean; view: View | null; mic: Mic | null; hearing: { id: string; on: boolean } | null; emoji: boolean }
    // Lus seulement : l'état du plugin de partage et les surnoms choisis ici.
    'shared-session': { mode: string; room: Room | null; people: Person[]; chat: ChatLine[]; working: { by: string } | null; policy: { approvals: string }; trusted: { seat: string }[] }
    surnom: { names: Record<string, string> }
  }
}
