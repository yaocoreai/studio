---
name: privacy-contract
description: studio contract providers privacy.encrypt で実装を確認します。
---

# privacy-contract

契約やアプリの照会には、別の端末で同じディレクトリから `stu .` を起動したままにします。

studio contract providers privacy.encrypt で実装を確認します。

一括操作の前に各リソースが操作に対応するか確認します。未対応のファイルは飛ばし、書き込み前に確認を求めます。

```sh
stu contract info privacy.resource
stu contract providers privacy.encrypt
stu contract providers privacy.decrypt
```
