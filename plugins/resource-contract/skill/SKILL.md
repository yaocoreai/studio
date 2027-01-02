---
name: resource-contract
description: Open and reveal resources through replaceable actions.
---

# resource-contract

For live contract and app queries, keep `stu .` running in one terminal and run the queries from the same directory in another.

Open and reveal resources through replaceable actions.

`stu contract providers resource.open` · `stu contract providers resource.reveal`

Resolve relative links against the source document and preserve anchors. A missing optional provider should disable only its action.

```sh
stu resolve TARGET --base URI
stu extension resolve TARGET --json
```
