import type { RequestJSON } from "./remote";
export type Build = {
  format?: 2;
  theme: string;
  revision: string;
  output: Record<string, string>;
  source: Record<string, string>;
  media: Record<string, string>;
};
export type Config = {
  git?: { remote: string; branch: string };
  cloudflare?: {
    accountId: string;
    zoneId?: string;
    host?: string;
    pages?: {
      project: string;
      branch: string;
      environment: "preview" | "production";
      mode: "git" | "direct";
    };
    r2?: { bucket: string; prefix?: string };
  };
};
function check(value: unknown, code = "INVALID_CONFIGURATION"): asserts value {
  if (!value) throw Error(code);
}
function sha(value: string) {
  check(/^[0-9a-f]{40}$/.test(value), "INVALID_REVISION");
  return value;
}
function api(base: string, request: RequestJSON) {
  return async (
    path: string,
    body?: unknown,
    method = body ? "POST" : "GET",
  ) => {
    const { status, text } = await request({
      base,
      address: base + path,
      method,
      body: body ? JSON.stringify(body) : "",
    });
    check(status >= 200 && status < 300, "HTTP_" + status);
    const result = JSON.parse(text);
    check(
      result && !result.errors?.length && result.success !== false,
      "API_ERROR",
    );
    return result;
  };
}
export function gitHub(config: Config, request: RequestJSON) {
  const { remote, branch } = config.git ?? {};
  const repo = remote?.match(
    /^https:\/\/github\.com\/([a-zA-Z0-9-]+\/[a-zA-Z0-9_-][\w.-]*?)(?:\.git)?$/,
  )?.[1];
  check(repo && branch && /^[\w-]+(?:\/[\w-]+)*$/.test(branch));
  const base = "https://api.github.com/repos/" + repo + "/";
  const send = api(base, request);
  const target = repo + "#" + branch;
  const head = async () =>
    sha((await send("git/ref/heads/" + branch)).object.sha);
  async function advance(commit: string, expected: string) {
    check((await head()) === sha(expected), "STALE_REVISION");
    const result = await send(
      "git/refs/heads/" + branch,
      { sha: sha(commit), force: false },
      "PATCH",
    );
    check(result.object?.sha === commit, "UNKNOWN_OUTCOME");
    return commit;
  }
  return {
    advance,
    base,
    target,
    head,
    async publish(
      build: Build,
      expected: string,
      confirm: string,
      journal: (commit: string) => Promise<void>,
    ) {
      check(confirm === target + "@" + build.revision, "CONFIRM_TARGET");
      check((await head()) === expected, "STALE_REVISION");
      const parent = await send("git/commits/" + sha(expected));
      const tree = sha(parent.tree.sha);
      const root = await send("git/trees/" + tree);
      check(root.truncated === false, "INCOMPLETE_TREE");
      const old = root.tree.find(
        (entry: { path: string }) => entry.path === "dist",
      );
      if (old) {
        const contents = await send("git/trees/" + sha(old.sha));
        check(
          !!contents.tree.find(
            (x: { path: string }) => x.path === ".sitenera-output",
          ),
          "UNMANAGED_OUTPUT",
        );
      }
      const files = [];
      check(build.output["index.html"], "MISSING_OUTPUT");
      for (const [path, content] of Object.entries({
        ...build.output,
        ".sitenera-output": btoa(build.revision),
      })) {
        check(
          path === ".sitenera-output" ||
            path.split("/").every((segment) => /^[\w-][\w.-]*$/.test(segment)),
        );
        const blob = await send("git/blobs", { content, encoding: "base64" });
        files.push({ path, mode: "100644", type: "blob", sha: sha(blob.sha) });
      }
      const dist = await send("git/trees", { tree: files });
      const next = await send("git/trees", {
        base_tree: tree,
        tree: [
          { path: "dist", mode: "040000", type: "tree", sha: sha(dist.sha) },
        ],
      });
      const commit = sha(
        (
          await send("git/commits", {
            message: "Publish Sitenera " + build.revision,
            parents: [expected],
            tree: sha(next.sha),
          })
        ).sha,
      );
      await journal(commit);
      return advance(commit, expected);
    },
  };
}
export function cloud(config: Config, request: RequestJSON) {
  const cf = config.cloudflare!;
  check(cf && /^[a-f0-9]{32}$/.test(cf.accountId));
  const base = "https://api.cloudflare.com/client/v4/";
  const send = api(base, request);
  const account = "accounts/" + cf.accountId;
  const pages = () => {
    check(cf.pages && /^[a-z0-9-]+$/.test(cf.pages.project));
    return account + "/pages/projects/" + cf.pages.project;
  };
  async function zone() {
    check(cf.zoneId && /^[a-f0-9]{32}$/.test(cf.zoneId) && cf.host);
    const { result } = await send("zones/" + cf.zoneId);
    check(
      result.account.id === cf.accountId &&
        result.id === cf.zoneId &&
        (result.name === cf.host || cf.host.endsWith("." + result.name)),
      "ZONE_MISMATCH",
    );
  }
  async function deployments() {
    const env = cf!.pages?.environment;
    check(env === "preview" || env === "production");
    const rows = (
      await send(pages() + "/deployments?env=" + env + "&per_page=25")
    ).result;
    return rows.map((x: any) => ({
      id: x.id,
      url: x.url,
      status: x.latest_stage?.status,
      commit: x.deployment_trigger?.metadata?.commit_hash,
    }));
  }
  return {
    base,
    deployments,
    async inspect() {
      const result: Record<string, unknown> = {};
      if (cf.zoneId) await zone();
      if (cf.pages) {
        const project = (await send(pages())).result;
        check(project.name === cf.pages.project, "PROJECT_MISMATCH");
        result.project = project.name;
        result.domains = (await send(pages() + "/domains")).result.map(
          (x: any) => ({ name: x.name, status: x.status }),
        );
        result.deployments = await deployments();
      }
      if (cf.r2) {
        check(/^[a-z0-9-]{3,63}$/.test(cf.r2.bucket));
        const objects = await send(
          account +
            "/r2/buckets/" +
            cf.r2.bucket +
            "/objects?per_page=100&prefix=" +
            encodeURIComponent(cf.r2.prefix || ""),
        );
        result.resources = objects.result.map((x: any) => ({
          key: x.key,
          size: x.size,
        }));
      }
      if (!cf.pages && !cf.r2)
        result.account = (await send(account)).result.name;
      return result;
    },
    async bind(confirm: string) {
      check(cf.host && confirm === cf.host, "CONFIRM_TARGET");
      await zone();
      const { result } = await send(pages() + "/domains", { name: cf.host });
      check(result.name === cf.host, "INVALID_RESPONSE");
      return result.status;
    },
    async rollback(id: string, current: string, confirm: string) {
      check(
        cf.pages?.environment === "production" &&
          /^[a-f0-9-]+$/.test(id) &&
          confirm === cf.pages.project + "/rollback/" + id,
        "CONFIRM_TARGET",
      );
      const rows = await deployments();
      check(
        current &&
          rows[0]?.id === current &&
          id !== current &&
          rows.some((x: any) => x.id === id && x.status === "success"),
        "STALE_REVISION",
      );
      return (await send(pages() + "/deployments/" + id + "/rollback", {}))
        .result.id;
    },
    async traffic() {
      await zone();
      const to = new Date();
      const fields = {
        trend: "date",
        paths: "clientRequestPath",
        referrers: "clientRefererHost",
        devices: "clientDeviceType",
      };
      const panels = Object.entries(fields)
        .map(
          ([name, field]) =>
            name +
            ": httpRequestsAdaptiveGroups(limit: 10, filter:$filter, orderBy:[" +
            (name === "trend" ? "date_ASC" : "count_DESC") +
            "]){dimensions{" +
            field +
            "} count sum{edgeResponseBytes visits}}",
        )
        .join("\n");
      const query =
        "query Traffic($zone:string,$filter:filter){viewer{zones(filter:{zoneTag:$zone}){" +
        panels +
        "}}}";
      const result = await send("graphql", {
        query,
        variables: {
          zone: cf.zoneId,
          filter: {
            clientRequestHTTPHost: cf.host,
            datetime_geq: new Date(to.getTime() - 7 * 86400000).toISOString(),
            datetime_lt: to.toISOString(),
            requestSource: "eyeball",
          },
        },
      });
      const rows = result.data.viewer.zones[0];
      return Object.fromEntries(
        Object.entries(fields).map(([name, field]) => [
          name,
          rows[name].map((r: any) => ({
            key: String(r.dimensions[field]).split(/[?#]/)[0],
            requests: r.count,
            visits: r.sum.visits,
            bytes: r.sum.edgeResponseBytes,
          })),
        ]),
      );
    },
  };
}
