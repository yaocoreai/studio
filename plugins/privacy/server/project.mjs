import { check } from '@studio/sdk/server'
import { eligible } from './fields.mjs'

// Semantics belong to the provider. The host only validates the declared schema.
export function validPolicy(policy) {
  const list = (values, test) => Array.isArray(values) && values.length > 0 && values.length <= 64 &&
    values.every(v => typeof v === 'string' && v.length <= 128 && test(v))
  const names = values => list(values, v => !/[/\\\x00-\x1f]/.test(v) && v !== '.' && v !== '..')
  return Array.isArray(policy?.rules) && policy.rules.length <= 64 &&
    (policy.children === undefined || list(policy.children, v => /^[a-z][a-z0-9-]*:[a-z][a-z0-9-]*$/.test(v))) &&
    [policy.allowInParent,policy.includeOptedInChildren].every(v=>v===undefined||typeof v==='boolean') &&
    (policy.rules.length > 0 || !!policy.children || policy.includeOptedInChildren === true) &&
    policy.rules.every(r => r && (r.names === undefined) !== (r.extensions === undefined) &&
      (r.names === undefined ? list(r.extensions, v => /^\.[a-z0-9_-]+$/.test(v)) : names(r.names)) &&
      (r.exclude === undefined || names(r.exclude)) &&
      list(r.operations, op => ['redact', 'encrypt', 'decrypt'].includes(op)))
}

const actions = {
  inspectSource: 'encrypt', encryptFile: 'encrypt',
  inspectEncrypted: 'decrypt', decryptFile: 'decrypt',
  previewFields: 'redact', protectFields: 'redact',
}

// Resolve from the current host registry on every preview and commit. Never
// accept rules, filenames or a project type supplied by the view as authority.
export function projectTargets(files, identify, project, readonly, selected) {
  check(!readonly && typeof project?.path === 'string' && project.path, 'Access denied')
  const entry = files.entry(project.path)
  check(entry && entry.path === project.path && !entry.blocked && (!entry.dir || !entry.guarded), 'Access denied')
  const root = identify(entry)
  const type=root.projectType??(root.dir?'directory':'file')
  check(type===project.type && (!root.readOnly||root.guarded),'Access denied')
  const targets = []
  function collect(parent, allowChildren) {
    const declaration = parent.resourceCapabilities?.['privacy.resource']
    const policy = declaration?.options
    check(declaration?.version === 1 && validPolicy(policy), 'Access denied')
    // Only the picker needs a full inventory. A confirmation must not depend
    // on the availability or size of unrelated delegated projects.
    const skip = selected === undefined ? undefined : (name, dir) => {
      const path = parent.path + '/' + name
      return dir ? !selected.startsWith(path + '/') : selected !== path
    }
    for (const item of parent.dir ? files.list(parent.path, skip) : [parent]) {
      if (item.blocked || item.sourceBlob || item.path.endsWith('.studio-ref')) continue
      if (item.dir) {
        if (!allowChildren || (!policy.children?.length && !policy.includeOptedInChildren) || item.guarded || item.readOnly) continue
        const child = identify(item)
        const declaration = child.resourceCapabilities?.['privacy.resource']
        if (child.project && declaration?.version === 1 &&
          (policy.children?.includes(child.projectType) ||
           (!policy.children && policy.includeOptedInChildren && declaration.options?.allowInParent === true)))
          collect(child, false)
        continue
      }
      const operations = new Set()
      for (const rule of policy.rules) {
        if (rule.exclude?.some(name => name.toLowerCase() === item.name.toLowerCase())) continue
        if (!rule.names?.includes(item.name) && !rule.extensions?.includes(item.ext.toLowerCase())) continue
        for (const op of rule.operations) {
          if (op === 'decrypt' ? !item.guarded : item.guarded || item.readOnly) continue
          if (op === 'redact' && !eligible(item.path)) continue
          operations.add(op)
        }
      }
      if (operations.size) targets.push({ item, operations: [...operations], owner: parent.projectType??type })
    }
  }
  collect(root, true)
  return targets
}

export function checkProjectAction(files, identify, args, readonly, hasDraft) {
  const operation = actions[args.action]
  check(typeof args.path === 'string' && operation && !args.selection && !args.reveal, 'Access denied')
  const targets = projectTargets(files, identify, args.project, readonly, args.path)
  check(targets.some(row => row.item.path === args.path && row.owner === args.project.owner &&
    row.operations.includes(operation)), 'Access denied')
  // A draft can appear in another editor after the picker or review opened.
  check(!hasDraft(args.path), 'Save the file first')
}
