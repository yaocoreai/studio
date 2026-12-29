export const styles = `
.git-workspace {
  --rule: var(--keyline);
  --sub: var(--muted);
  --add: var(--status-success);
  --remove: var(--status-error);
  --selected: color-mix(in srgb, var(--ink) 9%, var(--surface));
  height: 100dvh; overflow: hidden; display: flex; flex-direction: column;
  font-size: 13px; background: var(--surface); color: var(--ink);
}
.git-workspace * { min-width: 0; box-sizing: border-box }
.git-workspace :is(code, time) { font-variant-numeric: tabular-nums }
.git-workspace code { font-size: 12px }
.git-workspace svg { flex-shrink: 0 }
.git-workspace :is(header, nav, .git-bar, .git-row, .git-path, .git-stats, .git-section, .git-compose, .git-title) {
  display: flex; align-items: center; gap: 8px;
}
.git-workspace header { padding: 10px 16px 5px; flex-wrap: wrap }
.git-workspace .git-title { font-size: 15px; font-weight: 650; max-width: 100% }
.git-workspace .git-clip { overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.git-workspace .git-branch { font-size: 12px; font-weight: 500; background: var(--hover); border-radius: 5px; padding: 3px 8px; max-width: 45% }
.git-workspace .secondary-text, .git-workspace time { color: var(--sub); font-size: 12px }
.git-workspace .git-sync { gap:2px; max-width:100% }
.git-workspace .git-sync button { padding-inline:7px }
.git-operation { display:flex; gap:12px; align-items:center; width:100% }
.git-operation > div { flex:1; min-width:0; overflow-wrap:anywhere }
.git-operation [data-slot=progress] { margin-top:4px }
.git-workspace .git-progress { padding:6px 16px; font-size:12px; flex:none }
.git-workspace .git-push { margin-inline-start: auto }
.git-workspace nav { border-bottom: var(--rule); overflow-x: auto; padding: 0 12px; gap: 4px; flex-shrink: 0 }
.git-workspace nav .btn { border-radius: 0; height: 38px; border-bottom: 2px solid transparent; padding: 0 10px; font-size: 13px; color: var(--sub) }
.git-workspace nav .btn[aria-pressed=true] { box-shadow: none; border-color: var(--ink); color: var(--ink); font-weight: 600 }
.git-workspace .git-count { font-size: 11px; font-weight: 500; font-variant-numeric: tabular-nums; padding: 1px 6px; border-radius: 9px; background: var(--hover); color: var(--sub) }
.git-workspace .git-scroll { overflow: auto; flex: 1; overscroll-behavior: contain }
.git-workspace .git-bulk { position:sticky; top:0; z-index:1; flex-wrap:wrap; background:var(--surface) }
.git-workspace .git-row[data-picked=true] { background:var(--selected) }
.git-workspace .git-section { font-size: 12px; font-weight: 600; padding: 8px 16px; background: var(--paper); border-bottom: var(--rule) }
.git-workspace .git-row { padding: 6px 16px; min-height: 38px; border-bottom: var(--rule); gap: 10px }
.git-workspace .git-row:hover { background: color-mix(in srgb, var(--hover) 55%, transparent) }
.git-workspace .git-path { flex: 1; flex-wrap: wrap; gap: 2px 7px; overflow-wrap: anywhere; white-space: pre-wrap }
.git-workspace .git-path bdi { font-weight: 500 }
.git-workspace .git-stats { font-size: 12px; gap: 8px; flex-shrink: 0 }
.git-workspace .plus { color: var(--add) }
.git-workspace .minus { color: var(--remove) }
.git-workspace .git-compose { padding: 12px 16px; border-top: var(--rule); flex-wrap: wrap }
.git-workspace .git-compose input { flex: 1 1 155px }
.git-workspace .git-compose .btn { max-width: 100%; white-space: normal; height: auto; min-height: 32px }
.git-workspace .git-notice { padding: 16px; color: var(--sub); text-align: center }
.git-workspace .history-grid { display: grid; grid-template-columns: clamp(248px, 37%, 406px) minmax(0,1fr); grid-template-rows: minmax(0,1fr); flex: 1 }
.git-workspace .git-pane { display: flex; flex-direction: column; overflow: hidden }
.git-workspace .git-log { border-right: var(--rule) }
.git-workspace .git-filter { padding: 10px 14px; border-bottom: var(--rule); flex-shrink: 0 }
.git-workspace .git-filter input { height: 30px; font-size: 12px; flex: 1 }
.git-workspace .git-entry { width: 100%; justify-content: start; height: 38px; gap: 8px; padding: 0 15px; border-radius: 0; font-weight: 400 }
.git-workspace .git-entry[aria-pressed=true] { background: var(--selected); box-shadow: inset 3px 0 var(--ink) }
.git-workspace .git-entry[aria-pressed=true] code { font-weight: 650 }
.git-workspace .git-entry svg:where(:not([data-git-tone])) { color: var(--sub) }
.git-workspace .git-head { font-size: 10px; line-height: 16px; border-radius: 4px; padding: 0 5px; color: var(--add); background: color-mix(in srgb, var(--add) 10%, transparent); font-weight: 600 }
.git-workspace .git-summary { padding: 16px; border-bottom: var(--rule); display: grid; gap: 10px }
.git-workspace .git-summary .git-bar { flex-wrap: wrap }
.git-workspace .git-summary code { user-select: all; overflow-wrap: anywhere }
.git-workspace .git-meter { height: 4px; display: flex; gap: 2px; overflow: hidden; border-radius: 4px }
.git-workspace .git-meter i { background: var(--add) }
.git-workspace .git-meter i.removed { background: var(--remove) }
.git-workspace .git-clean { gap: 10px; display: grid; justify-items: center; align-content: center; flex: 1; color: var(--sub) }
.git-workspace .git-clean svg { color: var(--add) }
.git-workspace .git-wrap { flex-wrap: wrap; overflow-wrap: anywhere }
.git-workspace .git-status { font-weight: 650; min-width: 16px }
.git-workspace .git-scroll, .git-workspace .history-grid, .git-workspace .git-pane { min-height: 0 }
@media (max-width: 630px) {
  .git-workspace .history-grid { grid-template-columns: minmax(0,1fr); grid-template-rows: minmax(0, 38%) minmax(0,1fr) }
  .git-workspace .git-log { border-right: none; border-bottom: var(--rule) }
  .git-workspace .git-summary { padding: 10px 12px; gap: 6px }
  .git-workspace .git-filter { padding: 6px 10px }
  .git-workspace .git-row { padding: 6px 10px; gap: 6px }
  .git-workspace nav { padding: 0 6px; gap: 0 }
  .git-workspace nav .btn { padding: 0 8px; font-size: 12px }
  .git-workspace header { padding: 7px 10px; gap: 6px }
  .git-workspace .git-upstream { display: none }
  .git-workspace .git-path { flex-direction: column; align-items: start }
}
@media (max-width: 460px) {
  .git-workspace nav svg, .git-workspace .refresh-text { display: none }
  .git-workspace .git-title { max-width: 45% }
  .git-workspace .git-row .btn { padding-inline: 6px; font-size: 12px }
}
@media (max-height: 440px) {
  .git-workspace { overflow: auto }
  .git-workspace .history-grid { flex: none; min-height: 510px }
  .git-workspace > .git-scroll { flex: none; overflow: visible }
}
.git-workspace .git-entry { display:flex; height:60px; padding:0 10px; text-align:left; overflow:hidden }
.git-workspace .git-graph { max-width:32%; flex:none }
.git-workspace .git-caption { flex:1; display:grid; gap:4px }
.git-caption > *, .git-workspace .git-head { white-space:nowrap; overflow:hidden; text-overflow:ellipsis }
.git-workspace .git-badges { display:flex; gap:4px; align-items:center; max-width:38%; overflow:hidden }
.git-workspace .git-head { flex:none; max-width:100%; background:color-mix(in srgb,currentColor 9%,transparent) }
.git-workspace .git-head[data-ref=heads] { background:transparent; box-shadow:inset 0 0 0 1px currentColor }
.git-workspace .git-head[data-ref=remotes], .git-workspace [data-git-tone=info] { color:var(--status-info) }
.git-workspace .git-head[data-ref=tags], .git-workspace [data-git-tone=accent] { color:var(--status-accent) }
.git-workspace [data-git-tone=success] { color:var(--status-success) }
.git-workspace [data-git-tone=warning] { color:var(--status-warning) }
.git-workspace [data-git-tone=error] { color:var(--status-error) }
.git-workspace [data-git-tone=neutral] { color:var(--status-neutral) }
.git-workspace .git-status { display:inline-flex; gap:4px; align-items:center; flex:none }
.git-workspace .git-row[data-conflict=true] { background:color-mix(in srgb,var(--remove) 7%,transparent) }
.git-caption small { color:var(--sub); font-size:11px }
.git-workspace .git-summary { max-height:48%; overflow:auto; overflow-wrap:anywhere; flex:none }
.git-workspace .git-message { overflow-wrap:anywhere; max-height:16vh; overflow:auto; white-space:pre-wrap; user-select:text }
.git-workspace .git-open { width:100%; border-radius:0; text-align:left; font-weight:400 }
.git-open[aria-expanded=true], .git-diff button[aria-pressed=true] { background:var(--selected) }
.git-diff .git-bar { padding:5px 12px; justify-content:end }
.diff-lines { overflow:auto; max-height:42vh; font:12px/21px ui-monospace,monospace; user-select:text; border-block:var(--rule) }
.diff-lines .paired { display:grid; grid-template-columns:1fr 1fr }
.diff-lines .paired > div + div { border-left:var(--rule) }
.diff-lines :is(.single,.paired)>div { white-space:pre-wrap; overflow-wrap:anywhere; tab-size:4; padding-left:7ch; text-indent:-7ch; min-height:21px }
.diff-lines .single>div { padding-left:12ch; text-indent:-12ch }
.diff-lines :is(span,i) { display:inline-block; text-indent:0; text-align:right; width:5ch; padding-right:1ch; color:var(--sub); user-select:none; font-style:normal }
.diff-lines i { width:2ch }
.diff-lines .insert { background:color-mix(in srgb,var(--add) 13%,transparent) }
.diff-lines .delete { background:color-mix(in srgb,var(--remove) 13%,transparent) }
.diff-lines .insert i { color:var(--add) }
.diff-lines .delete i { color:var(--remove) }
.diff-lines .insert { color:var(--add) }
.diff-lines .delete { color:var(--remove) }
.diff-lines mark { color:inherit; background:color-mix(in srgb,currentColor 16%,var(--surface)); font-weight:600 }
.diff-lines [data-marker=true] { color:var(--status-warning); background:color-mix(in srgb,currentColor 10%,transparent) }
.diff-gap { color:var(--sub); text-align:center; background:var(--selected) }
`
