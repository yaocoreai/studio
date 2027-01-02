// All installed archives share the same verification, approval and store lifecycle.
export const packaged = row => ['npm', 'github', 'local'].includes(row?.source)
