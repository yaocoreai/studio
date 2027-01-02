# 编写扩展指南

在 package.json 中用 `skill` 声明按需读取的操作指南。额外声明 `"proactiveSkill": true` 后，「AI 技能」会显示独立开关，由用户决定是否将摘要写入项目指引。

用 `studio extension create vendor --standalone` 创建扩展。只提供指南时，无需视图、后台或编译依赖。

在 package.json 中声明入口，把链接的 Markdown 文件列入 resources。指南跟随扩展启停。在「设置 → 通用 → 工作台」管理 AI 自动发现。

```json
{
  "name": "studio-plugin-vendor",
  "version": "1.0.0",
  "studio": {
    "type": "plugin",
    "id": "vendor",
    "apiVersion": 1,
    "skill": "skill/SKILL.md",
    "resources": [
      "skill/theme.md"
    ]
  }
}
```

主指南 `skill/SKILL.md` 写明适用场景和最短操作步骤。详细流程放在 `skill/theme.md`，主指南用相对链接 `./theme.md` 引用。中文版本 `skill/SKILL.zh.md` 也需列入 resources。不要写入凭据。构建、验证、打包后，安装并启用扩展，再查询主指南和子指南。

```sh
studio extension build vendor
studio extension verify vendor
studio extension pack vendor
studio extension install ./vendor-1.0.0.tgz --local --dry-run
```

在 vendor 的上级目录运行。压缩包生成在当前目录。核对预演结果，在本地终端安装并按提示授权，再读取指南。

```sh
studio extension install ./vendor-1.0.0.tgz --local --yes
studio extension skill vendor
studio extension skill vendor/theme.md
```

扩展在 SKILL.md 的 YAML 文件头用单行 description 描述用途，最多 200 个字符，勿含控制字符、反引号或尖括号。无有效摘要仍可浏览。布局通过 manage 授权的 `connectDiscovery` 调用 inspect 查看目录和托管区，dismiss 记住拒绝，preview 提交 id 和 enabled，apply 再提交相同参数、token 和 confirmed 为 true。服务端重新检查文件版本与待写内容。正文通过 `skillText` 按需读取。
