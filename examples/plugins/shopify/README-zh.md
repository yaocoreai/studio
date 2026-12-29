# Shopify 本地主题预览

示例需要原生进程权限，能以当前系统账户执行程序。请先审查 host.mjs 和主题的开发脚本。在此目录执行以下命令并在终端授权。

```sh
npm install
studio extension build .
studio extension pack .
studio extension install ./shopify-1.0.0.tgz --global --yes
```

在临时目录准备 store.shopify/themes/dawn/package.json，声明可信的 dev 脚本。用 Studio 打开临时目录，展开 store.shopify 的 themes 查看磁盘目录。在 Shopify 页面核对工程和主题，点击 Run npm run dev，在同一主题上点击 Stop 停止任务。

商品、集合和页面是只读模拟数据。示例不连接真实商店，不安装主题依赖，也不发布。
