---
name: studio-skill-dev
description: 编写、验证和打包 Studio 技能及其配套资源。
---

# 技能开发

在根目录 `AGENTS.md` 直接按名称和描述匹配任务，匹配后才运行 `studio skill show <id>`。每条描述最多 120 个字符。只把可公开的用途写入技能元数据。索引不含技能正文、安装路径或插件接口清单。`studio skill active --json` 保留作诊断，日常无需预查。

项目选择和取消、技能启停、更新、回退、卸载会重建当前工作目录的有效技能索引。全部停用后保留空标记。请把个人指引写在标记外，区块内部由 Studio 管理。全局环境变更不扫描其他项目。其他已接入项目在下次可写启动时自动刷新已有索引，无需再次执行 `studio init`。未接入、只读、预演和插件预览不写入。内容未变时保留文件时间戳，卸载只移除索引条目，保留项目选择记录。使用显式环境时，刷新和读取应使用相同的环境参数。

在设置的「技能」或「插件」中直接打开扩展，核对类型、来源（官方、社区、自行维护）和安装范围。开发预览与本地部署标为自行维护，普通安装包标为社区。默认合并时同类型同 ID 只列项目版本，检查被覆盖的全局版本及停用后不回退。技能正文可直接预览，接入和选择在该技能详情完成。插件开关作用于所属环境。标签不授予信任。

1. 从用户的实际请求提取触发条件和交付物。只有提供界面或宿主行为时才需要配套插件。给技能分配独立的小写短横线 ID。
2. 在包根创建以下三份文件，以 report-review 为例。同步修改 ID、版本和说明。

package.json
```json
{"name":"studio-skill-report-review","version":"1.0.0","files":["skill.json","SKILL.md","references","scripts","templates"],"studio":{"type":"skill","manifest":"skill.json"}}
```

skill.json
```json
{"id":"report-review","type":"skill","apiVersion":1,"version":"1.0.0","title":"报告复核","description":"核对报告中的统计口径与合计。"}
```

SKILL.md
```markdown
---
name: report-review
description: 用户要求复核报告时，检查统计口径和合计并列出差异。
---

按时间范围和单位分组，逐组重算合计。报告原值、计算值和行号，缺少依据时标明无法核对。
```

3. 正文保留决策步骤与验收条件。用相对链接按需加载 references，重复计算可放入 scripts，输出样板放入 templates。说明脚本输入、输出和副作用，禁止携带凭据、真实样本或要求绕过文件权限。
4. 用 npm pack --dry-run 检查文件列表，再用 npm pack 生成包。仅在隔离的临时 HOME 和临时工作空间执行 studio skill install ./包名.tgz --local，用 studio skill list --local 检查。测试匹配请求、无关请求、缺失输入和启停。外部 AI 的技能链接需另行授权，不自动修改项目指引或发布。

## 项目选择与上下文预算

全局安装使用 --global，项目安装使用 --local。仅在用户明确接入后选择技能。在临时项目用 `studio init`、`studio skill select <id>` 和 `studio skill active --json` 验证来源。匹配时才执行 `studio skill show <id>`，用 `studio skill unselect <id>` 验证正文被拒绝，并核对另一项目与环境开关未改变。环境禁用或待信任时先确认来源，不自动授权。把大段资料移至 references，插件细节按需用 `studio plugin interfaces <id> --json` 查询。

## 按需使用插件能力

技能正文只写能力发现步骤和验收条件。按需运行 studio docs service interactive-document.list-tasks --json，核对版本、输入、权限与副作用。查询文档不会授予技能执行权。禁止把完整目录注入 AGENTS.md，禁止通过私有端点获取原文。

## 快捷键

技能只描述操作意图。引用插件命令前先核对声明，向用户说明可在设置的快捷键页查看实际映射。不要把按键当作权限，也不要模拟确认。

`studio docs keybindings --json`

主键用 `primary` 或 `keys`，备用键用 `secondary`，例如 `Leader J`。两列共用一次注册。核对当前项目的映射和前缀，避免假设默认按键始终有效。
