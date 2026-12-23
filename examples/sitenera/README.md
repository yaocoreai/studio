# Sitenera 会话草稿

在此目录执行以下命令，安装时在本机终端核对权限并输入密码。

```sh
npm install
studio extension build .
studio extension pack .
studio extension install ./sitenera-1.0.0.tgz --global --yes
```

在测试目录中创建空目录 web.sitenera，打开该目录的父目录，展开工程的 pages。复制页面地址，在同一运行实例中读取和保存。再次使用旧版本保存会失败。

```sh
studio extension skill sitenera
studio extension skill sitenera/theme.md
studio file read studio://sitenera/web.sitenera/pages/1001
```

页面使用模拟数据，草稿只保留到扩展退出。示例不登录真实站点，也不会发布内容。
