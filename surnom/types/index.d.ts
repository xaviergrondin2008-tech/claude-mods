/** Nom affiché par le partage → surnom choisi ici. */
export type Names = Record<string, string>

declare module 'claude-code' {
  interface PluginState {
    surnom: { names: Names }
  }
}
