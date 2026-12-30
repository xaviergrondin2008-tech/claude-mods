# salon

Pour se parler entre personnes dans une session partagée (plugin `shared-session`), sans faire répondre Claude.

- `@Alex salut` : le message va aux personnes du salon, pas à Claude. Le nom est celui affiché dans le salon, ou un surnom donné avec le module `surnom`. Le `@nom` doit être au début du message.
- `@tous salut` : pareil, pour tout le monde.
- `/dm salut` : la même chose, sans nom.
- Ce qui est écrit dans le chat de la Room s'affiche aussi dans la conversation.

Tous les participants du salon voient ces messages, même ceux adressés à une seule personne. Ils passent par le serveur du plugin de partage, comme le reste de la session.

Chez un invité, `salon` doit être installé **avant** `shared-session`, sinon les `@nom` partent aussi à Claude : si ce plugin est déjà là, désinstalle-le puis réinstalle-le après `salon`.

## Historique

`/historique`, ou le bouton 🕘 au-dessus du message : revoir les messages de la conversation partagée, relus au salon. Utile quand la conversation affichée ne s'est pas remise à jour après une reconnexion.

## Images pour Claude

Chez un invité sous Windows, une image jointe à un message (PNG, JPG, GIF ou WebP, 8 Mo au plus, 5 par message) arrive à Claude chez l'hôte. L'invité et l'hôte doivent avoir ce module. L'image passe par le serveur du partage, visible des participants, et reste dans le dossier de données du module chez l'hôte.

## Photo de profil

- `/photo` : choisis une image, elle remplace le rond de couleur à côté de ton nom chez tous ceux qui ont ce module (Windows).
- `/photo off` : la retire.
- Ta propre photo s'affiche à droite de tes messages, celle des autres à gauche des leurs.

L'image est recadrée en carré et réduite à 96 × 96 avant l'envoi ; l'original et ses informations (lieu, date) ne partent pas. Elle passe par le serveur du plugin de partage, et elle est renvoyée à chaque nouveau salon que tu rejoins, jusqu'à `/photo off`.

## Participants

- « 👥 Participants », au-dessus du champ de message, ou `/membres` : la liste des personnes de la conversation partagée, en ligne ou non. Un clic sur une personne ouvre son profil.
- En dessous, la carte « Projet Outraze » ouvre le jeu dans le navigateur, ou la page de son zip. Les adresses viennent de `projet.json`, dans ce dépôt, relu à chaque ouverture du panneau.

## Profils

- Clique sur la photo (ou le rond de couleur) à côté d'un message pour ouvrir le profil de la personne : photo, nom, bio, connectée ou non.
- `/profil` : ouvre le tien, où tu peux changer ta photo et ta bio.
- `/profil ta phrase` : change ta bio (160 caractères) ; `/profil off` l'efface.

Le profil d'un invité affiche « Administrateur » quand l'hôte a réglé le partage pour ne plus valider ses demandes. Ce titre ne donne aucun droit.

La bio est envoyée à chaque nouveau salon que tu rejoins, jusqu'à ce que tu l'effaces.

## Messages privés (Windows)

Ouvre le profil de quelqu'un : en bas, un champ permet de lui écrire en privé. Il reçoit une ligne 🔒 dans sa conversation, sans le texte, et lit le message en ouvrant ton profil.

- Le texte est chiffré sur ton PC pour cette personne (ECDH P-256, AES-256-CBC, HMAC-SHA256). La clé secrète reste sur ton PC, protégée par ton compte Windows.
- Le serveur et les autres participants voient qu'un message a été envoyé, à qui et quand, mais pas son contenu.
- Les clés publiques passent par le serveur de partage et ne sont pas vérifiées entre personnes : ne t'en sers pas pour des secrets importants.
- 1 200 octets par message. Les 300 derniers messages de chaque discussion sont gardés sur ton PC, chiffrés avec ton compte Windows, et reviennent à chaque session avec la même personne. Si un des deux PC a perdu l’historique, l’autre le lui renvoie, chiffré. Les photos et vocaux sont gardés chiffrés eux aussi, 300 Mo au plus.
- La discussion est dessinée en bulles de verre. « Copier » la montre en texte simple, pour copier un message ou un lien.
- « 📷 Photo » envoie une image (JPG, PNG, BMP ou GIF, sans animation). Elle est recopiée en JPEG de 2 000 pixels au plus, sans position ni autres informations cachées, puis chiffrée. Un clic sur une photo l’ouvre en grand ; « Télécharger » la range dans Téléchargements et l’ouvre.
- « Supprimer » montre une croix à côté de chaque message. Tes messages s’effacent des deux côtés, ceux de l’autre chez toi seulement. Le serveur garde la version chiffrée, et une photo déjà téléchargée reste sur le PC.
- « 🎤 Vocal » enregistre jusqu’à 2 minutes : « Envoyer » le chiffre et l’envoie, « Annuler » ou fermer le profil coupe le micro sans rien envoyer. Un clic sur la bulle écoute, un autre arrête.
- « 😀 Emoji » ouvre une rangée d’emojis : un clic en envoie un.
- « ☺ » à côté d’un message permet d’y réagir : une réaction par personne, qu’on peut changer ou retirer.
