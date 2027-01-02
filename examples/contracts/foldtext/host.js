function execute(request) {
  if (request.command !== 'clean') throw Error('INVALID_INPUT')
  return request.payload.trim().toLowerCase()
}
