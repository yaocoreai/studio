import React from 'react'
import { useStudio } from '@studio/sdk/react'
import * as fallback from 'lucide-react'
export type StudioIcon = fallback.LucideIcon

function glyph(key: string, Base: StudioIcon): StudioIcon {
  return React.forwardRef<SVGSVGElement, fallback.LucideProps>((props, ref) => {
    const path = useStudio()?.iconPaths?.[key]
    if (!path) return <Base ref={ref} {...props} />
    const {
      size = 24,
      color = 'currentColor',
      absoluteStrokeWidth,
      strokeWidth = 2,
      ...rest
    } = props
    return (
      <svg
        ref={ref}
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={
          absoluteStrokeWidth && Number(size)
            ? (Number(strokeWidth) * 24) / Number(size)
            : strokeWidth
        }
        {...rest}
      >
        <path d={path} />
      </svg>
    )
  })
}

export const GlyphArchive = /* @__PURE__ */ glyph('archive', fallback.Archive)
export const GlyphArrowDown = /* @__PURE__ */ glyph('arrow-down', fallback.ArrowDown)
export const GlyphArrowDownAZ = /* @__PURE__ */ glyph('arrow-down-a-z', fallback.ArrowDownAZ)
export const GlyphArrowLeft = /* @__PURE__ */ glyph('arrow-left', fallback.ArrowLeft)
export const GlyphArrowLeftRight = /* @__PURE__ */ glyph(
  'arrow-left-right',
  fallback.ArrowLeftRight,
)
export const GlyphArrowRight = /* @__PURE__ */ glyph('arrow-right', fallback.ArrowRight)
export const GlyphArrowUp = /* @__PURE__ */ glyph('arrow-up', fallback.ArrowUp)
export const GlyphArrowUpDown = /* @__PURE__ */ glyph('arrow-up-down', fallback.ArrowUpDown)
export const GlyphArrowUpRight = /* @__PURE__ */ glyph('arrow-up-right', fallback.ArrowUpRight)
export const GlyphBell = /* @__PURE__ */ glyph('bell', fallback.Bell)
export const GlyphBlocks = /* @__PURE__ */ glyph('blocks', fallback.Blocks)
export const GlyphBold = /* @__PURE__ */ glyph('bold', fallback.Bold)
export const GlyphBook = /* @__PURE__ */ glyph('book', fallback.Book)
export const GlyphBookOpen = /* @__PURE__ */ glyph('book-open', fallback.BookOpen)
export const GlyphBox = /* @__PURE__ */ glyph('box', fallback.Box)
export const GlyphBoxes = /* @__PURE__ */ glyph('boxes', fallback.Boxes)
export const GlyphBraces = /* @__PURE__ */ glyph('braces', fallback.Braces)
export const GlyphCalendarDays = /* @__PURE__ */ glyph('calendar-days', fallback.CalendarDays)
export const GlyphCalendarIcon = /* @__PURE__ */ glyph('calendar-icon', fallback.CalendarIcon)
export const GlyphCamera = /* @__PURE__ */ glyph('camera', fallback.Camera)
export const GlyphChartColumn = /* @__PURE__ */ glyph('chart-column', fallback.ChartColumn)
export const GlyphCheck = /* @__PURE__ */ glyph('check', fallback.Check)
export const GlyphCheckCircle = /* @__PURE__ */ glyph('check-circle', fallback.CheckCircle)
export const GlyphCheckCircle2 = /* @__PURE__ */ glyph('check-circle2', fallback.CheckCircle2)
export const GlyphCheckIcon = /* @__PURE__ */ glyph('check-icon', fallback.CheckIcon)
export const GlyphCheckSquare = /* @__PURE__ */ glyph('check-square', fallback.CheckSquare)
export const GlyphChevronDown = /* @__PURE__ */ glyph('chevron-down', fallback.ChevronDown)
export const GlyphChevronDownIcon = /* @__PURE__ */ glyph(
  'chevron-down-icon',
  fallback.ChevronDownIcon,
)
export const GlyphChevronLeft = /* @__PURE__ */ glyph('chevron-left', fallback.ChevronLeft)
export const GlyphChevronLeftIcon = /* @__PURE__ */ glyph(
  'chevron-left-icon',
  fallback.ChevronLeftIcon,
)
export const GlyphChevronRight = /* @__PURE__ */ glyph('chevron-right', fallback.ChevronRight)
export const GlyphChevronRightIcon = /* @__PURE__ */ glyph(
  'chevron-right-icon',
  fallback.ChevronRightIcon,
)
export const GlyphChevronUpIcon = /* @__PURE__ */ glyph('chevron-up-icon', fallback.ChevronUpIcon)
export const GlyphCircle = /* @__PURE__ */ glyph('circle', fallback.Circle)
export const GlyphCircleAlert = /* @__PURE__ */ glyph('circle-alert', fallback.CircleAlert)
export const GlyphCircleCheck = /* @__PURE__ */ glyph('circle-check', fallback.CircleCheck)
export const GlyphCircleDot = /* @__PURE__ */ glyph('circle-dot', fallback.CircleDot)
export const GlyphCircleIcon = /* @__PURE__ */ glyph('circle-icon', fallback.CircleIcon)
export const GlyphCirclePause = /* @__PURE__ */ glyph('circle-pause', fallback.CirclePause)
export const GlyphCirclePlus = /* @__PURE__ */ glyph('circle-plus', fallback.CirclePlus)
export const GlyphCircleSlash = /* @__PURE__ */ glyph('circle-slash', fallback.CircleSlash)
export const GlyphCircleX = /* @__PURE__ */ glyph('circle-x', fallback.CircleX)
export const GlyphClock = /* @__PURE__ */ glyph('clock', fallback.Clock)
export const GlyphClock3 = /* @__PURE__ */ glyph('clock3', fallback.Clock3)
export const GlyphCloud = /* @__PURE__ */ glyph('cloud', fallback.Cloud)
export const GlyphCode = /* @__PURE__ */ glyph('code', fallback.Code)
export const GlyphCode2 = /* @__PURE__ */ glyph('code2', fallback.Code2)
export const GlyphColumns2 = /* @__PURE__ */ glyph('columns2', fallback.Columns2)
export const GlyphColumns3 = /* @__PURE__ */ glyph('columns3', fallback.Columns3)
export const GlyphCommand = /* @__PURE__ */ glyph('command', fallback.Command)
export const GlyphCompass = /* @__PURE__ */ glyph('compass', fallback.Compass)
export const GlyphComponent = /* @__PURE__ */ glyph('component', fallback.Component)
export const GlyphCopy = /* @__PURE__ */ glyph('copy', fallback.Copy)
export const GlyphDatabase = /* @__PURE__ */ glyph('database', fallback.Database)
export const GlyphDownload = /* @__PURE__ */ glyph('download', fallback.Download)
export const GlyphEllipsis = /* @__PURE__ */ glyph('ellipsis', fallback.Ellipsis)
export const GlyphExternalLink = /* @__PURE__ */ glyph('external-link', fallback.ExternalLink)
export const GlyphEye = /* @__PURE__ */ glyph('eye', fallback.Eye)
export const GlyphEyeOff = /* @__PURE__ */ glyph('eye-off', fallback.EyeOff)
export const GlyphFile = /* @__PURE__ */ glyph('file', fallback.File)
export const GlyphFileArchive = /* @__PURE__ */ glyph('file-archive', fallback.FileArchive)
export const GlyphFileAudio = /* @__PURE__ */ glyph('file-audio', fallback.FileAudio)
export const GlyphFileBox = /* @__PURE__ */ glyph('file-box', fallback.FileBox)
export const GlyphFileCode2 = /* @__PURE__ */ glyph('file-code2', fallback.FileCode2)
export const GlyphFileDiff = /* @__PURE__ */ glyph('file-diff', fallback.FileDiff)
export const GlyphFileImage = /* @__PURE__ */ glyph('file-image', fallback.FileImage)
export const GlyphFileSliders = /* @__PURE__ */ glyph('file-sliders', fallback.FileSliders)
export const GlyphFileSpreadsheet = /* @__PURE__ */ glyph(
  'file-spreadsheet',
  fallback.FileSpreadsheet,
)
export const GlyphFileText = /* @__PURE__ */ glyph('file-text', fallback.FileText)
export const GlyphFileType2 = /* @__PURE__ */ glyph('file-type2', fallback.FileType2)
export const GlyphFileVideo = /* @__PURE__ */ glyph('file-video', fallback.FileVideo)
export const GlyphFiles = /* @__PURE__ */ glyph('files', fallback.Files)
export const GlyphFilter = /* @__PURE__ */ glyph('filter', fallback.Filter)
export const GlyphFolder = /* @__PURE__ */ glyph('folder', fallback.Folder)
export const GlyphFolderCog = /* @__PURE__ */ glyph('folder-cog', fallback.FolderCog)
export const GlyphFolderKanban = /* @__PURE__ */ glyph('folder-kanban', fallback.FolderKanban)
export const GlyphFolderOpen = /* @__PURE__ */ glyph('folder-open', fallback.FolderOpen)
export const GlyphFolderTree = /* @__PURE__ */ glyph('folder-tree', fallback.FolderTree)
export const GlyphGauge = /* @__PURE__ */ glyph('gauge', fallback.Gauge)
export const GlyphGitBranch = /* @__PURE__ */ glyph('git-branch', fallback.GitBranch)
export const GlyphGitCommitHorizontal = /* @__PURE__ */ glyph(
  'git-commit-horizontal',
  fallback.GitCommitHorizontal,
)
export const GlyphGitMerge = /* @__PURE__ */ glyph('git-merge', fallback.GitMerge)
export const GlyphGithub = /* @__PURE__ */ glyph('github', fallback.Github)
export const GlyphGlobe = /* @__PURE__ */ glyph('globe', fallback.Globe)
export const GlyphGrid2X2 = /* @__PURE__ */ glyph('grid2-x2', fallback.Grid2X2)
export const GlyphGripVertical = /* @__PURE__ */ glyph('grip-vertical', fallback.GripVertical)
export const GlyphGripVerticalIcon = /* @__PURE__ */ glyph(
  'grip-vertical-icon',
  fallback.GripVerticalIcon,
)
export const GlyphHardDrive = /* @__PURE__ */ glyph('hard-drive', fallback.HardDrive)
export const GlyphHistory = /* @__PURE__ */ glyph('history', fallback.History)
export const GlyphHome = /* @__PURE__ */ glyph('home', fallback.Home)
export const GlyphInbox = /* @__PURE__ */ glyph('inbox', fallback.Inbox)
export const GlyphInfo = /* @__PURE__ */ glyph('info', fallback.Info)
export const GlyphItalic = /* @__PURE__ */ glyph('italic', fallback.Italic)
export const GlyphKeyboard = /* @__PURE__ */ glyph('keyboard', fallback.Keyboard)
export const GlyphLanguages = /* @__PURE__ */ glyph('languages', fallback.Languages)
export const GlyphLayers = /* @__PURE__ */ glyph('layers', fallback.Layers)
export const GlyphLayers3 = /* @__PURE__ */ glyph('layers3', fallback.Layers3)
export const GlyphLayoutGrid = /* @__PURE__ */ glyph('layout-grid', fallback.LayoutGrid)
export const GlyphLightbulb = /* @__PURE__ */ glyph('lightbulb', fallback.Lightbulb)
export const GlyphLink = /* @__PURE__ */ glyph('link', fallback.Link)
export const GlyphLink2 = /* @__PURE__ */ glyph('link2', fallback.Link2)
export const GlyphList = /* @__PURE__ */ glyph('list', fallback.List)
export const GlyphListFilter = /* @__PURE__ */ glyph('list-filter', fallback.ListFilter)
export const GlyphListPlus = /* @__PURE__ */ glyph('list-plus', fallback.ListPlus)
export const GlyphListTodo = /* @__PURE__ */ glyph('list-todo', fallback.ListTodo)
export const GlyphLoader2 = /* @__PURE__ */ glyph('loader2', fallback.Loader2)
export const GlyphLoader2Icon = /* @__PURE__ */ glyph('loader2-icon', fallback.Loader2Icon)
export const GlyphLoaderCircle = /* @__PURE__ */ glyph('loader-circle', fallback.LoaderCircle)
export const GlyphLockKeyhole = /* @__PURE__ */ glyph('lock-keyhole', fallback.LockKeyhole)
export const GlyphLockKeyholeOpen = /* @__PURE__ */ glyph(
  'lock-keyhole-open',
  fallback.LockKeyholeOpen,
)
export const GlyphMaximize = /* @__PURE__ */ glyph('maximize', fallback.Maximize)
export const GlyphMaximize2 = /* @__PURE__ */ glyph('maximize2', fallback.Maximize2)
export const GlyphMinimize2 = /* @__PURE__ */ glyph('minimize2', fallback.Minimize2)
export const GlyphMinus = /* @__PURE__ */ glyph('minus', fallback.Minus)
export const GlyphMinusIcon = /* @__PURE__ */ glyph('minus-icon', fallback.MinusIcon)
export const GlyphMonitor = /* @__PURE__ */ glyph('monitor', fallback.Monitor)
export const GlyphMoon = /* @__PURE__ */ glyph('moon', fallback.Moon)
export const GlyphMoreHorizontal = /* @__PURE__ */ glyph('more-horizontal', fallback.MoreHorizontal)
export const GlyphMousePointer2 = /* @__PURE__ */ glyph('mouse-pointer2', fallback.MousePointer2)
export const GlyphMoveHorizontal = /* @__PURE__ */ glyph('move-horizontal', fallback.MoveHorizontal)
export const GlyphPaintbrush = /* @__PURE__ */ glyph('paintbrush', fallback.Paintbrush)
export const GlyphPalette = /* @__PURE__ */ glyph('palette', fallback.Palette)
export const GlyphPanelLeft = /* @__PURE__ */ glyph('panel-left', fallback.PanelLeft)
export const GlyphPanelLeftClose = /* @__PURE__ */ glyph(
  'panel-left-close',
  fallback.PanelLeftClose,
)
export const GlyphPanelLeftOpen = /* @__PURE__ */ glyph('panel-left-open', fallback.PanelLeftOpen)
export const GlyphPanelRight = /* @__PURE__ */ glyph('panel-right', fallback.PanelRight)
export const GlyphPanelTop = /* @__PURE__ */ glyph('panel-top', fallback.PanelTop)
export const GlyphPanelsTopLeft = /* @__PURE__ */ glyph('panels-top-left', fallback.PanelsTopLeft)
export const GlyphPencil = /* @__PURE__ */ glyph('pencil', fallback.Pencil)
export const GlyphPlus = /* @__PURE__ */ glyph('plus', fallback.Plus)
export const GlyphRefreshCw = /* @__PURE__ */ glyph('refresh-cw', fallback.RefreshCw)
export const GlyphRepeat = /* @__PURE__ */ glyph('repeat', fallback.Repeat)
export const GlyphRotateCcw = /* @__PURE__ */ glyph('rotate-ccw', fallback.RotateCcw)
export const GlyphRows3 = /* @__PURE__ */ glyph('rows3', fallback.Rows3)
export const GlyphRuler = /* @__PURE__ */ glyph('ruler', fallback.Ruler)
export const GlyphScan = /* @__PURE__ */ glyph('scan', fallback.Scan)
export const GlyphScanText = /* @__PURE__ */ glyph('scan-text', fallback.ScanText)
export const GlyphSearch = /* @__PURE__ */ glyph('search', fallback.Search)
export const GlyphSearchIcon = /* @__PURE__ */ glyph('search-icon', fallback.SearchIcon)
export const GlyphSettings = /* @__PURE__ */ glyph('settings', fallback.Settings)
export const GlyphSettings2 = /* @__PURE__ */ glyph('settings2', fallback.Settings2)
export const GlyphShapes = /* @__PURE__ */ glyph('shapes', fallback.Shapes)
export const GlyphShieldAlert = /* @__PURE__ */ glyph('shield-alert', fallback.ShieldAlert)
export const GlyphSmartphone = /* @__PURE__ */ glyph('smartphone', fallback.Smartphone)
export const GlyphSparkles = /* @__PURE__ */ glyph('sparkles', fallback.Sparkles)
export const GlyphSquarePen = /* @__PURE__ */ glyph('square-pen', fallback.SquarePen)
export const GlyphStar = /* @__PURE__ */ glyph('star', fallback.Star)
export const GlyphStickyNote = /* @__PURE__ */ glyph('sticky-note', fallback.StickyNote)
export const GlyphSun = /* @__PURE__ */ glyph('sun', fallback.Sun)
export const GlyphTag = /* @__PURE__ */ glyph('tag', fallback.Tag)
export const GlyphTerminal = /* @__PURE__ */ glyph('terminal', fallback.Terminal)
export const GlyphTextCursorInput = /* @__PURE__ */ glyph(
  'text-cursor-input',
  fallback.TextCursorInput,
)
export const GlyphTrash2 = /* @__PURE__ */ glyph('trash2', fallback.Trash2)
export const GlyphTriangleAlert = /* @__PURE__ */ glyph('triangle-alert', fallback.TriangleAlert)
export const GlyphUnderline = /* @__PURE__ */ glyph('underline', fallback.Underline)
export const GlyphUndo = /* @__PURE__ */ glyph('undo', fallback.Undo)
export const GlyphUpload = /* @__PURE__ */ glyph('upload', fallback.Upload)
export const GlyphX = /* @__PURE__ */ glyph('x', fallback.X)
export const GlyphXIcon = /* @__PURE__ */ glyph('x-icon', fallback.XIcon)
export const GlyphZoomIn = /* @__PURE__ */ glyph('zoom-in', fallback.ZoomIn)
export const GlyphZoomOut = /* @__PURE__ */ glyph('zoom-out', fallback.ZoomOut)
