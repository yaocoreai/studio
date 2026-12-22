const languages: Record<string, string> = {
  js: 'javascript',
  jsx: 'javascript',
  mjs: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  svg: 'xml',
  htm: 'html',
  vue: 'html',
  py: 'python',
  rs: 'rust',
  sh: 'shell',
  yml: 'yaml',
  h: 'cpp',
  '': 'plaintext',
  txt: 'plaintext',
  csv: 'plaintext',
  log: 'plaintext',
  md: 'markdown',
  mdx: 'markdown',
  toml: 'ini',
}
export function codeLanguage(ext: string) {
  const key = ext.slice(1).toLowerCase()
  return languages[key] ?? key
}
