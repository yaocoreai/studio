// Shared by the file viewer and opaque-origin documents. Keep specificity low
// so an author's stylesheet can override individual defaults.
export const documentStyles = `
:where(.markdown-preview) {
  box-sizing: border-box;
  width: 100%;
  padding: 16px 45px 45px;
  font: var(--studio-font)/1.85 system-ui, sans-serif;
  overflow-wrap: anywhere;
}
@media (max-width: 760px) {
  :where(.markdown-preview) { padding: 16px 18px 18px; }
}
:where(.markdown-preview) :is(h1,h2,h3,h4,h5,h6) {
  font-weight: 600;
  letter-spacing: normal;
  line-height: 1.35;
}
:where(.markdown-preview :is(h1,h2,h3,h4,h5,h6)) { margin: 1.35em 0 .55em; }
:where(.markdown-preview) h1 { font-size: 2em; }
:where(.markdown-preview) h2 { font-size: 1.55em; }
:where(.markdown-preview) h3 { font-size: 1.25em; }
:where(.markdown-preview) :is(h4,h5,h6) { font-size: 1em; }
:where(.markdown-preview :is(p,ul,ol,blockquote,pre)) { margin: 1em 0; }
:where(.markdown-preview :is(ul,ol)) { padding: 0 0 0 1.5em; }
:where(.markdown-preview ul) { list-style: disc; }
:where(.markdown-preview ol) { list-style: decimal; }
:where(.markdown-preview li :is(ul,ol)) { margin: 0; }
:where(.markdown-preview blockquote) {
  padding-left: 1em;
  border-left: 3px solid var(--line);
  color: var(--muted);
}
:where(.markdown-preview a) { color: var(--link); text-decoration: underline; }
:where(.markdown-preview :is(code,pre)) {
  font-family: ui-monospace, monospace;
  font-size: 1em;
  background: var(--hover);
}
:where(.markdown-preview code) { padding: .12em .3em; border-radius: 4px; }
:where(.markdown-preview pre) { padding: 16px; overflow: auto; border-radius: 6px; }
:where(.markdown-preview pre code) { padding: 0; background: transparent; }
:where(.markdown-preview table) { border-collapse: collapse; width: 100%; margin: 1em 0; }
:where(.markdown-preview .document-table-scroll) { max-width: 100%; min-width: 0; overflow-x: auto; margin: 1em 0; }
:where(.markdown-preview .document-table-scroll > table) { width: max-content; min-width: 100%; margin: 0; }
:where(.markdown-preview .document-table-scroll :is(th,td)) { min-width: 8em; max-width: 32em; }
:where(.markdown-preview :is(th,td)) { border: 1px solid var(--line); padding: .4em .75em; }
:where(.markdown-preview th) { background: var(--hover); font-weight: 600; }
:where(.markdown-preview tbody > tr:nth-child(even)) { background: color-mix(in srgb, var(--hover) 55%, var(--surface)); }
:where(.markdown-preview hr) { margin: 1.5em 0; border: 0; border-top: 1px solid var(--line); }
:where(.markdown-preview img) { display: block; max-width: 100%; height: auto; }
:where(.markdown-preview > :first-child) { margin-top: 0; }
`
