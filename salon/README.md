# salon

Pour se parler entre personnes dans une session partagée (plugin `shared-session`), sans faire répondre Claude.

- `@Alex salut` : le message va aux personnes du salon, pas à Claude. Le nom est celui affiché dans le salon, ou un surnom donné avec le module `surnom`. Le `@nom` doit être au début du message.
- `@tous salut` : pareil, pour tout le monde.
- `/dm salut` : la même chose, sans nom.
- Ce qui est écrit dans le chat de la Room s'affiche aussi dans la conversation.

Tous les participants du salon voient ces messages, même ceux adressés à une seule personne. Ils passent par le serveur du plugin de partage, comme le reste de la session.

Chez un invité, `salon` doit être installé **avant** `shared-session`, sinon les `@nom` partent aussi à Claude : si ce plugin est déjà là, désinstalle-le puis réinstalle-le après `salon`.

## Photo de profil

- `/photo` : choisis une image, elle remplace le rond de couleur à côté de ton nom chez tous ceux qui ont ce module (Windows).
- `/photo off` : la retire.
- Ta propre photo s'affiche à droite de tes messages, celle des autres à gauche des leurs.

L'image est recadrée en carré et réduite à 96 × 96 avant l'envoi ; l'original et ses informations (lieu, date) ne partent pas. Elle passe par le serveur du plugin de partage, et elle est renvoyée à chaque nouveau salon que tu rejoins, jusqu'à `/photo off`.

## Profils

- Clique sur la photo (ou le rond de couleur) à côté d'un message pour ouvrir le profil de la personne : photo, nom, bio, connectée ou non.
- `/profil` : ouvre le tien, où tu peux changer ta photo et ta bio.
- `/profil ta phrase` : change ta bio (160 caractères) ; `/profil off` l'efface.

Le profil d'un invité affiche « Administrateur » quand l'hôte a réglé le partage pour ne plus valider ses demandes. Ce titre ne donne aucun droit.

La bio est envoyée à chaque nouveau salon que tu rejoins, jusqu'à ce que tu l'effaces.
