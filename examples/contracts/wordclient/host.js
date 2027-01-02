function execute(request, ctx) {
  return ctx.services.call({ contract: 'wordkit.clean', version: 1 }, request.payload)
}
