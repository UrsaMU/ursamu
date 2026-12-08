---
topic: domain
aliases: domain
section: vampire-vtm
---

DOMAIN -- City claims and offices

SYNTAX
  +domain List domains. +domain/who <name> Show a domain. +domain/create
  <name> (Staff) Create. +domain/sect|area|ruler <n>=<v> (Staff) Set fields.
  +domain/office <d>/<w>=<o> (Staff) Appoint office. +domain/unoffice <d>/<w>
  (Staff) Clear office. +domain/delete <name> (Staff) Delete.


EXAMPLES
  +domain/create Neon District +domain/office Neon District/Cass=sheriff

  SEE ALSO: +help coterie, +help boon, +help vtm
