# VIEWS

Reads or manages short detail descriptions on a room or character.

## Syntax

`+views` `+views <character>` `+view <name>` `+view <character>/<name>`
`+view/set <me|here>/<name>=<text>` `+view/clear <me|here>/<name>`

## Description

Lists or reads detail views without crowding the main `look`. Room owners
can set views on `here`; anyone can set views on `me`. Use `%r` for
paragraph breaks (up to 2000 characters).

## Example

`+views`
`+views Delphine`
`+view Rothko Room`
`+view Delphine/Tattoo`
`+view/set me/Tattoo=Black script circles her wrist.`
`+view/clear me/Tattoo`
