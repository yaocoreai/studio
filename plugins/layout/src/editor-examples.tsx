import { useState } from 'react'
import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Markdown from 'react-markdown'
import {
  CodeEditor,
  Button,
  DialogActions,
  IconButton,
  Input,
  Modal,
  SelectField,
  Textarea,
  Toolbar,
  useLabels,
} from '@studio/ui'
import { GlyphBold as Bold, GlyphCode as Code, GlyphItalic as Italic, GlyphLink as Link, GlyphList as List, GlyphMaximize2 as Maximize2, GlyphUndo as Undo } from '@studio/ui'

export function CodeDemo() {
  const [value, set] = useState("const studio = {\n  name: 'Design',\n  version: 1\n}")
  return (
    <div className="demo-code">
      <CodeEditor demo language="javascript" value={value} update={set} wrap />
    </div>
  )
}

export function MarkdownDemo() {
  const t = useLabels(),
    [text, set] = useState('## Studio\n\n**Hello**, Markdown.'),
    [help, show] = useState(false)
  return (
    <div className="demo-stack">
      <div className="demo-pair">
        <Textarea
          aria-label="Markdown"
          value={text}
          rows={5}
          onChange={(e) => set(e.target.value)}
        />
        <div className="demo-markdown">
          <Markdown
            skipHtml
            components={{ img: () => null, a: ({ children }) => <span>{children}</span> }}
          >
            {text}
          </Markdown>
        </div>
      </div>
      <div className="demo-line">
        <small>
          {text.length} {t('characters')}
        </small>
        <Button onClick={() => show(!help)}>{t('Syntax')}</Button>
      </div>
      {help && <code>## Heading · **Bold** · *Italic* · [Link](URL)</code>}
    </div>
  )
}

export function RichDemo({ full = false }) {
  const t = useLabels(),
    [source, toggle] = useState(false),
    [expanded, expand] = useState(false),
    [link, show] = useState(false)
  const [html, record] = useState('<p>Hello <strong>Studio</strong></p>')
  const editor = useEditor({
    extensions: [StarterKit.configure({ link: { openOnClick: false } })],
    content: html,
    editorProps: {
      attributes: {
        'aria-label': full ? 'Tiptap' : 'Rich text',
        role: 'textbox',
        'aria-multiline': 'true',
      },
    },
    onUpdate: ({ editor }) => record(editor.getHTML()),
  })
  if (!editor) return null
  const body = (
    <div className="demo-stack">
      <Toolbar className="flex-wrap" aria-label={full ? 'Tiptap toolbar' : 'Editor toolbar'}>
        <IconButton
          label={t('Bold')}
          onClick={() => editor.chain().focus().toggleBold().run()}
        >
          <Bold />
        </IconButton>
        <IconButton
          label={t('Italic')}
          onClick={() => editor.chain().focus().toggleItalic().run()}
        >
          <Italic />
        </IconButton>
        <IconButton
          label={t('Bullet list')}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
        >
          <List />
        </IconButton>
        <IconButton label={t('Undo')} onClick={() => editor.chain().focus().undo().run()}>
          <Undo />
        </IconButton>
        {full && (
          <IconButton label={t('Insert link')} onClick={() => show(true)}>
            <Link />
          </IconButton>
        )}
        <IconButton
          label={t('Source')}
          aria-pressed={source}
          onClick={() => toggle(!source)}
        >
          <Code />
        </IconButton>
        {!expanded && (
          <IconButton label={t('Expand editor')} onClick={() => expand(true)}>
            <Maximize2 />
          </IconButton>
        )}
      </Toolbar>
      <EditorContent editor={editor} />
      {source && <pre className="whitespace-pre-wrap break-all">{html}</pre>}
    </div>
  )
  return (
    <>
      {expanded ? (
        <Modal title={t('Edit content')} open wide onOpenChange={expand}>
          <div className="p-6">{body}</div>
        </Modal>
      ) : (
        body
      )}
      <Modal title={t('Insert link')} open={link} onOpenChange={show}>
        <form
          className="demo-stack p-5"
          onSubmit={(e) => {
            e.preventDefault()
            const data = new FormData(e.currentTarget)
            editor
              .chain()
              .focus()
              .extendMarkRange('link')
              .setLink({ href: String(data.get('url')), rel: String(data.get('rel')) })
              .run()
            show(false)
          }}
        >
          <Input
            name="url"
            aria-label="URL"
            type="url"
            pattern="https?://.*"
            required
            placeholder="https://example.com"
          />
          <SelectField name="rel" label="rel" items={['noopener', 'nofollow', 'noreferrer']} />
          <DialogActions submit confirm={t('Confirm')} onCancel={() => show(false)} />
        </form>
      </Modal>
    </>
  )
}
