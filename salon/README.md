# salon

Pour se parler entre personnes dans une session partagée (plugin `shared-session`), sans faire répondre Claude.

- `/dm salut` : envoie « salut » aux autres. Le message s'affiche dans leur conversation, même pendant que Claude travaille.
- Ce qui est écrit dans le chat de la Room s'affiche aussi dans la conversation.
- Si le module `surnom` est installé, les surnoms sont utilisés.

Tous les participants du salon reçoivent les messages. Ils passent par le serveur du plugin de partage, comme le reste de la session. Qui n'a pas ce module les lit dans l'onglet Chat de la Room.
