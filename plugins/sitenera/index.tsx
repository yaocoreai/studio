import { InlineMessage } from '@studio/ui'
import { Advanced, AdvancedButton, AdvancedMode } from "./advanced";
import { pagesTicket } from "./deployment";
import { CloudPanel, type EntryConflicts } from "./cloud";
import { LocalWeb } from "./local-web";
import { ProcessPanel } from "./process";
import { SourcePanel } from "./source";
import {
  projectModel,
  connectionDescriptor,
  cloudTarget,
} from "@sitenera/studio-runtime/project";
import { Workbench } from "./workbench";
import { Setup } from "./setup";
import { Media } from "./media";
import { Deploy } from "./deploy";
import { Online } from "./online";
import { ThemePanel } from "./theme";
import { useEffect, useMemo, useState, useRef } from "react";
import { pluginStorage, useStudio, projectFiles, type Item } from "@studio/sdk/react";
import { EmptyState, LoadingState, Button, Input, Textarea, SelectField } from "@studio/ui";
import {
  load,
  save,
  values,
  locate,
  isStructured,
  type Workspace,
  type Target,
} from "./project";
import labels from "./languages/messages.json";
import {studio as manifest} from './package.json'

function Site({ item }: { item: Item }) {
  return <WorkspaceView key={item.path} item={item} />;
}
function WorkspaceView({ item }: { item: Item }) {
  const studio = useStudio();
  const [advanced, setAdvanced] = useState(false);
  const m =
    labels[studio.config.language?.split("-")[0] as keyof typeof labels] ??
    labels.en;
  const files = useMemo(
    () => projectFiles(studio, item.path),
    [item.path, studio.root],
  );
  const [setup, initialize] =
    useState<Awaited<ReturnType<typeof files.read>>>();
  const [online, configure] = useState<{
    doc: Awaited<ReturnType<typeof files.read>>;
    url: string;
    siteId: string;
    revision: string;
  }>();
  const [w, set] = useState<Workspace>();
  const [target, choose] = useState<Target>();
  const [patch, edit] = useState<Record<string, unknown>>({});
  const [error, fail] = useState("");
  const [busy, wait] = useState(true);
  const [section, go] = useState(item.fragment || "overview");
  const [pending, jump] = useState<string>();
  const [version, refresh] = useState(0);
  const [sourceDirty, protect] = useState(false);
  const [workspaceDirty, protectWorkspace] = useState(false);
  const dirty = sourceDirty || workspaceDirty || Object.keys(patch).length > 0;
  useEffect(() => {
    const abort = new AbortController();
    wait(true);
    fail("");
    files
      .read("project.json", abort.signal)
      .then(async (doc) => {
        if (abort.signal.aborted) return;
        if (
          !doc.editableText ||
          ("protectedFields" in doc && doc.protectedFields)
        )
          throw Error("INVALID_CONFIGURATION");
        const raw = JSON.parse(doc.text);
        const config = projectModel(raw);
        if (
          config.mode === "setup" ||
          (config.mode === "static" &&
            raw.version === 3 &&
            !(await files.list("", abort.signal)).some(
              (row) => row.name === "site.json",
            ))
        ) {
          if (!abort.signal.aborted) initialize(doc);
          return;
        }
        if (config.mode === "service") {
          if (!abort.signal.aborted)
            configure({
              doc,
              url: config.url,
              siteId: config.siteId,
              revision: doc.revision,
            });
          return;
        }
        return load(files, abort.signal);
      })
      .then((next) => {
        if (next && !abort.signal.aborted) {
          set(next);
          choose((old) =>
            next.targets.find(
              (x) =>
                x.module === old?.module &&
                x.path === old.path &&
                x.id === old.id &&
                x.scope === old.scope,
            ),
          );
        }
      })
      .catch((e) => {
        if (!abort.signal.aborted) {
          fail(String(e));
          set(undefined);
        }
      })
      .finally(() => {
        if (!abort.signal.aborted) wait(false);
      });
    return () => abort.abort();
  }, [files, version]);
  useEffect(() => {
    jump(item.fragment || "overview");
  }, [item.navigationId, item.fragment]);
  useEffect(() => {
    if (!pending || dirty || busy || !w) return;
    go(pending);
    choose(locate(w, pending));
    jump(undefined);
    fail("");
  }, [pending, dirty, busy, w]);
  const [area, group, tab] = section.split("/");
  const doc = target && w?.docs.get(target.path);
  const locked =
    studio.readonly ||
    item.readOnly ||
    item.blocked ||
    (!!doc && !doc.editableText);
  const current = doc && target ? values(doc, target) : {};
  const select = (t?: Target) => {
    if (!t) go("overview");
    choose(t);
    fail("");
  };
  async function submit() {
    if (!target || !w || locked || busy || !dirty) return;
    wait(true);
    fail("");
    try {
      await save(files, w, target, patch);
      edit({});
      studio.notice(m[8], "success");
      refresh((n) => n + 1);
    } catch (e) {
      fail(String(e));
      wait(false);
    }
  }
  const release = useRef<string | undefined>(undefined);
  const [grant, granted] = useState(0);
  const [issues, reportIssues] = useState<EntryConflicts>();
  const [skipped, skip] = useState<string[]>([]);
  const descriptor = online?.doc ?? w?.docs.get("project.json");
  function cloud(blocked: boolean) {
    if (!descriptor?.revision || !descriptor.editableText) return null;
    const { revision, text } = descriptor;
    return (
      <CloudPanel
        issues={issues}
        reportIssues={reportIssues}
        skipped={skipped}
        skip={skip}
        connected={grant > 0}
        key={revision}
        project={item.path}
        revision={revision}
        text={text}
        locked={!!locked || blocked}
        saveTarget={async (next) => {
          await files.save(
            "project.json",
            JSON.stringify(next, null, 2) + "\n",
            revision,
          );
          granted(0);
          refresh((n) => n + 1);
        }}
        activate={async (next, publishPages) => {
          const raw = JSON.parse(text);
          const target = cloudTarget(raw);
          if (target.prefix && target.workers.service && !raw.cloudflare.pages)
            raw.cloudflare.pages = {
              project: target.prefix + "-pages",
              branch: "main",
              environment: "production",
              mode: "direct",
            };
          const connected = {
            ...raw,
            site: { ...raw.site, id: next.siteId },
            service: { url: next.url },
            content: "service",
          };
          projectModel(connected);
          const nextText = JSON.stringify(connected, null, 2) + "\n";
          if (publishPages) {
            const store = pluginStorage(studio, "config");
            const ticket = await pagesTicket(store, item.path, nextText);
            if (!ticket.runId)
              await store.write(
                ticket.key,
                { runId: crypto.randomUUID(), sending: false },
                null,
              );
          }
          const saved =
            text === nextText
              ? { revision }
              : await files.save("project.json", nextText, revision);
          const doc = await files.read("project.json");
          if (
            !doc.editableText ||
            ("protectedFields" in doc && doc.protectedFields) ||
            doc.revision !== saved.revision
          )
            throw Error("STALE_REVISION");
          release.current = publishPages ? doc.revision : undefined;
          granted((n) => n + 1);
          configure({ ...next, doc, revision: doc.revision });
        }}
      />
    );
  }
  if (setup)
    return (
      <Setup
        root={item.path}
        key={setup.revision}
        revision={setup.revision}
        descriptor={setup.text}
        locked={!!locked}
        done={() => {
          initialize(undefined);
          refresh((n) => n + 1);
        }}
      />
    );
  if (online)
    return (
      <Online
        key={online.revision + ":" + grant}
        authorized={grant > 0}
        claimPages={() => {
          if (!grant || release.current !== online.revision) return false;
          release.current = undefined;
          return true;
        }}
        cloud={cloud}
        project={item.path}
        files={files}
        doc={online.doc}
        reload={() => refresh((n) => n + 1)}
        config={{ url: online.url, siteId: online.siteId }}
        configure={async (next) => {
          if (
            locked ||
            !online.revision ||
            !/^[a-zA-Z0-9_-]+$/.test(next.siteId)
          )
            throw Error("INVALID_CONFIGURATION");
          const doc = await files.save(
            "project.json",
            JSON.stringify(
              connectionDescriptor(
                JSON.parse(online.doc.text),
                next.url,
                next.siteId,
              ),
              null,
              2,
            ) + "\n",
            online.revision,
          );
          granted(0);
          configure({
            ...next,
            doc: await files.read("project.json"),
            revision: doc.revision,
          });
        }}
        locked={!!locked}
        m={m}
        fragment={item.fragment}
      />
    );
  const records = w?.targets.filter(
    (t, i, list) =>
      list.findIndex((x) => x.module === t.module && x.id === t.id) === i,
  );
  const navigate = (path: string) => {
    go(path);
    select(locate(w!, path));
    go(path);
  };
  const rows = records?.filter(
    (t) =>
      !t.module.startsWith("$") &&
      (area === "overview" ||
        ((area === "pages" || area === "data") &&
          t.path.startsWith(area + "/") &&
          (!group || t.module === group))),
  );
  return (
    <AdvancedMode.Provider value={advanced}>
      <main
        style={{
          height: "100%",
          overflow: "auto",
          padding: "clamp(12px,4vw,40px)",
        }}
      >
        <div
          style={{ maxWidth: 940, margin: "0 auto", display: "grid", gap: 20 }}
        >
          <header
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              flexWrap: "wrap",
            }}
          >
            <div style={{ flex: 1 }}>
              <small className="text-muted-foreground">
                SITENERA　/　STATIC
              </small>
              <h1 style={{ fontSize: 24, fontWeight: 600 }}>
                {w?.title ?? item.name}
              </h1>
              <small>{w?.origin}</small>
            </div>
            <AdvancedButton toggle={() => setAdvanced(!advanced)} />
            {locked && <span>{m[10]}</span>}
            {(target || area !== "overview") && (
              <Button disabled={busy || dirty} onClick={() => select()}>
                {m[0]}
              </Button>
            )}
            <Button
              variant="outline"
              disabled={busy || dirty}
              onClick={() => {
                refresh((n) => n + 1);
              }}
            >
              {m[7]}
            </Button>
          </header>
          {w && !target && (
            <nav style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {[
                "overview",
                "themes",
                "pages",
                "data",
                "resources",
                "general",
              ].map((path, i) =>
                path === "general" && !advanced && area !== path ? null : (
                  <Button
                    key={path}
                    variant={area === path ? "primary" : "ghost"}
                    disabled={sourceDirty || workspaceDirty}
                    onClick={() => navigate(path)}
                  >
                    {m[[0, 3, 1, 16, 15, 14][i]]}
                  </Button>
                ),
              )}
            </nav>
          )}
          {w && (
            <Advanced>
              <div hidden={!!target || area !== "overview"}>
                <Workbench
                  key={item.path}
                  files={files}
                  m={m}
                  locked={!!locked || busy || dirty}
                />
              </div>
            </Advanced>
          )}
          {busy && <LoadingState compact>{m[11]}</LoadingState>}
          {error && (
            <InlineMessage as="p" kind="alert"
              style={{ overflowWrap: "anywhere" }}
              className="text-destructive"
            >
              {error}
            </InlineMessage>
          )}
          {w &&
            JSON.parse(w.docs.get("project.json")!.text).service?.mode !==
              "local" && (
              <LocalWeb
                onDirty={protectWorkspace}
                project={item.path}
                revision={w.docs.get("project.json")!.revision}
                locked={
                  !!locked ||
                  busy ||
                  sourceDirty ||
                  Object.keys(patch).length > 0
                }
              />
            )}
          {w && !target && cloud(busy || dirty)}
          {w && (
            <ProcessPanel
              project={item.path}
              revision={w.docs.get("project.json")!.revision}
              descriptor={w.docs.get("project.json")!.text}
              locked={!!locked}
            />
          )}
          {w && !target && (
            <>
              {area === "general" && (
                <div>
                  {["site", "manifest", "seo"].map((key, i) => (
                    <Button
                      key={key}
                      disabled={sourceDirty}
                      onClick={() => navigate("general/" + key)}
                    >
                      {[m[17], m[18], "SEO"][i]}
                    </Button>
                  ))}
                </div>
              )}
              {area === "resources" && (
                <section>
                  <Button
                    disabled={sourceDirty}
                    onClick={() => navigate("resources/local")}
                  >
                    {m[19]}
                  </Button>
                  <Button
                    disabled={sourceDirty}
                    onClick={() => navigate("resources/online")}
                  >
                    {m[20]}
                  </Button>
                  {group === "online" ? (
                    <Deploy
                      assets
                      key={w.docs.get("project.json")?.revision}
                      project={item.path}
                      files={files}
                      w={w}
                      theme={w.theme}
                      locked={!!locked || busy}
                      m={m}
                      reload={() => refresh((n) => n + 1)}
                    />
                  ) : (
                    <Media
                      root={item.path}
                      names={w.assetList}
                      locked={!!locked}
                      m={m}
                      reload={() => refresh((n) => n + 1)}
                    />
                  )}
                </section>
              )}
              {area === "themes" && (
                <>
                  <div>
                    {w.themeList.map((name) => (
                      <Button
                        key={name}
                        disabled={sourceDirty}
                        onClick={() => navigate("themes/" + name + "/canvas")}
                      >
                        {name}
                      </Button>
                    ))}
                  </div>
                  {group && w.themeList.includes(group) && (
                    <>
                      <div>
                        {[
                          "canvas",
                          "sections",
                          "templates",
                          "source",
                          "settings",
                        ].map((key, i) => (
                          <Button
                            key={key}
                            disabled={
                              sourceDirty ||
                              (key === "settings" && group !== w.theme)
                            }
                            onClick={() =>
                              navigate("themes/" + group + "/" + key)
                            }
                          >
                            {m[[21, 22, 23, 24, 38][i]]}
                          </Button>
                        ))}
                      </div>
                      {(!tab || tab === "canvas") && (
                        <Advanced>
                          <Deploy
                            key={group}
                            project={item.path}
                            files={files}
                            w={w}
                            theme={group}
                            locked={!!locked || busy || sourceDirty}
                            m={m}
                            reload={() => refresh((n) => n + 1)}
                          />
                        </Advanced>
                      )}
                      <ThemePanel
                        reload={() => refresh((n) => n + 1)}
                        onDirty={protect}
                        onEdit={(route) =>
                          select(
                            w.targets.find(
                              (t) =>
                                t.id === route.id &&
                                t.module === route.module &&
                                t.scope === route.locale,
                            ),
                          )
                        }
                        key={section}
                        files={files}
                        w={w}
                        name={group}
                        tab={tab}
                        locked={!!locked}
                        m={m}
                      />
                    </>
                  )}
                </>
              )}
              {area === "overview" && (
                <>
                  <h2>
                    {m[0]} · {w.theme}
                  </h2>
                  <Advanced>
                    <SourcePanel
                      project={item.path}
                      revision={w.docs.get("project.json")!.revision}
                      locked={!!locked || busy || dirty}
                    />
                  </Advanced>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit,minmax(125px,1fr))",
                      gap: 10,
                    }}
                  >
                    {[w.pages, w.modules, w.themes, w.assets].map((n, i) => (
                      <section
                        key={i}
                        className="rounded-lg border bg-muted/30 p-4"
                      >
                        <div className="text-muted-foreground">{m[i + 1]}</div>
                        <strong style={{ fontSize: 26 }}>{n}</strong>
                      </section>
                    ))}
                  </div>
                </>
              )}
              {area === "overview" && (
                <Advanced>
                  <Deploy
                    key={w.docs.get("project.json")?.revision}
                    project={item.path}
                    files={files}
                    w={w}
                    theme={w.theme}
                    locked={!!locked || busy}
                    m={m}
                    reload={() => refresh((n) => n + 1)}
                  />
                </Advanced>
              )}
              {!!rows?.length && <h2>{m[13]}</h2>}
              {!busy && !error && !rows?.length && ["pages", "data"].includes(area) && (
                <EmptyState compact>{m[39]}</EmptyState>
              )}
              {Array.from(new Set(rows?.map((t) => t.module))).map((group) => (
                <section key={group} className="border-t pt-3">
                  <h3 className="mb-2 font-medium">
                    {rows?.find((t) => t.module === group)?.group}
                  </h3>
                  {rows
                    ?.filter((t) => t.module === group)
                    .map((t) => (
                      <Button
                        key={t.path + t.id}
                        disabled={busy}
                        onClick={() => select(t)}
                      >
                        {t.id}　
                        {String(
                          values(w.docs.get(t.path)!, t).title ??
                            values(w.docs.get(t.path)!, t).name ??
                            "",
                        )}{" "}
                        →
                      </Button>
                    ))}
                </section>
              ))}
            </>
          )}
          {w && target && (
            <>
              <h2 className="text-lg font-medium">
                {target.group} / {target.id}
              </h2>
              <div>
                {w.targets
                  .filter(
                    (t) => t.module === target.module && t.id === target.id,
                  )
                  .map((t) => (
                    <Button
                      key={t.path + t.scope}
                      variant={target === t ? "primary" : "ghost"}
                      disabled={dirty || busy}
                      onClick={() => select(t)}
                    >
                      {t.scope || m[5]}
                    </Button>
                  ))}
              </div>
              <small className="text-muted-foreground">{target.path}</small>
              {(target.json
                ? [
                    {
                      key: "json",
                      type: "textarea",
                      label: "JSON",
                      required: true,
                    } as const,
                  ]
                : target.fields
              ).map((f) => {
                const k = f.key;
                const v = Object.hasOwn(patch, k)
                  ? patch[k]
                  : (current[k] ?? ("default" in f ? f.default : ""));
                const label = f.label || k;
                const update = (value: unknown) => {
                  edit((old) => ({ ...old, [k]: value }));
                };
                const props = {
                  "aria-label": label,
                  disabled: busy || locked,
                  required: f.required,
                };
                const options =
                  f.type === "boolean"
                    ? [true, false]
                    : f.type === "select"
                      ? (f.options ?? [])
                      : null;
                const structured = isStructured(f.type, current[k]);
                return (
                  <div key={k} style={{ display: "grid", gap: 6 }}>
                    <div>
                      {label}
                      {f.required ? " *" : ""}
                    </div>
                    {structured ? (
                      <Textarea
                        {...props}
                        rows={7}
                        value={
                          Object.hasOwn(patch, k)
                            ? String(v)
                            : JSON.stringify(
                                current[k] ??
                                  (f.type === "object"
                                    ? {}
                                    : f.type === "modules" || f.type === "list"
                                      ? []
                                      : null),
                                null,
                                2,
                              )
                        }
                        onChange={(e) => update(e.target.value)}
                      />
                    ) : options ? (
                      <SelectField
                        label={label}
                        disabled={busy || locked}
                        items={options.map((x: any, i) => ({
                          label: String(x?.label ?? x?.value ?? x),
                          value: String(i),
                        }))}
                        value={String(
                          options.findIndex((x: any) => (x?.value ?? x) === v),
                        )}
                        onValueChange={(i) => {
                          const x: any = options[Number(i)];
                          update(x?.value ?? x);
                        }}
                      />
                    ) : ["textarea", "richtext", "markdown"].includes(
                        f.type,
                      ) ? (
                      <Textarea
                        {...props}
                        rows={5}
                        value={String(v)}
                        onChange={(e) => update(e.target.value)}
                      />
                    ) : (
                      <Input
                        {...props}
                        type={f.type === "number" ? "number" : "text"}
                        value={String(v)}
                        onChange={(e) =>
                          update(
                            f.type === "number" && e.target.value
                              ? Number(e.target.value)
                              : e.target.value,
                          )
                        }
                      />
                    )}
                  </div>
                );
              })}
              <footer
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  flexWrap: "wrap",
                }}
              >
                <Button
                  variant="primary"
                  disabled={!dirty || locked || busy}
                  onClick={submit}
                >
                  {m[6]}
                </Button>
                {dirty && (
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      edit({});
                      fail("");
                    }}
                  >
                    {m[12]}
                  </Button>
                )}
                <InlineMessage as="span" kind="status">{dirty ? m[9] : ""}</InlineMessage>
              </footer>
            </>
          )}
        </div>
      </main>
    </AdvancedMode.Provider>
  );
}
export default manifest.contributes.slots.map((s) =>
  s.slot === "resource.views" ? { ...s, view: Site } : s,
);
