// All disk access goes through the host's permission and privacy boundary.
export function activate() {
  return {
    storage({local}){return local()},
    filesystem(port) {
      return {
        stat: (path) => port.entry(path),
        list: (path, options) => port.listAsync(path, options?.metadata === true),
        read: (path, options) =>
          options?.previewStep === undefined
            ? port.read(path)
            : port.readPreview(path, options.previewStep, options.version),
        write: (path, options) => port.save({ ...options, path }),
        rename: (options) => port.rename(options),
        transfer: (options) => port.transfer(options),
      }
    },
  }
}
