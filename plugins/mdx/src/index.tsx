import { definePlugin } from '@studio/sdk/react'
import { MdxPreview, Program } from './program'
export default definePlugin([
  {
    slot: 'file.preview',
    id: 'mdx',
    match: { dir: false, extensions: ['.mdx'] },
    view: MdxPreview,
  },
  { slot: 'canvas.program', id: 'mdx-node', view: Program },
])
