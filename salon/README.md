# salon

Pour se parler entre personnes dans une session partagée (plugin `shared-session`), sans faire répondre Claude.

- `@Alex salut` : le message va aux personnes du salon, pas à Claude. Le nom est celui affiché dans le salon, ou un surnom donné avec le module `surnom`. Le `@nom` doit être au début du message.
- `@tous salut` : pareil, pour tout le monde.
- `/dm salut` : la même chose, sans nom.
- Ce qui est écrit dans le chat de la Room s'affiche aussi dans la conversation.

Tous les participants du salon voient ces messages, même ceux adressés à une seule personne. Ils passent par le serveur du plugin de partage, comme le reste de la session.

Chez un invité, `salon` doit être installé **avant** `shared-session`, sinon les `@nom` partent aussi à Claude : si ce plugin est déjà là, désinstalle-le puis réinstalle-le après `salon`.
