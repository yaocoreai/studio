import type { API } from '@studio/sdk'
export const documentViews = [
  { value: 'canvas', label: 'Canvas' },
  { value: 'board', label: 'Board' },
]

export type Column = { id: string; name: string; color: string; done: boolean }
export type Card = {
  id: string
  title: string
  column: string
  notes: string
  files: string[]
  extensions?: Record<string, any>
}
export type BoardData = { columns: Column[]; cards: Card[] }
export const projectStatuses = ['todo', 'in-progress', 'done']
export function projectStatus(value: unknown) {
  return typeof value === 'string' && projectStatuses.includes(value) ? value : projectStatuses[0]
}
export const projectForm = {
  schema: {
    type: 'object',
    required: ['title'],
    properties: {
      title: { type: 'string', title: 'Title', maxLength: 200 },
      description: { type: 'string', title: 'Description', default: '' },
      status: {
        type: 'string',
        title: 'Status',
        enum: projectStatuses,
        default: projectStatuses[0],
      },
    },
  },
  uiSchema: {
    title: { defaultFrom: 'name' },
    description: { widget: 'textarea' },
  },
}
export const columns = projectStatuses.map((name, i) => ({
  id: name,
  name,
  color: ['#717f96', '#315dda', '#278059'][i],
  done: i === 2,
}))
export const emptyBoard = { columns, cards: [] }
export const indexFile = 'index.json'
export const template = {
  'index.mdx': '# Home\n\n```json ux-page\n{"id":"index","versions":[]}\n```\n',
  'theme.mdx': '# UX\n\nEdit `theme.mdx` to get started.\n\n',
  'index.json': {
    version: 1,
    project: {
      id: '$id',
      title: '$title',
      description: 'UX',
      type: 'ux',
      entry: './index.mdx',
      status: projectStatuses[0],
      cover: '',
      views: ['canvas', 'board', 'play'],
    },
    canvas: {
      lines: [],
      nodes: [
        {
          id: 'theme',
          title: 'theme.mdx',
          component: 'File',
          props: { src: './theme.mdx' },
          x: 480,
          y: 32,
          width: 520,
          height: 320,
        },
        {
          id: 'entry',
          title: 'index.mdx',
          component: 'File',
          props: { src: './index.mdx' },
          x: 32,
          y: 32,
          width: 390,
        },
      ],
    },
    board: emptyBoard,
  },
}

export function readIndex(text: string) {
  const index = JSON.parse(text)
  if (
    index?.version !== 1 ||
    !index.project ||
    typeof index.project !== 'object' ||
    Array.isArray(index.project) ||
    typeof index.project.id !== 'string' ||
    !index.project.id ||
    typeof index.project.title !== 'string' ||
    !Array.isArray(index.canvas?.nodes) ||
    !index.board ||
    typeof index.board !== 'object' ||
    Array.isArray(index.board)
  )
    throw Error('Invalid project settings. Check index.json.')
  return index
}

export function newIndex(name: string) {
  const index = structuredClone(template[indexFile])
  index.project.id = crypto.randomUUID()
  index.project.title = name.slice(0, -3)
  return index
}

export function packIndex(
  index: ReturnType<typeof readIndex>,
  section: 'project' | 'canvas' | 'board',
  value: unknown,
) {
  return JSON.stringify({ ...index, [section]: value }, null, 2)
}
// Bind all three sections to the same file revision, including first creation.
export async function saveIndex(s: API, path: string, revision: string, text: string) {
  const result = await s.api('save', { path, revision, text, returnRead: true })
  if (
    !result.revision ||
    result.protectedFields ||
    (result.text !== undefined && result.text !== text)
  )
    throw Error('Save failed')
  return result.revision as string
}

export function parseBoard(board: BoardData): BoardData {
  const text = (v: unknown) => typeof v === 'string' && v.trim().length > 0
  if (
    !board ||
    !Array.isArray(board.columns) ||
    !board.columns.length ||
    !Array.isArray(board.cards) ||
    board.columns.some(
      (c) =>
        !text(c?.id) ||
        !text(c.name) ||
        typeof c.done !== 'boolean' ||
        !/^#[0-9a-f]{6}$/i.test(c.color),
    ) ||
    new Set(board.columns.map((c) => c.id)).size !== board.columns.length ||
    new Set(board.cards.map((t) => t?.id)).size !== board.cards.length ||
    board.cards.some(
      (t) =>
        !text(t?.id) ||
        !text(t.title) ||
        typeof t.notes !== 'string' ||
        !Array.isArray(t.files) ||
        !t.files.every(text) ||
        !board.columns.some((c) => c.id === t.column),
    )
  )
    throw Error('Invalid board format. The original file is unchanged.')
  const targets = new Map(
    board.columns.map((c) => [
      c.id,
      projectStatuses.includes(c.id)
        ? c.id
        : c.done
          ? columns[2].id
          : c.name === columns[1].name || c.id === '1'
            ? columns[1].id
            : columns[0].id,
    ]),
  )
  // Only index.json project metadata owns project status. Keep unrelated extension metadata.
  const metadata: Record<string, unknown> = { ...board }
  delete metadata.status
  delete metadata.workflow
  return {
    ...metadata,
    columns: columns.map((c) => ({ ...c })),
    cards: board.cards.map((card) => ({ ...card, column: targets.get(card.column)! })),
  }
}
export function packBoard(board: BoardData) {
  return JSON.stringify(parseBoard(board), null, 2)
}
