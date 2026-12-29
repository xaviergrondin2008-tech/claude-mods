# Vocal

Ajoute des messages vocaux à une session Claude Code partagée avec le plugin `shared-session`.

- **🎤 Vocal** au-dessus du message (ou `/vocal`) ouvre le micro, puis **Envoyer** ou **Annuler**. Deux minutes au plus ; à la limite, rien ne part tout seul.
- Chaque vocal, envoyé ou reçu, devient une ligne de la conversation avec un bouton **▶** : il suffit de remonter pour le réécouter.

Chaque personne doit installer le module. Enregistrement sur Windows et Linux (`arecord`) ; écoute aussi sur macOS.

Les vocaux passent par le serveur de partage de la session et y restent jusqu'à 24 h après la fin du partage. Claude ne les entend pas.
