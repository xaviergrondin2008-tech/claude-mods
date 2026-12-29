# claude-mods

Deux modules pour les sessions Claude Code partagées avec le plugin [shared-session](https://github.com/Paradigm-Study/claude-share).

- **vocal** : messages vocaux (`/vocal`). Enregistrement sur Windows et Linux, écoute aussi sur macOS.
- **fond** : fond animé, le même pour tout le monde (`/fond coucher`, `/fond nuit`, `/fond off`).

## Installer

Dans un terminal :

```
claude plugin install vocal --marketplace xaviergrondin2008-tech/claude-mods
claude plugin install fond --marketplace xaviergrondin2008-tech/claude-mods
```

Puis ouvrir une nouvelle session Claude Code. Chaque personne installe les modules de son côté.

Les vocaux passent par le serveur de partage de la session et y restent jusqu'à 24 h après la fin du partage.
