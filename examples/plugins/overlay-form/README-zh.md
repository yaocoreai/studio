# Nested overlay form · 嵌套视图全局表单

在仓库根目录使用更新后的构建运行。以下命令将两个示例部署到临时项目，检查源码后再使用 `--yes` 信任这两个构建。

```sh
npm run build
demo=$(mktemp -d)
node packages/cli/index.mjs extension deploy "$PWD"/examples/plugins/overlay-form/bridge --local --yes -w "$demo"
node packages/cli/index.mjs extension deploy "$PWD"/examples/plugins/overlay-form/probe --local --yes -w "$demo"
node packages/cli/index.mjs "$demo"
```

打开 **欢迎 → bridge → Edit**，选择 Design 并开启 Request review。名称至少三个字符，开启复核后备注必填。提交结果只保留在发起视图的内存中，取消保留上次结果。Short timeout 用于观察 1.8 秒后自动关闭的效果。

- [Bridge](bridge/index.tsx) contributes a dashboard widget and hosts the nested slot.
- [Probe](probe/index.tsx) contributes both the launcher and a separate workbench overlay. The [manifest](probe/package.json) declares the public setting and file access separately from the private action.

**Settings** 保存到当前工作空间的公开设置 `probe.profile`。**File** 在工作空间根目录创建或更新 `probe-profile.json`。分别重新打开即可核对保存结果。编辑期间从外部修改文件可验证冲突处理。仅使用虚构的非敏感数据。
