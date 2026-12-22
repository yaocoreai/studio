import vm from 'node:vm'
// Pass only JSON strings across the VM boundary. No require, process, DOM or network bridge.
let scope
process.on('message', (packet) => {
  try {
    if (packet.source) {
      scope = vm.createContext(Object.create(null), {
        codeGeneration: { strings: false, wasm: false },
        microtaskMode: 'afterEvaluate',
      })
      vm.runInContext(
        '"use strict";\n' +
          packet.source +
          '\n;if(typeof execute!=="function")throw Error("Missing execute")',
        scope,
        { timeout: 500 },
      )
    }
    scope.input = JSON.stringify(packet.request)
    const raw = vm.runInContext('JSON.stringify(execute(JSON.parse(input))??null)', scope, {
      timeout: 1000,
    })
    if (raw.length > 4 * 1024 * 1024) throw Error("Result too large")
    process.send({ id: packet.id, value: JSON.parse(raw) })
  } catch {
    process.send({ id: packet.id, error: "Extension execution failed" })
  }
})
