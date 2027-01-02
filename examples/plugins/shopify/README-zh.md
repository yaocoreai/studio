# Shopify 本地主题预览

示例需要工作进程执行权限，能以当前系统账户执行程序。请先审查 server.mjs 和主题的开发脚本。在此目录执行以下命令并在终端授权。

```sh
npm install
studio extension build .
studio extension pack .
```

在临时工程执行 `npm install -D --ignore-scripts /absolute/path/shopify-1.0.0.tgz`，将 `studio-example-shopify` 加入 package.json 的 `studio.plugins` 数组。通过本地终端启动 `stu .`，分别核对目录信任和工作进程授权。

在临时目录准备 store.shopify/themes/dawn/package.json，声明可信的 dev 脚本。用 Studio 打开临时目录，展开 store.shopify 的 themes 查看磁盘目录。在 Shopify 页面核对工程和主题，点击 Run npm run dev，在同一主题上点击 Stop 停止任务。

商品、集合和页面是只读模拟数据。示例不连接真实商店，不安装主题依赖，也不发布。
