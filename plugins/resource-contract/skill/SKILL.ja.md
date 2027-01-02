---
name: resource-contract
description: リソースを開く操作と表示する操作。
---

# resource-contract

契約やアプリの照会には、別の端末で同じディレクトリから `stu .` を起動したままにします。

リソースを開く操作と表示する操作。

`stu contract providers resource.open` · `stu contract providers resource.reveal`

相対リンクは元の文書を基準に解決し、アンカーを保持します。任意のプロバイダーがない場合は関連操作だけを無効にします。

```sh
stu resolve TARGET --base URI
stu extension resolve TARGET --json
```
