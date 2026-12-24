---
name: studio
description: 用户要求在 Studio 工作台打开、展示或审阅文件和目录时，复用当前文件夹并核对打开结果。
---

# 工作台操作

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
