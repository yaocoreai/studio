export const styles = /* CSS */ `
.gallery {
  display:flex; min-height:0; height:100%; padding:0; background:var(--surface); font-size:13px;
  --inset:clamp(16px,2.3vw,32px); --gap:14px; --sample:120px;
}
.gallery-sidebar {width:202px;flex:none;border-right:1px solid var(--line);background:var(--paper);padding:18px 12px 12px;display:flex;flex-direction:column;overflow:auto}
.gallery-search {position:relative;display:flex;align-items:center;margin-bottom:19px}
.gallery-search svg {position:absolute;left:11px;color:var(--muted)}
.gallery-search input {padding:8px 9px 8px 34px;background:var(--surface);border-radius:7px}
.gallery-search input::placeholder,.gallery .input::placeholder {color:var(--muted);opacity:.9}
.gallery-sidebar nav {display:grid;grid-template-columns:minmax(0,1fr);gap:5px;margin-bottom:36px}
.gallery-sidebar nav .btn {width:100%;justify-content:start;gap:10px;height:32px;font-size:13px;padding:0 12px; border-radius:7px}
@media(min-width:851px){
 .gallery-sidebar nav .btn {display:grid;grid-template-columns:16px minmax(0,1fr) 2ch;gap:6px;padding:5px 8px;min-width:0;height:auto;min-height:32px;text-align:left}
 .gallery-sidebar nav .btn span {white-space:normal;overflow-wrap:anywhere;line-height:16px}
}
.gallery-sidebar .btn small {margin-left:auto;font:12px var(--font-mono);color:var(--muted)}
.gallery-sidebar .btn[aria-pressed=true] small {color:var(--ink)}
.gallery-brand {display:flex;gap:9px;align-items:center;margin-top:auto;border-top:1px solid var(--line);padding:18px 10px 4px;color:var(--muted);font:13px ui-monospace,monospace}
.gallery-body {flex:1;display:flex;flex-direction:column;min-width:0;min-height:0}
.gallery-top {display:flex;justify-content:space-between;gap:10px;align-items:center;flex-wrap:wrap;padding:14px var(--inset);border-bottom:1px solid var(--line);background:var(--surface)}
.gallery-top h1 {display:flex;align-items:center;gap:12px;font-size:20px;letter-spacing:-.04em}
.gallery-top h1 small {font:500 12px var(--font-mono);color:var(--ink);background:var(--hover);padding:3px 7px;border-radius:6px}
.gallery-top [role=toolbar] {gap:6px}
.gallery-top [role=toolbar] .btn:last-child {border:1px solid var(--line);margin-left:5px}
.gallery-scroll {padding:0 var(--inset) 64px;overscroll-behavior:contain}
.gallery-page {margin:0 auto;width:100%;container-type:inline-size}
.gallery-page[data-mobile=true] {width:min(100%,360px)}
.gallery-page > section {margin:20px 0 28px}
.gallery-page > section > h2 {display:flex;align-items:center;margin:0 0 15px;font-size:15px;gap:10px}
.gallery-page > section > h2 svg {color:var(--link)}
.gallery-page > section > h2 small {font:12px var(--font-mono);color:var(--muted);background:none;padding:0}
.gallery-page > section > h2::after {content:'';height:1px;flex:1;background:var(--line);margin-left:6px}
.gallery-grid {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--gap)}
.gallery-card {padding:0;gap:0;min-width:0;display:flex;flex-direction:column;background:var(--surface);border:1px solid var(--line);border-radius:9px;box-shadow:0 1px 2px #00000006;overflow:hidden}
.gallery-card[data-wide=true] {grid-column:1/-1}
.gallery-card:focus-within {border-color:var(--link)}
.gallery-label {display:flex;padding:8px 10px 8px 14px;align-items:center;column-gap:5px;border-bottom:1px solid var(--line)}
.gallery-label h3 {font-size:14px;margin-right:5px;letter-spacing:-.01em}
.gallery-label code,.gallery-source code {font:12px var(--font-mono);color:var(--muted);overflow-wrap:anywhere}
.gallery-label .icon {color:var(--muted);width:26px;height:26px}
.gallery-label .icon[aria-pressed=true] {color:var(--ink)}
.gallery-label .icon svg {width:14px;height:14px}
.gallery-stage {
 flex:1;display:flex;flex-wrap:wrap;align-items:center;align-content:center;justify-content:center;gap:10px;padding:18px clamp(14px,2cqw,24px);
 min-height:var(--sample);background:var(--surface);
}
.gallery-stage, .component-doc > .gallery-card:not([data-demo]) {
 font-size:var(--studio-font);line-height:1.5;overflow-wrap:normal;
}
.gallery-stage > :where(*) {min-width:0;max-width:100%}
.gallery-stage > .demo-stack {max-width:340px}
.gallery-card[data-wide=true] .gallery-stage > .demo-stack {max-width:100%}
.gallery-source {padding:12px 16px;display:flex;gap:10px;flex-wrap:wrap;border-top:1px solid var(--line)}
.gallery-source code {padding:3px 6px;background:var(--hover);border-radius:4px}
.demo-stack {display:grid;grid-template-columns:minmax(0,1fr);width:100%;gap:10px;min-width:0}
.demo-row,.demo-line,.demo-tools {display:flex;align-items:center;gap:10px}
.demo-row {flex-wrap:wrap}
.demo-line {justify-content:space-between;min-width:0}
.demo-pair {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(145px,100%),1fr));gap:10px;width:100%}
.demo-stack > small {color:var(--muted);font-size:var(--studio-caption)}
.demo-tools {padding:4px;background:var(--surface);border:1px solid var(--line);border-radius:8px;gap:4px}
.demo-swatch {height:23px;width:23px;border:1px solid #0002;border-radius:50%}
.demo-shell,.gallery-workbench {background:var(--surface);border:1px solid var(--line);border-radius:8px;width:100%;overflow:hidden}
.gallery-workbench .topnav {padding:7px;border-bottom:1px solid var(--line)}
.gallery-workbench [role=tabpanel] > div > div:last-child {flex:1}
.demo-line progress {width:100%;accent-color:var(--blue)}
.demo-art {overflow:hidden;display:flex;align-items:center;justify-content:center;color:#181713;border-radius:6px}
.demo-art span {font-size:42px;letter-spacing:-4px;font-weight:850;transform:rotate(-12deg)}
.demo-art b {position:absolute;right:8px;bottom:5px;font-size:10px}
.demo-code,.demo-markdown,.demo-stack .tiptap {border-radius:7px;border:1px solid var(--line);background:var(--surface);padding:12px;width:100%;overflow:auto;min-height:100px}
.demo-code {padding:0;height:180px;overflow:hidden}
.demo-stack .tiptap ul {list-style:disc;padding-left:20px}
.gallery-palette {display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(87px,1fr));width:100%}
.gallery-palette span {display:block;height:55px;border:1px solid var(--line);border-radius:6px;margin-bottom:8px}
.gallery-palette code {font-size:12px}
html[data-density=compact] .gallery {--gap:10px;--sample:102px}
html[data-density=compact] .gallery-stage {padding-block:16px}
.demo-pair [data-slot=select-trigger] {width:100%}
@container (min-width:1090px) { .gallery-grid {grid-template-columns:repeat(3,minmax(0,1fr))} }
@container (max-width:680px) {
 .gallery-grid {grid-template-columns:minmax(0,1fr)}
 .gallery-label {flex-wrap:wrap;row-gap:5px;padding:10px 12px}
 .gallery-label h3 {font-size:14px}
 .gallery-label code {font-size:11px}
 .gallery-stage {padding-inline:14px}
}
@media(max-width:850px){
 .gallery {flex-direction:column;--inset:14px;--sample:110px}
 .gallery-sidebar {width:100%;padding:9px 14px;overflow:visible;border-right:0;border-bottom:1px solid var(--line)}
 .gallery-brand {display:none}
 .gallery-sidebar nav {display:flex;overflow:auto;margin:0;scrollbar-width:none}
 .gallery-sidebar nav .btn {min-height:31px;width:auto;font-size:13px}
 .gallery-search {margin-bottom:8px}
 .gallery-search input {padding-block:6px}
 .gallery-top {padding:9px var(--inset)}
 .gallery-top h1 {font-size:15px;gap:6px}
 .gallery-top [role=toolbar] {gap:2px}
 .gallery-top [role=toolbar] .btn:last-child {padding:0 6px}
 .gallery-page > section {margin:16px 0}
}

.gallery-link {text-align:start;cursor:pointer;font-weight:600}
.gallery-link span {color:var(--muted)}
.gallery-link:hover,.gallery-link:focus-visible {color:var(--link);text-decoration:underline}
.gallery-page:has(.gallery-back) {max-width:960px;margin:auto}
.gallery-page:has(.gallery-back)>h1 {font-size:24px;font-weight:650;margin:16px 0}
.component-doc {min-width:0;overflow-wrap:anywhere;line-height:1.65;font-size:14px}
.component-doc > h2 {font-size:18px;font-weight:600;margin:28px 0 10px}
.component-doc > section > h3 {font:600 14px var(--font-mono);margin-top:20px}
.component-doc>p {margin:12px 0}
.component-doc>p code {font-size:13px;background:var(--hover);padding:2px 4px;border-radius:4px}
.component-doc > pre, .component-doc > section > pre {max-width:100%;overflow:auto;background:var(--paper);padding:16px;border:1px solid var(--line);border-radius:10px;font:12px/1.65 var(--font-mono);margin:10px 0 20px}
.component-doc > .gallery-card {margin:16px 0;min-width:0;max-width:100%}
.component-doc > .gallery-card:not([data-demo]) {padding:18px}
.component-doc > .gallery-card > .gallery-stage {overflow:auto;justify-content:flex-start}
`
