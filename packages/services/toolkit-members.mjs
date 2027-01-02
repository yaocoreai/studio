export function memberKey(member) {
  return member.type + ':' + member.id
}

export function references(state, member, excluded) {
  return Object.values(state.toolkits || {}).filter(
    (toolkit) =>
      toolkit.id !== excluded &&
      toolkit.members.some((item) => memberKey(item) === memberKey(member)),
  )
}

export function reconcileOwnership(state) {
  for (const row of Object.values(state.entries)) {
    if (!row.toolkit || row.removed) continue
    const owners = references(state, row)
      .map((toolkit) => toolkit.id)
      .sort()
    if (owners.length) row.toolkit = owners.includes(row.toolkit) ? row.toolkit : owners[0]
  }
}

export function assertCompatible(state, member, toolkit) {
  for (const reference of references(state, member, toolkit)) {
    const required = reference.members.find((item) => memberKey(item) === memberKey(member))
    if (
      required.version !== member.version ||
      (required.package && required.package !== member.package)
    )
      throw Error('Toolkit dependency version conflict: ' + reference.id + '/' + member.id)
  }
}

export function independentUpdates(state) {
  return Object.values(state.entries).filter(
    (row) =>
      ['npm', 'github'].includes(row.source) &&
      !row.removed &&
      !row.localBuild &&
      !row.toolkit &&
      !references(state, row).length,
  )
}
