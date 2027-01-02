## Plugin contracts

A plugin publishes a versioned contract under its own ID in package.json. The publisher may be a data-only plugin. Run `studio docs contracts --json` to discover schemas. A provider adds a public provides entry with implements, matching version, kind, effect, permissions, input and output. A consumer declares the contract object in consumes and requests the required permissions separately. Use a string only to target a specific service.

```json
{
  "contracts": [{
    "id": "wordkit.clean", "version": 1, "selection": "single",
    "kind": "service", "effect": "pure", "permissions": [],
    "input": {"type":"string"}, "output": {"type":"string"}
  }]
}
```

```json
{
  "provides": [{
    "id": "clean", "command": "clean", "implements": "wordkit.clean", "version": 1,
    "kind": "service", "effect": "pure", "permissions": [],
    "input": {"type":"string"}, "output": {"type":"string"}
  }]
}
```

Declare `"consumes":[{"contract":"wordkit.clean","version":1}]`. In a view call `useExtensionServices().callContract("wordkit.clean", 1, text)`. In a host call `ctx.services.call({contract:"wordkit.clean",version:1}, text)`. For a mounted action use `useExtensionActions().run({contract:"privacy.open-redaction",version:1}, {path})` with read and privacy.dialogs.run.

- single requires one matching provider or a binding. In Settings → Plugin contracts choose a provider or reset to Default. Distribution defaults.contracts maps an ID or group to a provider. A publisher can set defaultProvider to its own ID. A missing selected provider stops the call.
- multiple returns an array of records containing provider and value in ascending provider ID order. pipeline passes each result to the next provider in that order and requires identical input and output schemas. Both modes accept only pure services without requested permissions. Errors stop execution.
- group binds all member operations together for the same version. A provider must implement every member. Actions require single. A project contract uses kind resource and an object schema. A project.types contribution supplies resourceCapabilities keyed by contract ID, with version and options. Only validated options appear in item.resourceCapabilities.
- Privacy publishes privacy.resource and a linked privacy.encryption group. Changing a binding does not transfer existing keys or grants. Restore the original provider to read its SDK records. Protected filters and private endpoints require a trusted build or an approved host provider.

Run `node packages/cli/index.mjs distribution verify examples/contracts/distribution.json --json` in the Studio repository to verify the independent example.
