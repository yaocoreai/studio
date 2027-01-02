---
name: authorization
description: Verify workspace trust in a local terminal. Never send passwords to agents.
---

# authorization

Verify workspace trust in a local terminal. Never send passwords to agents.

Review the target before granting permanent trust. Folder trust covers future native code in that directory. A client approval applies to the reviewed client version. Neither unlocks private content.

```sh
stu trust list
stu client list
```

Studio requests authentication for sensitive operations. Opening a regular folder does not initialize credentials. In Settings → Workbench → Authorization, select a method or reconfigure the current password. This applies across projects. Changing the method verifies the current one first. Switching back also verifies the operating system. Studio never asks for an OS password in a web form or terminal prompt.
