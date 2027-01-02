---
name: privacy
description: Handle masked references and diagnose protection or vault access in Studio.
---

# Privacy

1. Work only with the filtered file service result. Keep masked references unchanged. Unlocking a human view grants no AI access. Stop if the edit requires plaintext.
2. Reproduce issues with fictional data. Report the operation and error category without values, keys or mappings. Never request secrets in chat.
3. Leave unlock, encryption, restoration and removal to the trusted confirmation UI. Never send protected content to a model.

## Project privacy

In Explorer, right-click a supported project and choose **Privacy**. Review one file at a time. CX allows field redaction on direct Markdown and MDX files. It excludes its structural index.json from whole-file encryption and decryption. Direct MX children use their own rules. MX permits all three actions on direct Markdown and MDX files. Encrypted versions are unavailable to ordinary readers until decrypted. Other assets and subdirectories remain untouched.

Declare optional `resourceCapabilities["privacy.resource"]` on project.types with version 1 and an options object. Omit it to hide the project action. Each version 1 rule chooses either exact names or lowercase extensions. Optional exclude removes names case-insensitively from that rule only. Matching rules add their operations together. Omit an operation to disable it. Only direct files participate. Optional children lists resolved owner:id types allowed to contribute their own rules one level down, without inheritance. Each list accepts up to 64 entries. Use an empty rules array only with children.

The provider resolves active declarations again before preview and confirmation. It retains control of file checks, eligible text formats, review, vault sessions, revisions and writes. No plugin callback receives plaintext or keys. This describes project actions only. Opening a file independently still uses the ordinary file commands. A declaration grants no access and does not replace access controls.
