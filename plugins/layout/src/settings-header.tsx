export const pageDescriptions: Record<string, string> = {
  'appearance': 'Customize the interface language, theme, icons, fonts and display options.',
  'general': 'View workbench information and manage authentication and AI discovery.',
  'keys': 'Manage keyboard shortcuts, key sequences and the time between keystrokes.',
  'type-mappings': 'Choose default plugins for opening, creating and converting files and folders.',
  'file-rules': 'Manage read-only and deletion protection, hidden items, search and indexing exclusions.',
  'contracts': 'Review plugin contracts and choose service providers.',
  'help': 'Browse user guides, developer documentation and public APIs.',
  'about': 'View the current version, release highlights and project links.',
}

export function SettingsPageHeader({ title, description, count }: {
  title: string
  description: string
  count?: number
}) {
  return (
    <div className="settings-page-header mb-5 grid min-w-0 gap-1">
      <h3 className="mb-0!">
        {title}
        {count !== undefined && <span className="text-sm font-normal text-muted-foreground"> · {count}</span>}
      </h3>
      <div className="text-sm leading-relaxed text-muted-foreground wrap-anywhere">{description}</div>
    </div>
  )
}
