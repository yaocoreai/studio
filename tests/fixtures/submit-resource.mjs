import assert from 'node:assert/strict'

export async function submitResource(page, dialog, path) {
  // Submit once. Distinguish a missing submit from a rejected operation
  // and from a successfully created file whose dialog failed to close.
  let nameCommands = 0
  function countCommands(request) {
    if (!request.url().endsWith('/api') || request.method() !== 'POST') return
    const { op, args } = request.postDataJSON()
    if (op === 'execute' && args?.id === 'explorer' && args.command === 'name') nameCommands++
  }
  page.on('request', countCommands)
  const [created] = await Promise.all([
    page.waitForResponse(response => {
      if (!response.url().endsWith('/api') || response.request().method() !== 'POST') return false
      const { op, args } = response.request().postDataJSON()
      return op === 'callService' && args?.id === 'explorer.create-resource' &&
        args.payload?.path === path
    }),
    dialog.getByRole('button', { name: 'Create', exact: true }).press('Enter'),
  ]).finally(() => page.off('request', countCommands))
  assert.equal(nameCommands, 0, 'Form validation must not start a separate plugin host')
  assert(created.ok(), 'Creation failed: ' + created.status())
  await dialog.waitFor({ state: 'hidden' })
}
