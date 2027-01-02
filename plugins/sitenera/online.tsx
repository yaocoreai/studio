import { InlineMessage } from '@studio/ui'
import { Advanced, AdvancedButton, AdvancedMode } from "./advanced";
import { ProcessPanel } from "./process";
import { projectModel } from "@sitenera/studio-runtime/project";
import { StudioDelivery } from "./studio-delivery";
import { ContentAccess } from "./access";
import { Workbench } from "./workbench";
import { Deploy } from "./deploy";
import type { projectFiles } from "@studio/sdk/react";
import { ServiceCanvas } from "./service-canvas";
import { useEffect, useRef, useState } from "react";
import {
  useStudio,
  useTranslation,
  pluginStorage,
  useAuthorization,
  useEncryption,
  useExtensionActions,
  useExtensionServices,
} from "@studio/sdk/react";
import { LoadingState, Button, Textarea, Input, FilePicker } from "@studio/ui";
import type { ServiceClient } from "@sitenera/sdk/service";
import {
  type Channel,
  uploadMedia,
  deleteMedia,
  tree,
  sourceText,
  saveSource,
  type Source,
  connect,
  overwrite,
  readFields,
  serviceBase,
  type Selected,
  type Connection,
  type RequestJSON,
} from "./remote";

export function useBroker() {
  const api = useExtensionServices();
  const actions = useExtensionActions();
  return {
    async authorize(base: string, transfer = false) {
      const ticket = await api.callContract(
        transfer ? "privacy.prepare-transfer" : "privacy.prepare-bearer",
        1, { base },
      );
      if (
        !(await actions.run(
          { contract: "privacy.approve-grant", version: 1 },
          { ticket },
          { timeout: 120000, version: 1 },
        ))
      )
        throw Error("PERMISSION_DENIED");
    },
    transfer: ((input, signal) =>
      api.callContract("privacy.request-transfer", 1, input, signal ?? AbortSignal.timeout(20000))) as RequestJSON,
    request: ((input, signal) =>
      api.callContract("privacy.request-bearer", 1, input, signal ?? AbortSignal.timeout(20000))) as RequestJSON,
  };
}
type OnlineAsset = {
  assetId?: string;
  resourceId: string;
  logicalPath?: string;
  title: string;
  revision?: number;
  storageUpdatedAt?: string;
  alt?: string;
  assetType: string;
};
type Info = Awaited<ReturnType<ServiceClient["readManifest"]>>;
export function Online({
  cloud,
  authorized,
  claimPages,
  project,
  files: projectApi,
  doc,
  reload,
  config,
  m,
  locked,
  fragment,
  configure,
}: {
  cloud: (blocked: boolean) => React.ReactNode;
  authorized: boolean;
  claimPages: () => boolean;
  project: string;
  files: ReturnType<typeof projectFiles>;
  doc: Awaited<ReturnType<ReturnType<typeof projectFiles>["read"]>>;
  reload: () => void;
  configure: (next: Connection) => Promise<void>;
  config: Connection;
  m: string[];
  locked: boolean;
  fragment?: string;
}) {
  const t = useTranslation();
  const [advanced, setAdvanced] = useState(false);
  const [contentMode, setContentMode] = useState(false);
  const broker = useBroker();
  const [editing, setEditing] = useState(false);
  const [draft, update] = useState(config);
  const [index, setIndex] = useState<Source>();
  const [source, setPath] = useState("");
  const [channels, sources] = useState<Channel[]>([]);
  const [assets, setAssets] = useState<OnlineAsset[]>([]);
  const [assetSource, setAssetSource] = useState("");
  const [assetEdit, setAssetEdit] = useState<{
    asset: OnlineAsset;
    alt: string;
  }>();
  const [files, choose] = useState<File[]>([]);
  const [remove, promptDelete] = useState<OnlineAsset>();
  const [name, rename] = useState("");
  const channel = channels.find((c) => c.id === assetSource);
  const [assetPage, atPage] = useState(1);
  const [assetTotal, setAssetTotal] = useState(0);
  async function browseAssets(sourceId: string, number = 1) {
    const page = await client.current!.request<{
      items: OnlineAsset[];
      total: number;
    }>("asset.source-browse", { sourceId, page: number, pageSize: 50 });
    atPage(number);
    setAssetTotal(page.total);
    promptDelete(undefined);
    rename("");
    choose([]);
    setAssetSource(sourceId);
    setAssets(page.items);
    setAssetEdit(undefined);
  }
  async function saveAlt() {
    const { asset, alt } = assetEdit!;
    await client.current!.request("asset.storage-update", {
      assetId: asset.assetId,
      expectedRevision: asset.revision,
      expectedStorageUpdatedAt: asset.storageUpdatedAt,
      alt: alt.trim() || null,
    });
    setAssetEdit(undefined);
    await browseAssets(assetSource, assetPage);
    studio.notice(m[8], "success");
  }
  const [canvas, setCanvas] = useState<{
    pageId: string;
    template: string;
    revision: number;
  }>();
  const [raw, toggle] = useState(false);
  const auth = useAuthorization(),
    cryptoBox = useEncryption();
  const studio = useStudio();
  const store = pluginStorage(studio, "data");
  const client = useRef<ServiceClient | undefined>(undefined);
  const lifetime = useRef<AbortController | undefined>(undefined);
  const [list, setList] = useState<Info>();
  const [site, setSite] = useState<Record<string, unknown>>({});
  const [entries, show] = useState<
    { id: string; title?: string; page?: { id: string } }[]
  >([]);
  const [moduleName, group] = useState("");
  const [page, turn] = useState(1);
  const [total, count] = useState(0);
  const [selected, pick] = useState<Selected>();
  const [fieldRevision, setFieldRevision] = useState<number>();
  const [content, edit] = useState("");
  const [delivery] = useState(() => crypto.randomUUID());
  const [workspaceDirty, protectWorkspace] = useState(false);
  const [dirty, mark] = useState(false);
  const [busy, wait] = useState(false);
  const [message, report] = useState("");
  const [history, showHistory] = useState<string[]>([]);
  const [confirm, type] = useState("");
  const [themes, setThemes] = useState<string[]>([]);
  const [theme, setTheme] = useState("");
  const [preview, display] = useState("");
  useEffect(() => {
    lifetime.current = new AbortController();
    return () => {
      lifetime.current?.abort();
      client.current?.close();
    };
  }, []);
  async function run(fn: () => Promise<void>) {
    if (locked || busy) return;
    wait(true);
    report("");
    try {
      await fn();
    } catch (e) {
      report(e instanceof Error ? e.message : "REQUEST_FAILED");
    } finally {
      wait(false);
    }
  }
  async function browse(c: ServiceClient, manifest: Info, key: string, p = 1) {
    const mod = manifest.modules[key];
    if (!mod?.id) throw Error("NOT_FOUND");
    const result = await c.request<{
      items: { id: string; title?: string; page?: { id: string } }[];
      total: number;
    }>("entry.list", { moduleId: mod.id, page: p, pageSize: 30 });
    setPath("");
    setIndex(undefined);
    group(key);
    turn(p);
    show(result.items);
    count(result.total);
    pick(undefined);
    showHistory([]);
  }
  useEffect(() => {
    if (!authorized) return;
    const timer = setTimeout(() => void run(() => start(true)), 0);
    return () => clearTimeout(timer);
  }, []);
  async function start(granted = false) {
    const base = serviceBase(config);
    if (!granted) await broker.authorize(base);
    if (client.current && list) return;
    client.current?.close();
    const c = await connect(
      config,
      broker.request,
      lifetime.current!.signal,
      broker.transfer,
    );
    client.current = c;
    const data = await c.readSite(),
      manifest = await c.readManifest();
    setSite(data);
    setList(manifest);
  }
  const navigated = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!fragment) {
      navigated.current = undefined;
      return;
    }
    if (
      !list ||
      locked ||
      busy ||
      dirty ||
      workspaceDirty ||
      fragment === navigated.current
    )
      return;
    navigated.current = fragment;
    const [section, moduleId, entryId, leaf] = fragment.split("/");
    if (section !== "content" || !moduleId) return;
    const key = Object.keys(list.modules).find(
      (k) => list.modules[k]?.id === moduleId,
    );
    if (!key) return;
    setContentMode(true);
    void run(async () => {
      if (!entryId) return browse(client.current!, list, key);
      const row = await client.current!.request<{
        id: string;
        moduleId: string;
        page?: { id: string };
      }>("entry.read", { entryId });
      if (row.id !== entryId || row.moduleId !== moduleId)
        throw Error("INVALID_RESPONSE");
      await open({ id: entryId, locale: String(site.defaultLocale) });
      group(key);
      show([row]);
      count(1);
      turn(1);
      if (leaf === "page.json" && row.page)
        await openCanvas(row.page.id, entryId);
    });
  }, [fragment, list, locked, busy, dirty, workspaceDirty]);
  async function open(t: Selected) {
    const { fields, revision } = await readFields(client.current!, t);
    setFieldRevision(revision);
    setPath("");
    setCanvas(undefined);
    pick(t);
    edit(JSON.stringify(fields, null, 2));
    mark(false);
    showHistory([]);
  }
  const pageId = entries.find((e) => e.id === selected?.id)?.page?.id;
  async function openCanvas(
    pageId = entries.find((e) => e.id === selected?.id)?.page?.id,
    entryId = selected!.id,
  ) {
    const page = await client.current!.readPage({ pageId: pageId! });
    if (page.entryId !== entryId) throw Error("INVALID_RESPONSE");
    setCanvas({
      pageId: pageId!,
      template: String(page.templateKey),
      revision: page.revision,
    });
    edit(JSON.stringify(JSON.parse(page.contentJson), null, 2));
    mark(false);
    showHistory([]);
  }
  async function prefix(t: Selected) {
    const bytes = new TextEncoder().encode(
      JSON.stringify([
        config.url,
        config.siteId,
        t.id,
        t.locale,
        ...(canvas ? [canvas.pageId] : []),
      ]),
    );
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    return (
      "site-" +
      Array.from(digest, (x) => x.toString(16).padStart(2, "0")).join("") +
      "-"
    );
  }
  async function backup(fields: unknown, kind: string) {
    const key = (await prefix(selected!)) + Date.now() + "-" + kind;
    if (!(await auth.request("encrypt"))) throw Error("PERMISSION_DENIED");
    const sealed = await cryptoBox.encrypt(
      JSON.stringify({
        target: selected,
        site: config.siteId,
        pageId: canvas?.pageId,
        fields,
      }),
    );
    await store.write(key, sealed, null);
  }
  async function write() {
    const patch = JSON.parse(content);
    if (!patch || typeof patch !== "object" || Array.isArray(patch))
      throw Error("INVALID_INPUT");
    if (canvas) {
      const c = client.current!;
      const current = await c.readPage({ pageId: canvas.pageId });
      if (
        current.revision !== canvas.revision ||
        current.templateKey !== canvas.template ||
        current.entryId !== selected!.id
      )
        throw Error("STALE_REVISION");
      await backup(JSON.parse(current.contentJson), "before");
      await c.savePage({
        entryId: selected!.id,
        pageId: canvas.pageId,
        expectedTemplateKey: canvas.template,
        expectedRevision: current.revision,
        contentJson: JSON.stringify(patch),
      });
    } else
      await overwrite(client.current!, selected!, fieldRevision!, patch, (v) =>
        backup(v, "before"),
      );
    mark(false);
    studio.notice(m[8], "success");
    await open(selected!);
  }
  async function restore(key: string) {
    const value = (await store.read(key))?.value;
    if (typeof value !== "string" || !(await auth.request("decrypt")))
      throw Error("PERMISSION_DENIED");
    const record = JSON.parse(String(await cryptoBox.decrypt(value)));
    if (
      record.pageId !== canvas?.pageId ||
      record.site !== config.siteId ||
      record.target.id !== selected!.id ||
      record.target.locale !== selected!.locale
    )
      throw Error("BACKUP_MISMATCH");
    edit(JSON.stringify(record.fields, null, 2));
    mark(true);
  }
  async function showSource(path: string) {
    const text = await sourceText(client.current!, index!, path);
    mark(false);
    setPath(path);
    edit(text);
    pick(undefined);
  }
  let fields: Record<string, unknown> | undefined;
  try {
    const obj = JSON.parse(content);
    if (obj && typeof obj === "object" && !Array.isArray(obj)) fields = obj;
  } catch {}
  const properties = list?.modules[moduleName]?.entryProperties ?? [];
  const target = client.current?.origin + "/" + theme;
  const model = projectModel(JSON.parse(doc.text));
  if (model.mode !== "service") throw Error("INVALID_CONFIGURATION");
  return (
    <AdvancedMode.Provider value={advanced}>
      <section className="grid gap-4 p-5 overflow-auto h-full content-start">
        <h1 className="text-lg font-semibold">
          Sitenera · {String(site.title || config.siteId)}
        </h1>
        <p className="break-all text-sm text-muted-foreground">{config.url}</p>
        <nav className="flex flex-wrap gap-2">
          {list && (
            <>
              <Button
                variant={contentMode ? "ghost" : "primary"}
                disabled={busy || dirty}
                onClick={() => setContentMode(false)}
              >
                {m[3]}
              </Button>
              <Button
                variant={contentMode ? "primary" : "ghost"}
                disabled={busy || dirty || workspaceDirty}
                onClick={() => setContentMode(true)}
              >
                {m[13]}
              </Button>
            </>
          )}
          <AdvancedButton toggle={() => setAdvanced(!advanced)} />
        </nav>
        <Advanced>
          <ProcessPanel
            project={project}
            revision={doc.revision}
            descriptor={doc.text}
            locked={locked}
          />
        </Advanced>
        <div hidden={contentMode}>
          {list && client.current && !editing && (
            <StudioDelivery
              session={delivery}
              onDirty={protectWorkspace}
              claimPages={claimPages}
              request={broker.request}
              client={client.current}
              project={project}
              files={projectApi}
              revision={doc.revision}
              config={model}
              locked={locked || dirty || busy}
              remoteTheme={theme}
            />
          )}
        </div>
        {cloud(busy || dirty || editing || workspaceDirty)}
        {list && !editing && (
          <ContentAccess
            allowMedia={async () => {
              const origin = new URL(serviceBase(config)).origin;
              await broker.authorize(origin + "/_/public/storage/", true);
              await broker.authorize(origin + "/", true);
            }}
            delivery={delivery}
            project={project}
            config={config}
            revision={doc.revision}
            locale={String(site.defaultLocale)}
            disabled={locked || dirty}
            remoteTheme={theme}
            sourcePath={source}
            target={
              selected &&
              selected.locale === site.defaultLocale &&
              list.modules[moduleName]
                ? "/" +
                  list.modules[moduleName].id +
                  "/" +
                  selected.id +
                  "/" +
                  (canvas ? "page.json" : "fields.json")
                : undefined
            }
          />
        )}
        {!list && !editing && !busy && (
          <Advanced>
            <Workbench
              files={projectApi}
              config={config}
              m={m}
              locked={locked}
            />
          </Advanced>
        )}
        {site.renderMode === "ssg" && client.current && list && !editing && (
          <Advanced>
            <Deploy
              project={project}
              files={projectApi}
              m={m}
              locked={locked || busy || dirty || workspaceDirty}
              cms={client.current}
              reload={reload}
              theme={model.ssgTheme ?? "native"}
              w={{
                docs: new Map([["project.json", doc]]),
                origin: config.url + "/" + config.siteId,
                assetList: [],
              }}
            />
          </Advanced>
        )}
        <Advanced visible={!list}>
          <div>
            <Button
              variant={list ? "ghost" : "primary"}
              disabled={locked || dirty || busy || editing}
              onClick={() => run(start)}
            >
              {m[25]}
            </Button>
            {!list && (
              <Advanced visible={editing}>
                <Button
                  variant="outline" wrap
                  disabled={locked || busy}
                  onClick={() => setEditing(!editing)}
                >
                  {m[40]}
                </Button>
              </Advanced>
            )}
          </div>
        </Advanced>
        {editing && (
          <>
            <label>
              URL
              <Input
                value={draft.url}
                onChange={(e) => update({ ...draft, url: e.target.value })}
              />
            </label>
            <label>
              {t("Site ID")}
              <Input
                value={draft.siteId}
                onChange={(e) => update({ ...draft, siteId: e.target.value })}
              />
            </label>
            <Button
              variant="primary" wrap
              disabled={busy || locked}
              onClick={() =>
                run(async () => {
                  serviceBase(draft);
                  await configure({
                    url: new URL(draft.url).origin,
                    siteId: draft.siteId,
                  });
                  setEditing(false);
                })
              }
            >
              {m[6]}
            </Button>
          </>
        )}
        {busy && <LoadingState compact>{m[11]}</LoadingState>}
        {message && <InlineMessage as="p" kind="status">{message}</InlineMessage>}
        {list && (
          <>
            <div hidden={!contentMode}>
              <div>
                <Button
                  disabled={busy || dirty}
                  onClick={() =>
                    run(async () =>
                      sources(
                        await client.current!.request("asset.source-list", {
                          status: "active",
                        }),
                      ),
                    )
                  }
                >
                  {m[15]}
                </Button>
                {channels.map((item) => (
                  <Button
                    key={item.id}
                    disabled={busy || dirty || !!assetEdit}
                    onClick={() => run(() => browseAssets(item.id))}
                  >
                    {item.label}
                  </Button>
                ))}
              </div>
              {channel?.capabilities?.uploadResource && !locked && (
                <div>
                  {!busy && <FilePicker files={files} onChange={choose} />}
                  <Button
                    variant="outline" wrap
                    disabled={
                      busy ||
                      dirty ||
                      !!assetEdit ||
                      !!remove ||
                      files.length !== 1
                    }
                    onClick={() =>
                      run(async () => {
                        await uploadMedia(
                          client.current!,
                          channel,
                          files[0],
                          (base) => broker.authorize(base, true),
                          broker.transfer,
                          lifetime.current!.signal,
                        );
                        choose([]);
                        await browseAssets(assetSource);
                        studio.notice(m[8], "success");
                      })
                    }
                  >
                    {m[61]}
                  </Button>
                </div>
              )}
              {assetTotal > 50 &&
                [-1, 1].map((n) => (
                  <Button
                    key={n}
                    disabled={
                      busy ||
                      !!assetEdit ||
                      assetPage + n < 1 ||
                      (assetPage + n - 1) * 50 >= assetTotal
                    }
                    onClick={() =>
                      run(() => browseAssets(assetSource, assetPage + n))
                    }
                  >
                    {n < 0 ? "←" : "→"}
                  </Button>
                ))}
              {assets.map((a) => (
                <div key={a.assetId ?? a.resourceId}>
                  <span>{a.logicalPath ?? a.title}</span>
                  {!locked &&
                    a.assetId &&
                    a.revision &&
                    (remove === a ? (
                      <>
                        <p>
                          {m[34]} · {a.logicalPath || a.title}
                        </p>
                        <Input
                          aria-label={m[62]}
                          value={name}
                          disabled={busy}
                          onChange={(e) => rename(e.target.value)}
                        />
                        <Button
                          variant="danger" wrap
                          disabled={
                            !name ||
                            busy ||
                            dirty ||
                            name !== (a.logicalPath || a.title)
                          }
                          onClick={() =>
                            run(async () => {
                              await deleteMedia(client.current!, a);
                              promptDelete(undefined);
                              rename("");
                              await browseAssets(
                                assetSource,
                                assets.length === 1
                                  ? Math.max(1, assetPage - 1)
                                  : assetPage,
                              );
                              studio.notice(m[8], "success");
                            })
                          }
                        >
                          {m[41]}
                        </Button>
                        <Button
                          variant="outline" wrap
                          disabled={busy}
                          onClick={() => promptDelete(undefined)}
                        >
                          {m[63]}
                        </Button>
                      </>
                    ) : (
                      <Button
                        variant="outline" wrap
                        disabled={busy || dirty || !!assetEdit}
                        onClick={() => {
                          rename("");
                          promptDelete(a);
                        }}
                      >
                        {m[46]}
                      </Button>
                    ))}
                  {a.assetType === "image" &&
                    a.assetId &&
                    a.revision &&
                    a.storageUpdatedAt &&
                    (assetEdit?.asset === a ? (
                      <>
                        <Input
                          aria-label={m[60]}
                          disabled={busy}
                          maxLength={512}
                          value={assetEdit.alt}
                          onChange={(e) =>
                            setAssetEdit({ asset: a, alt: e.target.value })
                          }
                        />
                        <Button
                          variant="primary" wrap
                          disabled={locked || busy}
                          onClick={() => run(saveAlt)}
                        >
                          {m[6]} · {m[60]}
                        </Button>
                        <Button
                          variant="outline" wrap
                          disabled={busy}
                          onClick={() => setAssetEdit(undefined)}
                        >
                          {m[12]}
                        </Button>
                      </>
                    ) : (
                      <Button
                        disabled={
                          busy || locked || !!assetEdit || !!remove || dirty
                        }
                        onClick={() =>
                          setAssetEdit({ asset: a, alt: a.alt ?? "" })
                        }
                      >
                        {m[60]} · {a.alt || a.title}
                      </Button>
                    ))}
                </div>
              ))}
              <div>
                {Object.entries(list.modules).map(([key, mod]) => (
                  <Button
                    key={key}
                    disabled={busy || dirty}
                    onClick={() =>
                      run(() => browse(client.current!, list, key))
                    }
                  >
                    {String(mod.name || key)}
                  </Button>
                ))}
              </div>
            </div>
            <div hidden={contentMode}>
              <Button
                variant="outline" wrap
                disabled={busy || dirty}
                onClick={() =>
                  run(async () => {
                    const { items } = await client.current!.request<{
                      items: { id: string }[];
                    }>("theme.list", { page: 1, pageSize: 100 });
                    setThemes(items.map((x) => x.id));
                  })
                }
              >
                {m[3]} · {m[24]}
              </Button>
              {!!themes.length && (
                <div>
                  {themes.map((id) => (
                    <Button
                      key={id}
                      disabled={busy || dirty}
                      onClick={() => {
                        setTheme(id);
                        setIndex(undefined);
                        setPath("");
                        display("");
                        type("");
                      }}
                    >
                      {id}
                    </Button>
                  ))}
                </div>
              )}
              {theme && (
                <>
                  <Button
                    disabled={busy || dirty}
                    onClick={() =>
                      run(async () => {
                        setIndex(await tree(client.current!, theme));
                        setPath("");
                      })
                    }
                  >
                    {m[24]}
                  </Button>
                  {index && (
                    <div>
                      {index.files
                        .filter((f) => f.kind === "text" || f.editable)
                        .map((f) => (
                          <Button
                            key={f.path}
                            disabled={busy || dirty}
                            onClick={() => run(() => showSource(f.path))}
                          >
                            {f.path}
                          </Button>
                        ))}
                    </div>
                  )}
                  {index && source && (
                    <>
                      <p>{source}</p>
                      <Textarea
                        rows={16}
                        aria-label={m[24]}
                        disabled={busy || locked || index.readOnly}
                        value={content}
                        onChange={(e) => {
                          edit(e.target.value);
                          mark(true);
                        }}
                      />
                      <Button
                        variant="primary" wrap
                        disabled={busy || !dirty || locked || index.readOnly}
                        onClick={() =>
                          run(async () => {
                            await saveSource(
                              client.current!,
                              index,
                              source,
                              content,
                            );
                            mark(false);
                            setPath("");
                            setIndex(await tree(client.current!, theme));
                            studio.notice(m[8], "success");
                          })
                        }
                      >
                        {m[6]}
                      </Button>
                      <Button
                        disabled={busy}
                        onClick={() => run(() => showSource(source))}
                      >
                        {m[12]}
                      </Button>
                    </>
                  )}
                  <Button
                    variant="outline" wrap
                    disabled={busy || dirty}
                    onClick={() =>
                      run(async () => {
                        const data = await client.current!.request<{
                          url: string;
                          ticket: string;
                          themeId: string;
                        }>("theme.preview-ticket-issue", {
                          themeId: theme,
                          path: "/",
                          locale: site.defaultLocale,
                        });
                        const url = new URL(data.url);
                        if (
                          url.protocol !== "https:" ||
                          url.username ||
                          url.password ||
                          !data.ticket ||
                          url.searchParams.get("ticket") !== data.ticket ||
                          data.themeId !== theme
                        )
                          throw Error("INVALID_RESPONSE");
                        display(url.href);
                      })
                    }
                  >
                    {m[29]}
                  </Button>
                  {preview && (
                    <iframe
                      title={m[29]}
                      sandbox=""
                      referrerPolicy="no-referrer"
                      src={preview}
                      style={{ width: "100%", height: 360 }}
                    />
                  )}
                  {site.renderMode !== "ssg" && (
                    <>
                      <p>
                        {m[34]} · {target}
                      </p>
                      <Input
                        aria-label={m[34]}
                        value={confirm}
                        onChange={(e) => type(e.target.value)}
                      />
                      <Button
                        variant="outline" wrap
                        disabled={busy || dirty || locked || confirm !== target}
                        onClick={() =>
                          run(async () => {
                            type("");
                            await client.current!.request(
                              "theme.publish",
                              { themeId: theme },
                              { confirm: target },
                            );
                            studio.notice(m[8], "success");
                          })
                        }
                      >
                        {m[31]}
                      </Button>
                    </>
                  )}
                </>
              )}
            </div>
            <div hidden={!contentMode}>
              {!!entries.length && (
                <div>
                  {entries.map((e) => (
                    <Button
                      key={e.id}
                      disabled={busy || dirty}
                      onClick={() =>
                        run(() =>
                          open({
                            id: e.id,
                            locale: String(site.defaultLocale),
                          }),
                        )
                      }
                    >
                      {String(e.title || e.id)}
                    </Button>
                  ))}
                  {total > 30 &&
                    [-1, 1].map((n) => (
                      <Button
                        key={n}
                        disabled={
                          busy ||
                          dirty ||
                          page + n < 1 ||
                          (page + n - 1) * 30 >= total
                        }
                        onClick={() =>
                          run(() =>
                            browse(client.current!, list, moduleName, page + n),
                          )
                        }
                      >
                        {n < 0 ? "←" : "→"}
                      </Button>
                    ))}
                </div>
              )}
              {selected && (
                <>
                  <h2>
                    {selected.id} · {selected.locale}
                  </h2>
                  <div>
                    {(Array.isArray(site.supportedLocales)
                      ? site.supportedLocales
                      : []
                    ).map((locale) => (
                      <Button
                        key={locale}
                        disabled={busy || dirty}
                        onClick={() => run(() => open({ ...selected, locale }))}
                      >
                        {locale}
                      </Button>
                    ))}
                  </div>
                  {pageId && selected.locale === site.defaultLocale && (
                    <Button
                      disabled={busy || dirty}
                      onClick={() =>
                        run(canvas ? () => open(selected) : () => openCanvas())
                      }
                    >
                      {canvas ? m[16] : m[21]}
                    </Button>
                  )}
                  {canvas ? (
                    <ServiceCanvas
                      m={m}
                      disabled={locked || busy}
                      value={content}
                      change={(v) => {
                        edit(v);
                        mark(true);
                      }}
                    />
                  ) : (
                    <>
                      <Button disabled={busy} onClick={() => toggle(!raw)}>
                        {raw ? m[13] : "JSON"}
                      </Button>
                      {!raw && properties.length && fields ? (
                        properties.map((f) => {
                          const key = String(f.key);
                          const value = fields![key];
                          if (
                            ![
                              "text",
                              "textarea",
                              "number",
                              "markdown",
                            ].includes(String(f.type)) ||
                            typeof value === "object"
                          )
                            return (
                              <pre key={key}>
                                {key} · {JSON.stringify(value)}
                              </pre>
                            );
                          const InputField =
                            f.type === "textarea" || f.type === "markdown"
                              ? Textarea
                              : Input;
                          return (
                            <label key={key}>
                              {String(f.label || key)}
                              <InputField
                                disabled={
                                  busy ||
                                  locked ||
                                  selected.locale !== site.defaultLocale
                                }
                                value={String(value ?? "")}
                                onChange={(e) => {
                                  edit(
                                    JSON.stringify(
                                      {
                                        ...fields,
                                        [key]:
                                          f.type === "number"
                                            ? Number(e.target.value)
                                            : e.target.value,
                                      },
                                      null,
                                      2,
                                    ),
                                  );
                                  mark(true);
                                }}
                              />
                            </label>
                          );
                        })
                      ) : (
                        <Textarea
                          rows={14}
                          aria-label={m[13]}
                          disabled={
                            busy ||
                            locked ||
                            selected.locale !== site.defaultLocale
                          }
                          value={content}
                          onChange={(e) => {
                            edit(e.target.value);
                            mark(true);
                          }}
                        />
                      )}
                    </>
                  )}{" "}
                  <div>
                    <Button
                      variant="primary" wrap
                      disabled={
                        !dirty ||
                        busy ||
                        locked ||
                        selected.locale !== site.defaultLocale
                      }
                      onClick={() => run(write)}
                    >
                      {m[6]}
                    </Button>
                    <Button
                      variant="outline" wrap
                      disabled={busy}
                      onClick={() => run(() => open(selected))}
                    >
                      {dirty ? m[12] : m[7]}
                    </Button>
                    <Button
                      variant="outline" wrap
                      disabled={busy || !dirty}
                      onClick={() =>
                        run(() => backup(JSON.parse(content), "draft"))
                      }
                    >
                      {m[36]}
                    </Button>
                    <Button
                      variant="outline" wrap
                      disabled={busy}
                      onClick={() =>
                        run(async () => {
                          const id = await prefix(selected);
                          showHistory(
                            (await store.list())
                              .filter((x) => x.startsWith(id))
                              .sort()
                              .reverse(),
                          );
                        })
                      }
                    >
                      {m[35]}
                    </Button>
                  </div>
                  {history.map((key) => (
                    <Button
                      variant="outline" wrap
                      key={key}
                      disabled={dirty || busy}
                      onClick={() => run(() => restore(key))}
                    >
                      {m[33]} · {key.slice(70)}
                    </Button>
                  ))}
                </>
              )}
            </div>
          </>
        )}
      </section>
    </AdvancedMode.Provider>
  );
}
