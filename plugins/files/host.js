function execute({ payload }) {
  return payload.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')
}
