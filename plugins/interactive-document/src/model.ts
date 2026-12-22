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
export type BoardData = { version: number; columns: Column[]; cards: Card[] }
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
export const emptyBoard = { version: 1, columns, cards: [] }
export const template = {
  'studio.json': {
    version: 1,
    id: '$id',
    title: '$title',
    description: 'Interactive documents',
    type: 'document',
    entry: './index.mdx',
    status: projectStatuses[0],
    cover: '',
    views: ['canvas', 'board'],
  },
  'index.mdx': '# Interactive document\n\nEdit `index.mdx` to get started.\n\n',
  'canvas.json': {
    version: 1,
    nodes: [
      {
        id: 'entry',
        title: '$title',
        component: 'Program',
        props: {},
        x: 32,
        y: 32,
        width: 520,
        height: 320,
      },
    ],
  },
  '.studio-board.json': emptyBoard,
}
export const boardFile = '.studio-board.json'
export function parseBoard(board: BoardData): BoardData {
  const text = (v: unknown) => typeof v === 'string' && v.trim().length > 0
  if (
    board?.version !== 1 ||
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
  // Only studio.json owns project status. Keep unrelated extension metadata.
  const metadata: Record<string, unknown> = { ...board }
  delete metadata.status
  delete metadata.workflow
  return {
    ...metadata,
    version: board.version,
    columns: columns.map((c) => ({ ...c })),
    cards: board.cards.map((card) => ({ ...card, column: targets.get(card.column)! })),
  }
}
export function packBoard(board: BoardData) {
  return JSON.stringify(parseBoard(board), null, 2)
}
