import { DifferenceMode } from './comparison'
import { extractMenu } from './archive'
import previewSlots from './preview-slots'
import viewers from './viewers'
import Preferences from './preferences'
import mindmap from './mindmap'
import markdown from './markdown'
import text_editor from './text-editor'

export default [
  { slot: 'workspace.difference', id: 'files.difference', view: DifferenceMode },
  { slot: 'settings.content', id: 'files', surface: 'settings', view: Preferences },
  { slot: 'settings.fields', category: 'files', id: 'wrapLines', title: "Wrap lines", default: true },
  extractMenu,
  ...previewSlots,
  ...viewers,
  ...markdown,
  ...mindmap,
  ...text_editor,
]
