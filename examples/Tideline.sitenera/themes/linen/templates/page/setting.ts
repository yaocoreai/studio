import { defineTemplate } from "@sitenera/runtime/theme/define.ts"
export default defineTemplate({
  label: "Page",
  settings: [],
  messages: [],
  slots: [{ key: "page.main", label: "Main", scope: "page", groups: ["page"], min: 0 }],
})
