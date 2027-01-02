# Local Shopify theme preview

[简体中文](README-zh.md)

Products, collections and pages are simulated and read-only. The example never connects to a store or publishes a theme.

Review `server.mjs` and the theme's development script before granting worker execution. Both run with your operating system account. In a disposable environment, run these commands from this directory and review the terminal prompt.

```sh
npm install
studio extension build .
studio extension pack .
```

In a disposable project, run `npm install -D --ignore-scripts /absolute/path/shopify-1.0.0.tgz` and list `studio-example-shopify` in the `studio.plugins` array in package.json. Launch `stu .` in a local terminal and review both folder and worker trust.

Create a temporary folder containing `store.shopify/themes/dawn/package.json` with a trusted `dev` script. Open the folder in Studio and expand the project's themes. Check the project and theme before selecting **Run npm run dev**. Select **Stop** on the same theme to end the task. The example does not install theme dependencies.
