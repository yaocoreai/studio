# Studio

[English](README.md) · **简体中文**

Studio 把本地文件夹变成知识工作台。你可以直接预览和编辑文件，把文档、图片和思维导图放在同一张画布上，再用看板跟踪任务。

在空间中聚焦文件后按空格可快速预览，用方向键切换同目录文件。标签栏右侧的三点菜单提供「标签模式」（默认）、「差异模式」和「画布模式」。差异模式可对比两个已打开文件的已保存版本。画布模式可在同一张画布上排列和编辑已打开的普通文件。

在 Markdown、MDX 和 HTML 预览中，点击 `#章节` 可在当前页定位。点击 `./指南.md#章节` 这样的相对链接并确认后，空间会打开或激活对应标签页。在交互文档工程中，工程内文件会在当前画布打开，已有窗口会置前并居中，工程外文件交给空间打开。

## 快速开始

安装 Node.js 24 或更高版本，在终端进入要打开的目录。

```sh
npm install -g @yaocoreai/studio
cd "/路径/我的项目"
studio
```

浏览器会自动打开。首次使用可在 **Settings → Appearance → Language** 选择简体中文。按 `Ctrl+C` 停止服务。

macOS 可选安装 `~/Applications/Studio.app`，重复安装可切换模式。

- `studio app install` 默认用浏览器打开，等同于 `studio app install --browser`。
- `studio app install --window` 使用系统 WebKit 独立窗口，窗口使用临时网站数据。可通过 Studio 菜单复制工作空间地址或在浏览器打开。
- 首次启动必须选择可写的默认空间。目录丢失或不可用时重新选择，取消不会创建目录。安装时可用 `-w "/路径/项目"` 预设默认空间。配置保存在 `~/.studio/app/workspaces.json`。
- 在其他目录执行 `studio` 会登记运行中的终端空间，App 保持在当前目录。App 已连接时不会另开浏览器，未连接时可用 `--no-open` 跳过打开浏览器。点击左侧目录名展开卡片，保存编辑后手动切换。点击星标并确认更改下次启动的默认空间。
- 点击在线卡片地址复制本机链接，或用 `studio app status` 查看。粘贴到同一台 Mac 的 Codex 浏览器即可独立访问该目录。链接仅在服务运行时有效，不含 App 管理权限。各页面独立保留草稿，保存时检查文件版本。
- `studio app uninstall` 只移除启动器。更换 Node.js 或 Studio 安装路径后重新安装启动器。

| 常用操作 | 命令 |
| --- | --- |
| 打开指定目录 | `studio -w "/路径/项目"` |
| 只读浏览 | `studio --readonly` |
| 查看环境和扩展 | `studio doctor` |
| 查看命令帮助 | `studio --help` |

Studio 默认使用当前目录作为工作空间。插件和技能来自 `~/.studio/` 和工作空间根目录已有的 `.studio/`，局部同名扩展优先。普通启动不会在项目中创建环境或改写项目指引。

**隐私提醒**　创建隐私库不会自动处理已有明文。把资料交给 AI 前，先执行字段脱敏并检查实际发送的内容。解锁隐私库不会授予 AI 解密权限。

## 插件安全诊断

如果用户主目录经过符号链接，Studio 会先解析主目录的真实路径，再定位 `~/.studio`。环境目录本身仍须是真实目录。

执行 `studio doctor --security` 可在不启动插件的情况下检查已安装插件。加 `--global` 只查全局环境，加 `--json` 输出可解析的报告。普通 `studio doctor` 也包含报告。请结合 `active` 判断是否生效，`services` 表示按声明和授权可用的宿主服务，停用的插件也会列出。

- `blocked` 表示文件无法验证、入口无效、安装包身份冲突或授权不一致。请核对安装记录和可信备份，`--yes` 无法跳过检查。
- `review` 标出敏感权限、新增授权或可能替换的视图。确认前请核对发布者和插件用途。`notice` 提示待授权或历史记录不可用。
- `clear` 表示本次检查未发现异常。静态诊断不能证明插件安全，文件和安装记录同时被修改时可能无法识别。

安装前执行 `studio plugin install PACKAGE --dry-run`，更新前执行 `studio plugin update ID --dry-run`。核对拟授予的权限后再使用 `--yes`。工具包和批量更新复用相同检查。更新后如有对应的事务快照，报告会列出相比上一版新增的授权。

内容和版本均未改变时，更新会保留上次回退快照。单独批量更新插件或技能时跳过工具包成员。用 `studio toolkit update ID --dry-run` 核对将移除的成员。批量更新有失败项时返回非零退出码。回退会校验备份文件和授权，不会自动授予本机信任。恢复复制的项目后可用 `studio doctor --security` 核对状态。

## 全局更新

用 npm 全局安装的 Studio 执行 `studio update --check` 或 `studio update --dry-run` 预演。执行 `studio update` 安装 npm 的 latest 版本，同步全局官方插件和技能，并按原有模式刷新已安装的 macOS 启动器。保存工作后重启运行中的服务和窗口。

执行 `studio update --all --dry-run` 可同时检查全局第三方 npm 插件、技能和工具包。核对权限和工具包变更后执行 `studio update --all --yes`。本地部署的插件会跳过，工具包成员按清单更新。主程序、已安装的启动器和本次涉及的全局扩展在同一事务中更新。准备阶段检查失败或缺少授权会取消整次更新。切换或最终校验失败时自动还原旧文件和安装记录。如进程中断，再次执行 `studio update` 会先处理未完成的事务，恢复后再执行更新。恢复失败时请保留恢复记录。项目环境仍需单独同步。

更新进程、恢复进程或已登记的子进程仍在工作时，其他写入和恢复请求会被拒绝。中断后请用原全局安装执行 `studio update`。本次只处理恢复，未提交的事务还原旧版本，已提交的事务只完成清理。若文件发生变化或备份无法验证，请保留 `~/.studio/.updating/` 和 npm 暂存目录，排除冲突后重试。不要手动删除锁或备份。

## 项目技能

在「设置 → 技能」中选择技能，点击「启用项目技能」并确认根目录的 `AGENTS.md`。也可先运行 `studio init --dry-run` 预览，再运行 `studio init`。接入后按需选择技能。

选用「交互文档」后，托管区块如下。

```markdown
<!-- studio:begin -->
以下为技能索引。仅在任务匹配时执行对应命令读取正文。
- **交互文档** · `studio skill show studio-document` · 创建和编辑 Studio .ai 工程、画布与看板。
<!-- studio:end -->
```

## 快捷键与命令面板

主、备用快捷键默认同时生效。按下并松开 `Alt+J`（macOS 为 `⌥J`），再按 `F` 查找文件、`P` 打开命令面板、`S` 打开设置。前缀提示只列出当前可用的后续按键。按 Esc、切换焦点或超时（默认 2 秒）取消。默认前缀在文本输入时让给编辑器。

可独立开关两列，在任一列录制单键组合或连续按键，修改前缀与等待时间，或测试宿主是否向 Studio 传递按键。前缀优先于同键单次操作。插件清单用 `primary` 或 `keys` 声明主键，`secondary` 声明备用键。连续按键写成 `Leader` 加空格和后续按键，处理函数只注册一次。

在工作台按 `Mod+P` 快速打开文件，输入文件名或路径，用方向键选择、Enter 打开、Escape 取消。空输入显示最近访问。`Mod+Shift+F` 也搜索目录。两者都只匹配名称和路径，不搜索正文。`Mod+Shift+P` 或 `Mod+K` 打开命令面板，可搜索当前已挂载的全局命令和来源视图命令。`Mod` 在 macOS 上通常是 ⌘，在其他平台上是 Ctrl。浏览器和系统可能保留部分快捷键。

进入「设置 → 快捷键」搜索插件、命令或组合键。点击键位即可录制。修改默认保存到当前环境，若该键已有项目覆盖，则仅修改该项目的覆盖。录制时按退格键清除绑定，按 Shift+退格键移除当前层级的覆盖，按 Esc 取消。项目覆盖优先于环境设置，然后使用清单默认值。当前视图优先，同作用域按覆盖层级、官方优先、ID 排序，冲突只执行一个。只读环境的改动不持久化。

插件注册示例见[使用与开发指南](docs/guide.ai/index-zh.mdx)。命令行执行 `studio docs keybindings --json` 可查看清单。

## 插件私有存储

编译视图通过 `@studio/sdk` 的 `pluginStorage(useStudio(), area)` 访问宿主分配的用户存储。每个插件独享 `config`（偏好）、`cache`（可重建的缓存）和 `data`（持久数据）。在清单的 `services` 声明 `pluginStorage`，在 `permissions` 声明 `plugin.storage.read`，写入与删除另需 `plugin.storage.write`。这些权限不提供工作空间文件访问。调用方无法指定插件 ID 或文件路径。

默认位置为 `~/.studio/plugin-storage/`。可在启动 Studio 前用 `STUDIO_PLUGIN_STORAGE_DIR` 指定现有磁盘目录，也可分别用 `STUDIO_PLUGIN_CONFIG_DIR`、`STUDIO_PLUGIN_CACHE_DIR`、`STUDIO_PLUGIN_DATA_DIR` 覆盖。使用工作空间和用户环境以外、没有符号链接的绝对目录。宿主在其下管理 `.studio-plugin-storage/<区域>/`。修改后重启服务，旧数据不会自动搬迁。详见 `studio docs sdk pluginStorage --json`。

## 资源查看器

Word 使用 docx-preview 隔离渲染，Excel 使用 SheetJS 后台解析并按需显示行列。模型和 ONLYOFFICE 可使用本机或远程 HTTP(S) 地址，建议优先选择 HTTPS 并逐次核对发送目标。

DOCX、PPTX、XLSX 默认在本地预览。可在「设置 → 插件 → 文件」保存可信的 ONLYOFFICE Docs 10.0 及以上服务地址，如 `https://office.example.com`。可填写 JWT 密钥，点击「测试连接」上传示例 DOCX 并验证返回的 PDF，测试不会保存配置。首次使用请在「设置 → 插件 → 隐私」创建隐私库。保存密钥需授权加密，使用已保存密钥时需授权解密。未保存密钥时，服务端可使用 `STUDIO_ONLYOFFICE_JWT_SECRET`。关闭时移除已保存的密钥并清空地址后保存。每次发送完整文件前均需确认，服务端可能保留副本。Studio 直接上传至 `/converter/from-file`，从同一响应接收 PDF，转换过程不开放本地监听端口。服务不支持该接口时，仍可使用本地预览。

独立工程由 `project.types` 识别，`presentation` 默认是 `package`。空间将它显示为一个资源，快速打开可选中工程，普通搜索不进入内部。需要显示子项的工程声明 `folder`。两者都保留 `dir: true`。右键「以文件夹方式打开」只改变当前标签页。未识别的目录仍可浏览，受保护资源仍受文件服务限制。

空间通过 `resource.views` 提供基础文本编辑器和目录浏览器。用 `condition` 仅限定 `item.dir` 来注册通用视图。用 `match.dir` 和 `match.extensions` 注册指定后缀。临时选择、后缀默认项、匹配后缀的自动视图、通用默认项、通用自动视图依次生效。同一范围内按角色和顺序选择，空间使用 `fallback`。设置 → 通用 → 文件类型映射中的「所有文件」「所有目录」分别保留通用默认项。

## 文档

在 Studio 中打开 `docs/` 下的 `.ai` 工程即可阅读。下方链接直接打开中文正文。

- [使用与开发指南](docs/guide.ai/index-zh.mdx) · 工作空间、技能、插件开发、安装与更新
- [功能与验收说明](docs/features.ai/index-zh.mdx) · 文件格式、交互文档、隐私
- [运行时与验证](docs/runtime.ai/index-zh.mdx) · 公开 SDK、插槽、服务与权限
- [隐私专项验收记录](docs/privacy-acceptance.ai/index-zh.mdx) · 测试范围与结果

参与源码开发前请阅读 [AGENTS.md](AGENTS.md)，在仓库根目录运行 `npm ci` 和 `npm run dev`。

## 插件授权与加密

编译视图通过注册器调用隐私插件。用 `useAuthorization()` 请求授权，用 `useEncryption()` 加解密本插件的数据，用 `useSecrets()` 保管凭据，用 `usePrivacy()` 调用现有的内置规则检查、脱敏和文件保护窗口。普通存储只保存密文。隐私库独立保管密钥和凭据，更改普通存储目录不会搬迁隐私库。卸载后保留加密数据，删除隐私库会导致密文无法恢复。
