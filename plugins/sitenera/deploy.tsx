import { InlineMessage } from '@studio/ui'
import { bucket } from "./bucket";
import { bytes, type as mediaType } from "./media";
import { exclusive, reconcile, type Task } from "./release";
import { restoreCopy } from "./restore";
import {
  verifyRollback,
  removeVersion,
  archive,
  hash,
  snapshot,
  revision,
  rememberChunks,
  loadChunks,
  previewHtml,
  transfer,
} from "./delivery";
import { useState, useMemo, useEffect } from "react";
import {
  useStudio,
  useExtensionServices,
  pluginStorage,
  useAuthorization,
  useEncryption,
  projectFiles,
  writeStream,
} from "@studio/sdk/react";
import { LoadingState, Button, Input, SelectField } from "@studio/ui";
import { useBroker } from "./online";
import { gitHub, cloud, type Build, type Config } from "./publish";
import type { Workspace } from "./project";
import {studio as manifest} from './package.json'

const native = manifest.provides.some((row) => row.id === "render");
export function Deploy({
  files,
  project,
  m,
  w,
  theme,
  locked,
  reload,
  assets = false,
  cms,
}: {
  files: ReturnType<typeof projectFiles>;
  project: string;
  m: string[];
  w: Pick<Workspace, "docs" | "origin" | "assetList">;
  cms?: import("@sitenera/sdk/service").ServiceClient;
  theme: string;
  locked: boolean;
  reload: () => void;
  assets?: boolean;
}) {
  const studio = useStudio();
  const services = useExtensionServices(),
    broker = useBroker(),
    store = pluginStorage(useStudio(), "data");
  const auth = useAuthorization(),
    box = useEncryption();
  const config = w.docs.get("project.json")!;
  const raw = JSON.parse(config.text);
  const settings = raw as Config;
  const cf = settings.cloudflare;
  const [busy, wait] = useState(false);
  const [wizard, configure] = useState(false);
  const [form, edit] = useState({
    remote: settings.git?.remote || "",
    branch: settings.git?.branch || "main",
    accountId: cf?.accountId || "",
    zoneId: cf?.zoneId || "",
    host: cf?.host || "",
    bucket: cf?.r2?.bucket || "",
    project: cf?.pages?.project || "",
  });
  const [error, fail] = useState("");
  const [result, report] = useState<unknown>();
  const [restored, setRestored] = useState<string>();
  const [build, show] = useState<Build>();
  const [path, select] = useState("index.html");
  const [head, setHead] = useState("");
  const [confirmation, type] = useState("");
  const [history, list] = useState<string[]>([]);
  const [deployments, rows] = useState<{ id: string; status: string }[]>([]);
  const [action, ask] = useState<{
    target: string;
    apply: () => Promise<void>;
  }>();
  async function run(fn: () => Promise<void>) {
    if (busy || locked) return;
    wait(true);
    fail("");
    report(undefined);
    try {
      await fn();
    } catch (e) {
      fail(e instanceof Error ? e.message : "FAILED");
    } finally {
      wait(false);
    }
  }
  function confirm(target: string, apply: () => Promise<void>) {
    type("");
    ask({ target, apply });
  }
  async function saveConfig() {
    const { remote, branch, accountId, host, zoneId, bucket, project } = form;
    const next: Config = {};
    if (remote) {
      next.git = { remote, branch };
      gitHub(next, broker.request);
    }
    if (accountId) {
      if (
        (zoneId && !/^[a-f0-9]{32}$/.test(zoneId)) ||
        (host && !/^[a-z0-9][a-z0-9.-]+$/.test(host)) ||
        (project && !/^[a-z0-9-]+$/.test(project)) ||
        (bucket && !/^[a-z0-9-]{3,63}$/.test(bucket))
      )
        throw Error("INVALID_CONFIGURATION");
      next.cloudflare = {
        ...(raw.cloudflare?.domain && {domain:raw.cloudflare.domain}),
        ...(raw.cloudflare?.workers && {workers:raw.cloudflare.workers,origin:raw.cloudflare.origin,siteId:raw.cloudflare.siteId}),
        accountId,
        ...(host && { host }),
        ...(zoneId && { zoneId }),
        ...(bucket && {
          r2: { bucket, ...(bucket === cf?.r2?.bucket && cf.r2) },
        }),
        ...(project && {
          pages: {
            project,
            branch,
            environment: cf?.pages?.environment ?? "production",
            mode: cf?.pages?.mode ?? "git",
          },
        }),
      };
      cloud(next, broker.request);
    } else if (host || zoneId || bucket || project || raw.cloudflare?.domain || raw.cloudflare?.workers)
      throw Error("INVALID_ACCOUNT");
    if (!config.revision || !config.editableText) throw Error("READ_ONLY");
    await files.save(
      "project.json",
      JSON.stringify(
        { ...raw, git: next.git, cloudflare: next.cloudflare },
        null,
        2,
      ) + "\n",
      config.revision,
    );
    configure(false);
    reload();
  }
  const lifetime = useMemo(() => new AbortController(), [project, theme]);
  useEffect(() => () => lifetime.abort(), [lifetime]);
  const [server, serve] = useState<{
    url: string;
    commit: string;
    close: () => Promise<unknown>;
  }>();
  useEffect(() => {
    if (!server) return;
    const timer = setTimeout(() => {
      serve(undefined);
      report(undefined);
    }, 900000);
    return () => {
      clearTimeout(timer);
      void server.close();
    };
  }, [server]);
  async function render() {
    const source = await snapshot(files, theme, cms);
    const { output } = await transfer(
      services,
      project,
      theme,
      "build",
      source,
      lifetime.signal,
    );
    if (!output) throw Error("INVALID_OUTPUT");
    if (
      JSON.stringify(source) !==
        JSON.stringify(await snapshot(files, theme, cms)) ||
      (await files.read("project.json")).revision !== config.revision
    )
      throw Error("STALE_REVISION");
    const next: Build = {
      theme,
      output,
      source,
      media: {},
      format: 2,
      revision: "",
    };
    next.revision = await revision(next);
    serve(undefined);
    setRestored(undefined);
    show(next);
    select("index.html");
    ask(undefined);
    setHead("");
  }
  const scope = async () =>
    "rel-" + (await hash(project + "\n" + w.origin)).slice(0, 40) + "-";
  async function remember(value: Build) {
    if (!(await auth.request("encrypt", { mode: "timed", minutes: 2 })))
      throw Error("PERMISSION_DENIED");
    const key =
      (await scope()) + crypto.randomUUID().slice(0, 8) + "-" + Date.now();
    try {
      await rememberChunks(store, box, key, value);
    } finally {
      await auth.revoke("encrypt").catch(() => {});
    }
    return key;
  }
  async function unpack(key: string) {
    if (!(await auth.request("decrypt", { mode: "timed", minutes: 2 })))
      throw Error("PERMISSION_DENIED");
    try {
      const value = await loadChunks(store, box, key);
      if (value.theme !== theme || (await revision(value)) !== value.revision)
        throw Error("SNAPSHOT_MISMATCH");
      return value;
    } finally {
      await auth.revoke("decrypt").catch(() => {});
    }
  }
  async function verifyCms(value: Build, rollback = false) {
    if (!cms) return;
    const source = await snapshot(files, theme, cms);
    if (!rollback && JSON.stringify(source) !== JSON.stringify(value.source))
      throw Error("STALE_REVISION");
    return verifyRollback(value, source);
  }
  function publishLocal(value: Build) {
    const rollback = Boolean(cms && restored);
    confirm(
      (rollback ? "rollback/" : "") + "localhost/preview@" + value.revision,
      async () => {
        if ((await files.read("project.json")).revision !== config.revision)
          throw Error("STALE_REVISION");
        await verifyCms(value, rollback);
        if (
          rollback &&
          (await store.read("live-" + restored))?.value !== value.revision
        )
          throw Error("UNPUBLISHED_VERSION");
        const key = await remember(value);
        const versions = await verifyCms(value, rollback);
        const { server } = await transfer(
          services,
          project,
          theme,
          "publish",
          value.output,
          lifetime.signal,
        );
        if (!server) throw Error("INVALID_SERVER");
        if (lifetime.signal.aborted) {
          await server.close();
          return;
        }
        try {
          if (cms) await store.write("live-" + key, value.revision, null);
        } catch (error) {
          await server.close();
          throw error;
        }
        serve(server);
        report({
          ...versions,
          url: server.url,
          domains: server.domains,
          commit: server.commit,
          revision: value.revision,
        });
      },
    );
  }
  async function restore(key: string) {
    const value = await unpack(key);
    serve(undefined);
    const published =
      cms &&
      ((await store.read("live-" + key))?.value === value.revision ||
        ((await store.read("task-" + key))?.value as Task | undefined)
          ?.state === "published");
    setRestored(published ? key : undefined);
    show(value);
    select("index.html");
    setHead("");
    ask(undefined);
  }
  async function copy(value: Build, destination: string) {
    const files = projectFiles(studio, destination);
    if (value.format === 2) {
      await files.unpack(archive(value));
      report({ project: destination });
      return;
    }
    await files.create({});
    await restoreCopy(
      value,
      async (dir) => {
        await projectFiles(studio, destination + "/" + dir).create({});
      },
      async (name, text, binary) => {
        if (binary) {
          await writeStream(
            destination + "/" + name,
            new Blob([Uint8Array.from(atob(text), (x) => x.charCodeAt(0))]),
          );
        } else {
          await files.save(name, text);
          if ((await files.read(name)).text !== text)
            throw Error("FILTER_CHANGED");
        }
      },
    );
    report({ project: destination });
  }
  async function connectGit() {
    const git = gitHub(settings, broker.request);
    await broker.authorize(git.base);
    const revision = await git.head();
    report({ target: git.target, revision });
    setHead(revision);
  }
  const [pending, setPending] = useState<string[]>([]);
  function publish(
    value = build,
    recovery?: string,
    rollback = Boolean(cms && restored && !recovery),
  ) {
    if (!value || (!head && !recovery)) return;
    const endpoint = gitHub(settings, broker.request);
    const target = endpoint.target + "@" + value.revision;
    confirm((rollback ? "rollback/" : "") + target, async () => {
      if ((await files.read("project.json")).revision !== config.revision)
        throw Error("STALE_REVISION");
      await verifyCms(value, rollback);
      if (rollback && !recovery) {
        const prior = (await store.read("task-" + restored))?.value as
          Task | undefined;
        if (
          prior?.state !== "published" ||
          prior.target !== target ||
          prior.revision !== value.revision
        )
          throw Error("UNPUBLISHED_VERSION");
      }
      if (recovery) await broker.authorize(endpoint.base);
      const key = recovery ?? (await remember(value));
      await exclusive(
        store,
        "lock-" + (await hash(endpoint.target.toLowerCase())),
        async (renew) => {
          const git = gitHub(settings, async (request, signal) => {
            await renew();
            return broker.request(request, signal);
          });
          const id = "task-" + key;
          const previous = recovery ? await store.read(id) : null;
          const task: Task = previous
            ? (previous.value as Task)
            : {
                state: "prepared",
                target,
                head,
                revision: value.revision,
                rollback,
              };
          if (
            Boolean(task.rollback) !== rollback ||
            task.target !== target ||
            task.revision !== value.revision ||
            task.state === "published" ||
            (recovery && !previous)
          )
            throw Error("INVALID_TASK");
          let rev = previous?.revision ?? (await store.write(id, task, null));
          let versions = await verifyCms(value, rollback);
          const done = await reconcile(task, await git.head(), (commit) =>
            git.advance(commit, task.head),
          );
          const commit =
            done ??
            (await git.publish(value, task.head, target, async (commit) => {
              versions = await verifyCms(value, rollback);
              rev = await store.write(
                id,
                { ...task, state: "submitted", commit },
                rev,
              );
            }));
          await store.write(id, { ...task, state: "published", commit }, rev);
          setPending((keys) => keys.filter((k) => k !== key));
          setHead(commit);
          report({ commit, ...versions });
        },
      );
    });
  }
  async function inspect() {
    const api = cloud(settings, broker.request);
    await broker.authorize(api.base);
    const data = await api.inspect();
    rows((data.deployments as { id: string; status: string }[]) || []);
    report(assets ? (data.resources ?? []) : data);
  }
  const [objects, setObjects] = useState<string[]>([]);
  const [cursor, nextPage] = useState("");
  const [connected, connectedToBucket] = useState(false);
  const [objectName, setName] = useState("");
  const prefix = cf?.r2?.prefix ?? "";
  const storage = () =>
    bucket(cf!.accountId, cf!.r2!.bucket, prefix, broker.request);
  const local = project + "/resources/local/";
  async function browse(after = "") {
    const client = storage();
    const page = await client.list(after);
    setObjects(page.keys);
    nextPage(page.cursor);
    connectedToBucket(true);
  }
  const disabled = busy || locked;
  const preview = useMemo(
    () => (build ? previewHtml(build.output, path) : ""),
    [build, path],
  );
  return (
    <section
      className="grid gap-3 rounded-lg border p-3"
      style={{ minWidth: 0 }}
    >
      <div>
        <Button variant="outline" wrap disabled={disabled} onClick={() => configure(!wizard)}>
          {m[40]}
        </Button>
        {!assets && native && (
          <Button
            disabled={disabled}
            variant="primary"
            onClick={() => run(render)}
          >
            {m[30] + " · " + m[29]}
          </Button>
        )}
        {!assets && (
          <Button
            variant="outline" wrap
            disabled={disabled}
            onClick={() =>
              run(async () => {
                const prefix = await scope();
                const keys = (await store.list())
                  .filter((k) => k.startsWith(prefix))
                  .sort(
                    (a, b) =>
                      Number(b.split("-").at(-1)) - Number(a.split("-").at(-1)),
                  );
                list(keys);
                const tasks = await Promise.all(
                  keys.map((k) => store.read("task-" + k)),
                );
                setPending(
                  keys.filter((_, i) =>
                    ["submitted", "prepared"].includes(
                      (tasks[i]?.value as Task)?.state,
                    ),
                  ),
                );
                report(tasks.map((x) => x?.value).filter(Boolean));
              })
            }
          >
            {m[32]}
          </Button>
        )}
        {!assets && settings.git && (
          <Button variant="outline" wrap disabled={disabled} onClick={() => run(connectGit)}>
            Git · {m[25]}
          </Button>
        )}
        {cf && (
          <Button variant="outline" wrap disabled={disabled} onClick={() => run(inspect)}>
            Cloudflare · {m[25]}
          </Button>
        )}
        {cf?.zoneId && (
          <Button
            variant="outline" wrap
            disabled={disabled}
            onClick={() =>
              run(async () =>
                report(await cloud(settings, broker.request).traffic()),
              )
            }
          >
            {m[37]}
          </Button>
        )}
        {cf?.pages && cf.host && (
          <Button
            variant="outline" wrap
            disabled={disabled}
            onClick={() =>
              confirm(cf.host!, async () =>
                report(await cloud(settings, broker.request).bind(cf.host!)),
              )
            }
          >
            {m[25]} · {cf.host}
          </Button>
        )}
      </div>
      {wizard && (
        <>
          <p>{m[27]} · GitHub → dist/ · Cloudflare Pages</p>
          {Object.entries(form).map(([k, v]) => (
            <label key={k}>
              {k}
              <Input
                disabled={disabled}
                value={v}
                onChange={(e) => edit({ ...form, [k]: e.target.value })}
              />
            </label>
          ))}
          <Button variant="primary" wrap disabled={disabled} onClick={() => run(saveConfig)}>
            {m[6]}
          </Button>
        </>
      )}
      {assets && cf?.r2 && (
        <>
          <Button
            variant="outline" wrap
            disabled={disabled}
            onClick={() =>
              run(async () => {
                await broker.authorize(storage().base);
                await browse();
              })
            }
          >
            R2 · {cf.r2.bucket} · {m[25]}
          </Button>
          {connected && (
            <>
              <Input
                aria-label={m[48]}
                placeholder={m[48]}
                value={objectName}
                onChange={(e) => setName(e.target.value)}
                disabled={disabled}
              />
              {w.assetList
                .filter((n) => mediaType(n) && !n.endsWith(".svg"))
                .map((n) => (
                  <Button
                    variant="outline" wrap
                    key={n}
                    disabled={disabled}
                    onClick={() => {
                      const key = prefix + (objectName || n);
                      confirm(
                        m[44] + " " + cf.r2!.bucket + "/" + key,
                        async () => {
                          await storage().put(
                            key,
                            await bytes(local + n, 33554432),
                          );
                          await browse();
                        },
                      );
                    }}
                  >
                    {m[44]} · {n}
                  </Button>
                ))}
              {objects.map((key) => {
                const n = key.split("/").at(-1)!;
                return (
                  <div key={key} style={{ overflowWrap: "anywhere" }}>
                    {key}
                    <Button
                      variant="outline" wrap
                      disabled={
                        disabled ||
                        !mediaType(n) ||
                        n.endsWith(".svg") ||
                        w.assetList.includes(n)
                      }
                      onClick={() =>
                        run(async () => {
                          await writeStream(
                            local + n,
                            await storage().get(key),
                          );
                          reload();
                        })
                      }
                    >
                      {m[45]}
                    </Button>
                    <Button
                      variant="outline" wrap
                      disabled={disabled}
                      onClick={() =>
                        confirm(
                          m[46] + " " + cf.r2!.bucket + "/" + key,
                          async () => {
                            await storage().remove(key);
                            await browse();
                          },
                        )
                      }
                    >
                      {m[46]}
                    </Button>
                  </div>
                );
              })}
              <Button variant="outline" wrap disabled={disabled} onClick={() => run(() => browse())}>
                {m[7]}
              </Button>
              {cursor && (
                <Button
                  variant="outline" wrap
                  disabled={disabled}
                  onClick={() => run(() => browse(cursor))}
                >
                  {m[47]}
                </Button>
              )}
            </>
          )}
        </>
      )}
      {pending.map((k) => (
        <Button
          key={k}
          disabled={disabled || !settings.git}
          onClick={() =>
            run(async () =>
              publish(
                await unpack(k),
                k,
                Boolean(
                  ((await store.read("task-" + k))?.value as Task)?.rollback,
                ),
              ),
            )
          }
        >
          {m[41]} · {m[31]} · {k.split("-").at(-1)}
        </Button>
      ))}
      {busy && <LoadingState compact>{m[11]}</LoadingState>}
      {error && <InlineMessage as="p" kind="alert">{error}</InlineMessage>}
      {history.map((key) => (
        <div key={key} className="flex flex-wrap gap-1">
          <Button variant="outline" wrap disabled={disabled} onClick={() => run(() => restore(key))}>
            {m[33]} · {new Date(Number(key.split("-").at(-1))).toLocaleString()}
          </Button>
          <Button
            variant="outline" wrap
            disabled={disabled || pending.includes(key)}
            onClick={() =>
              confirm(m[46] + " " + key.split("-").at(-1), async () => {
                await removeVersion(store, key);

                list((keys) => keys.filter((k) => k !== key));
              })
            }
          >
            {m[46]}
          </Button>
        </div>
      ))}
      {build && (
        <>
          {!cms && (
            <Button
              variant="outline" wrap
              disabled={disabled}
              onClick={() => {
                const destination =
                  project.slice(0, -".sitenera".length) +
                  "-" +
                  build.revision.slice(0, 10) +
                  ".sitenera";
                confirm(destination, () => copy(build, destination));
              }}
            >
              {m[33] + " · .sitenera"}
            </Button>
          )}
          <code style={{ overflowWrap: "anywhere" }}>{build.revision}</code>
          <SelectField
            label={m[29]}
            value={path}
            items={Object.keys(build.output)
              .filter((f) => f.endsWith(".html"))
              .map((value) => ({ label: value, value }))}
            onValueChange={select}
          />
          <iframe
            title={cms ? "SSG · " + m[29] : m[29]}
            sandbox=""
            referrerPolicy="no-referrer"
            style={{ width: "100%", height: 400 }}
            srcDoc={
              "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; img-src data:\">" +
              preview
            }
          />
          <div>
            <Button
              variant="outline" wrap
              disabled={disabled}
              onClick={() =>
                run(async () => {
                  await remember(build);
                  studio.notice(m[8], "success");
                })
              }
            >
              {m[6]} · {m[32]}
            </Button>
            {native && (
              <Button variant="outline" wrap disabled={disabled} onClick={() => publishLocal(build)}>
                {restored ? m[64] + " · localhost" : m[57]}
              </Button>
            )}
            {head && (
              <Button variant="outline" wrap disabled={disabled} onClick={() => publish()}>
                {restored ? m[64] : m[31]} · GitHub
              </Button>
            )}
          </div>
        </>
      )}
      {server && (
        <div>
          {server.url} · {m[58]}{" "}
          <Button
            variant="outline" wrap
            disabled={disabled}
            onClick={() => {
              serve(undefined);
              report(undefined);
            }}
          >
            {m[59]}
          </Button>
        </div>
      )}
      {!!result && (
        <pre className="overflow-auto text-xs" style={{ maxHeight: 280 }}>
          {JSON.stringify(result, null, 2)}
        </pre>
      )}
      {cf?.pages?.environment === "production" &&
        deployments
          .slice(1)
          .filter((x) => x.status === "success")
          .map((d) => (
            <Button
              variant="outline" wrap
              key={d.id}
              disabled={disabled}
              onClick={() => {
                const target = cf.pages!.project + "/rollback/" + d.id;
                confirm(target, async () =>
                  report(
                    await cloud(settings, broker.request).rollback(
                      d.id,
                      deployments[0].id,
                      target,
                    ),
                  ),
                );
              }}
            >
              {m[33]} · {d.id}
            </Button>
          ))}
      {action && (
        <>
          <p style={{ overflowWrap: "anywhere" }}>
            {m[34] + " · " + action.target}
          </p>
          <Input
            disabled={disabled}
            aria-label={m[34]}
            value={confirmation}
            onChange={(e) => type(e.target.value)}
          />
          <Button
            variant="primary" wrap
            disabled={disabled || confirmation !== action.target}
            onClick={() => {
              ask(undefined);
              void run(action.apply);
            }}
          >
            {m[41]}
          </Button>
        </>
      )}
    </section>
  );
}
