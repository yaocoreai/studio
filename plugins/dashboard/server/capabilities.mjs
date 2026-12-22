export function execute(id, input, { entries, config }) {
  const { hidden = [], order = [] } = config.widgets || {}
  const rank = (r) => (order.includes(r.id) ? order.indexOf(r.id) : order.length)
  const rows = entries('dashboard.widgets')
    .filter((r) => r.render)
    .sort((a, b) => rank(a) - rank(b) || (a.order || 0) - (b.order || 0))
    .map(({ id, owner, span }) => ({
      owner,
      id,
      span: Number.isInteger(span) && span > 0 && span <= 12 ? span : 12,
      visible: !hidden.includes(id),
    }))
  if (id === 'list-widgets') return rows
  if (id === 'get-layout') return rows.filter((r) => r.visible)
  const row = rows.find((r) => r.owner === input.owner && r.id === input.id)
  if (!row) throw Error('NOT_FOUND')
  return id === 'get-widget' ? row : row.visible
}
