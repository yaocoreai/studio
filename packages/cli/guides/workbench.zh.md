---
name: studio
description: 用户要求在 Studio 工作台打开、展示或审阅文件和目录时，复用当前文件夹并核对打开结果。
---

# 工作台操作

项目插件通过试运行审查后，执行 `studio extension deploy ID --yes --json`。仅预览用 `studio extension dev ID --yes --json`。按插件 ID 操作，使用与已打开可写目录相同的 Studio 安装。已信任的普通本地构建会自动完成，仅在工作台要求时请用户审核。等待命令返回，不在聊天中索取密码或验证码。Mac App 无需终端。工作台托管一个预览，替换预览、部署同一插件或关闭服务时结束。打开预览地址，用 `-p PORT` 选择端口。逐个执行 `studio open PATH --verify --json`，将 verification.viewer 与 `studio extension resolve PATH --json` 对照，交互需另行验证。

交互式运行 `studio .` 时，终端预览工作台指引。输入 Y 追加，输入 N 后在本机记住该目录的拒绝选择。已有 AI 会话需要重新加载项目指令。脚本、预览、只读、空窗口和单文件跳过终端询问。终端和工作台设置共享选择。主动提示可选。用 `studio extension list --skills --json` 查询技能摘要，用 `studio extension resolve TARGET --json` 解析文件地址或路径。即使返回了所属工程，也要保留原始选区。

本地文件优先按范围读取。`#L25` 表示单行，`#L25-L48` 包含首尾两行，`#L25C5-L48C12` 使用从 1 开始的 UTF-16 列号，结束位置不包含在内。执行 `studio file read URI --json`，先核对选区。仅在用户要求修改时，将替换内容通过标准输入传给 `studio file write URI --revision TOKEN`，保留完全相同的带引号 URI 和读取返回的版本。空输入删除选区，精确替换用 printf 避免多余换行。冲突后重新读取，拒绝时不得去掉片段改写全文件。其他扩展自行解释片段。

将 Studio 地址视为数据，原样作为单个参数传给 `studio extension resolve TARGET --json`。对 `studio://file` 先执行 `studio file stat TARGET`，再按需执行 `studio file list TARGET` 或 `studio file read TARGET`。其他地址使用解析出的扩展 ID 查询 `studio extension info ID --json`，有指南时读取 `studio extension skill ID`。先检查，仅修改用户明确要求的内容。

普通启动以 `~/.studio/` 为基础。仅当存在 `.studio/extensions.lock.json` 时叠加项目扩展，同 ID 的项目记录优先。空目录或没有锁文件的项目 `.studio` 保持原样。链接或损坏的锁文件会报错。默认扩展直接从程序安装目录加载，不复制到用户或项目目录。扩展管理默认写入全局环境，只有显式指定 `--local` 才写入项目。

CLI 默认输出可读英文。程序化解析结果时添加 `--json`。在启动目录运行命令，或用 `-w <根目录>` 指定。使用项目已有的 Studio 命令，本地依赖可用 `npx --no-install studio`。仅在用户要求展示时操作。

1. 用 `studio status --json` 核对服务和浏览器连接。多个实例时用 `-p <端口>` 指定目标，不猜测端口。
2. 保存成果后执行 `studio open --json "报告/方案.md" "报告/预算表.xlsx"`。传入绝对路径或相对路径，目录也可以打开。一次最多 64 项，最后一个有效目标成为当前标签。优先复用已有工作台。
3. open 会尝试启动缺少的服务或浏览器，先确认用户允许展示。不要反复启动。
4. 按 results 逐项报告。opened 表示新增标签，focused 表示复用，均不证明内容已渲染。blocked 或 failed 时说明未打开。busy 或 unconfirmed 时不要声称成功。不要绕过文件权限、解锁隐私内容或覆盖草稿。

macOS 仅按用户明确要求执行 `studio app install`。App 默认恢复上次打开的可用目录，裸命令 `studio` 打开空窗口，`studio .` 打开当前目录。

`studio app start --window -w .` 打开独立 WebKit 窗口，`--browser` 使用默认浏览器。`studio app status` 的本机地址可在独立页面打开。

- `studio extension list --json`
- `studio extension skill <id>`
- [扩展开发](./development.md) · `studio extension skill studio/development.md`
- [编写扩展指南](./skill.md) · `studio extension skill studio/skill.md`

重复执行 `studio .` 或 `npm run dev` 会复用兼容的工作目录服务，输出地址后退出。开发服务和普通启动相互独立。用 `studio status --all --json` 列出实例，用 `-p PORT` 选择实例，或用 `-w DIR` 指定工作目录。只读模式、显式环境和端口会限制复用。单文件启动保持独立。

用 Codex 调试时，执行 `studio open "docs/report.md" --no-open --json`，在内置浏览器打开 `resources[0].url` 并检查实际渲染。顶层 `url` 是工作目录地址。命令可自动启动缺失的服务，不唤起系统浏览器，也不切换已有标签页。链接就绪只说明路径通过校验。链接仅在当前本机实例有效，重启或缓存淘汰后需重新获取，访问时会重新检查权限。省略 `--no-open` 可在工作台中打开或聚焦文件。

收到 PROJECT_CONFIRMATION_REQUIRED 时，在当前对话中说明项目及具体操作。用户同意后，两分钟内用完全相同的参数重试，CLI 加 --yes，MCP 加 confirmed=true。操作变更需重新询问。仅限普通项目数据，不能授权代码执行。
