# Sales desk walkthrough

Copy this folder and [the plugin](../plugins/sales-desk) into a disposable project so that `orders/`, `c.json` and `sales-desk/` are siblings. Use a current Studio CLI and Node.js 24+. Review the source and dependencies first. Install development dependencies in the plugin directory only.

```sh
npm install --prefix ./sales-desk --ignore-scripts
studio extension deploy ./sales-desk --dry-run --json
```

Check for missing build modules and review the read permission and list, read and watch services. If you trust this build, run `studio extension deploy ./sales-desk` interactively and confirm. Start `studio .` and open the printed URL, or refresh the running project. Click Sales.

Each file in orders/ contains an array of orders. Amounts are nonnegative integer US cents, at most 10 billion per field. Gross profit is sales minus cost. Files are sorted by name, then read in row order. The first valid row per trimmed, case-sensitive ID wins. Numbers after # are one-based array positions. Use small, trusted samples. The report rereads all JSON files when the folder changes.

- Expect $212 in sales, $121 gross profit and two exclusions. April 2 alone has $38 gross profit.
- Select All dates and copy c.json into orders/. Expect $337 and $191 without reloading.
- To run the browser check in a built source checkout with Chrome, use `node tests/independent/sales.mjs`. It uses temporary data, a simulated authorization prompt and the checkout’s installed dependencies.
