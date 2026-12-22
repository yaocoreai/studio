---
name: studio-workbench
description: 用户要求在 Studio 工作台打开、展示或审阅文件和目录时，复用当前工作空间并核对打开结果。
---

# 工作台操作

在工作空间根目录运行命令，或用 `-w <根目录>` 指定。使用项目已有的 Studio 命令，本地依赖可用 `npx --no-install studio`。仅在用户要求展示时操作。

1. 用 `studio status --json` 核对服务和浏览器连接。多个实例时用 `-p <端口>` 指定目标，不猜测端口。
2. 保存成果后执行 `studio open --json "报告/方案.md" "报告/预算表.xlsx"`。传入工作空间相对路径，目录也可以打开。一次最多 64 项，最后一个有效目标成为当前标签。优先复用已有工作台。
3. 离线或没有浏览器时，仅在用户允许启动服务或浏览器后加 `--start`。不要反复启动。
4. 按 results 逐项报告。opened 表示新增标签，focused 表示复用，均不证明内容已渲染。blocked 或 failed 时说明未打开。busy 或 unconfirmed 时不要声称成功。不要绕过文件权限、解锁隐私内容或覆盖草稿。

macOS 仅按用户明确要求执行 `studio app install`。首次启动或默认目录失效时选择可写目录。`studio` 只登记终端空间，在侧栏手动切换。测试用 `--no-open`。

`studio app start --window -w .` 打开独立 WebKit 窗口，`--browser` 使用默认浏览器。`studio app status` 的本机地址可在独立页面打开。
