import { InlineMessage } from '@studio/ui'
import { useEffect, useState, useRef } from "react";
import { writeStream, projectFiles, useStudio, useTranslation } from "@studio/sdk/react";
import { EmptyState, LoadingState, Input, Button, Textarea } from "@studio/ui";
import { connect, serviceBase, type Connection } from "./remote";
import { useBroker } from "./online";
import type { ServiceClient } from "@sitenera/sdk/service";
import {
  differences,
  collect,
  attachment,
  upload,
  download,
  type Version,
} from "./portable";
type Row = {
  id: string;
  path?: string;
  surveyTitle?: string;
  reference?: string;
  createdAt: string;
  mark: string;
  read?: boolean;
  remark?: string;
  values?: Record<string, unknown>;
  files?: { id: string; fieldKey: string; contentType: string }[];
};
type Message = { seq: number; text: string; role: string };
type Report = {
  scope: string;
  timeZone?: string;
  trafficAvailable?: boolean;
  totals: { users: number | null; sessions: number; pageviews: number };
  sourceConversions?:
    | { channel: string; source: string; sessions: number; converted: number }[]
    | null;
  note?: string;
};
type Mode = "forms" | "chat" | "analytics" | "backup";
const date = (offset = 0) =>
  new Date(Date.now() - offset * 86400000).toISOString().slice(0, 10);
export function Workbench({
  files,
  m,
  locked,
  config,
}: {
  files: ReturnType<typeof projectFiles>;
  m: string[];
  locked: boolean;
  config?: Connection;
}) {
  const panel = useRef<HTMLElement>(null);
  const t = useTranslation();
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    let intersecting = false;
    const update = () => setVisible(intersecting && !document.hidden);
    const observer = new IntersectionObserver((entries) => {
      intersecting = entries[entries.length - 1].isIntersecting;
      update();
    });
    observer.observe(panel.current!);
    document.addEventListener("visibilitychange", update);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  const studio = useStudio(),
    broker = useBroker();
  const [address, setAddress] = useState(config ?? { url: "", siteId: "site" });
  const client = useRef<ServiceClient | undefined>(undefined),
    controller = useRef<AbortController | undefined>(undefined);
  const [access, grant] = useState(""),
    [mode, select] = useState<Mode>("forms"),
    [busy, wait] = useState(false),
    [status, report] = useState("");
  const [history, setHistory] = useState<{
      version: number;
      items: Version[];
    }>(),
    [destination, target] = useState("");
  const [rows, list] = useState<Row[]>([]),
    [page, number] = useState(1),
    [keyword, search] = useState(""),
    [total, count] = useState(0);
  const [selected, pick] = useState<Row>(),
    [messages, show] = useState<Message[]>([]),
    [draft, edit] = useState("");
  const [from, start] = useState(date(6)),
    [to, end] = useState(date()),
    [stats, display] = useState<Report>(),
    [time, stamp] = useState("");
  const [auto, enable] = useState(false),
    [pending, queue] = useState(0),
    [diff, compare] = useState<string[]>(),
    [savePath, path] = useState("");
  const [unread, notify] = useState<string[]>([]),
    [offline, network] = useState(false);
  const active = useRef(false);
  function close() {
    controller.current?.abort();
    controller.current = undefined;
    client.current?.close();
    client.current = undefined;
    active.current = false;
  }
  useEffect(() => close, []);
  function clear() {
    compare(undefined);
    path("");
    list([]);
    pick(undefined);
    show([]);
    display(undefined);
    count(0);
    stamp("");
    setHistory(undefined);
  }
  function disconnect() {
    enable(false);
    queue(0);
    notify([]);
    network(false);
    close();
    grant("");
    clear();
    edit("");
    report("");
    wait(false);
    search("");
  }
  async function run(fn: () => Promise<void>) {
    if (active.current) return;
    if (fn === open) {
      close();
      controller.current = new AbortController();
    }
    active.current = true;
    wait(true);
    report("");
    const signal = controller.current?.signal;
    try {
      await fn();
    } catch (e) {
      if (!signal?.aborted) {
        enable(false);
        const code = (e as { status?: number })?.status;
        report(
          code === 409 ? m[80] : code === 403 || code === 401 ? m[81] : m[82],
        );
        if (code === 403 || code === 401) {
          disconnect();
          report(m[81]);
          grant("");
          edit("");
        }
      }
    } finally {
      if (signal === controller.current?.signal || !controller.current) {
        active.current = false;
        wait(false);
      }
    }
  }
  async function load(tab: Mode, p = 1, q = keyword) {
    const c = client.current!;
    clear();
    edit("");
    number(p);
    select(tab);
    if (tab === "backup") setHistory(await c.request("site.backups"));
    else if (tab === "analytics")
      display(await c.request("analytics.overview", { from, to }));
    else {
      const data = await c.request<{ items: Row[]; total: number }>(
        tab === "forms" ? "survey-submission.list" : "chat.conversations",
        { page: p, pageSize: 20, ...(q.trim() ? { keyword: q.trim() } : {}) },
      );
      list(data.items);
      count(data.total);
    }
    stamp(new Date().toISOString());
  }
  async function open() {
    const abort = controller.current!;
    await broker.authorize(serviceBase(address));
    abort.signal.throwIfAborted();
    const c = await connect(
      address,
      broker.request,
      abort.signal,
      undefined,
      true,
    );
    client.current = c;
    const info = await c.request<{ access: string }>("site.workspace");
    if (
      ![
        "forms",
        "chat",
        "analytics",
        "operations",
        "backup",
        "restore",
      ].includes(info.access)
    )
      throw Error("INVALID_ACCESS");
    grant(info.access);
    await load(
      info.access === "operations"
        ? "forms"
        : info.access === "restore"
          ? "backup"
          : (info.access as Mode),
    );
  }
  async function thread(id: string) {
    const c = client.current!;
    const result = await c.request<{ messages: Message[] }>(
      "chat.conversation",
      { conversationId: id },
    );
    if (client.current === c) {
      show(result.messages);
      await acknowledge(id, result.messages);
      stamp(new Date().toISOString());
    }
  }
  async function backup() {
    const c = client.current!,
      signal = controller.current!.signal;
    const blob = await files.pack(signal);
    signal.throwIfAborted();
    await upload(c, blob, history!.version);
    await load("backup");
    queue((n) => (n === pending ? 0 : n));
    studio.notice(m[8], "success");
  }
  useEffect(() => {
    if (!auto || config || access !== "backup") return;
    return files.watch(() => queue((n) => n + 1));
  }, [files, auto, access, config]);
  useEffect(() => {
    if (!auto || !history || !pending || busy || locked || !client.current)
      return;
    const timer = setTimeout(() => void run(backup), 1200);
    return () => clearTimeout(timer);
  }, [auto, pending, history, busy, locked]);
  useEffect(() => {
    if (!visible || !["operations", "chat"].includes(access)) return;
    const c = client.current!,
      abort = new AbortController(),
      signal = abort.signal;
    let cursor = "",
      timer: ReturnType<typeof setTimeout>;
    async function listen() {
      let delay = 200;
      try {
        const result = await c.request<{
          cursor: string;
          unread: { id: string; seq: number }[];
        }>("chat.events", cursor ? { cursor } : {}, { signal });
        if (signal.aborted) return;
        network(false);
        const changed = cursor !== result.cursor;
        if (active.current) {
          delay = 800;
          return;
        }
        cursor = result.cursor;
        const ids = result.unread.map((r) => r.id);
        notify(ids);
        if (
          mode === "chat" &&
          selected &&
          ids.includes(selected.id) &&
          changed
        ) {
          const data = await c.request<{ messages: Message[] }>(
            "chat.conversation",
            { conversationId: selected.id },
            { signal },
          );
          if (!signal.aborted && !active.current) {
            show(data.messages);
            stamp(new Date().toISOString());
            if (!locked) await acknowledge(selected.id, data.messages);
          }
        } else if (mode === "chat" && changed && !selected) {
          const data = await c.request<{ items: Row[]; total: number }>(
            "chat.conversations",
            {
              page,
              pageSize: 20,
              ...(keyword.trim() ? { keyword: keyword.trim() } : {}),
            },
            { signal },
          );
          if (!signal.aborted && !active.current) {
            list(data.items);
            count(data.total);
          }
        }
      } catch (error) {
        if (signal.aborted) return;
        if ([401, 403].includes((error as { status: number }).status)) {
          abort.abort();
          disconnect();
          report(m[81]);
          return;
        }
        network(true);
        delay = 4000;
        cursor = "";
      } finally {
        if (!signal.aborted) timer = setTimeout(listen, delay);
      }
    }
    void listen();
    return () => {
      abort.abort();
      clearTimeout(timer);
    };
  }, [visible, access, mode, selected, page, keyword, locked]);
  async function acknowledge(id: string, items: Message[]) {
    const last = items.filter((x) => x.role === "user").at(-1);
    if (!last || locked) return;
    await client.current!.request("chat.seen", { id, seq: last.seq });
    notify((ids) => ids.filter((x) => x !== id));
  }
  async function markRead(row: Row, read: boolean) {
    await client.current!.request("survey-submission.seen", {
      id: row.id,
      read,
    });
    list((rows) => rows.map((r) => (r.id === row.id ? { ...r, read } : r)));
    pick({ ...row, read });
  }
  const disabled = busy || locked;
  return (
    <section ref={panel} className="grid gap-3 rounded-lg border p-4">
      <h2 className="font-semibold">{m[65]}</h2>
      {!access ? (
        <>
          {!config && (
            <div className="grid gap-2">
              <label>
                {t("Service URL")}
                <Input
                  disabled={busy}
                  value={address.url}
                  onChange={(e) =>
                    setAddress({ ...address, url: e.target.value })
                  }
                />
              </label>
              <label>
                {t("Site ID")}
                <Input
                  disabled={busy}
                  value={address.siteId}
                  onChange={(e) =>
                    setAddress({ ...address, siteId: e.target.value })
                  }
                />
              </label>
            </div>
          )}
          <Button
            variant="outline" wrap
            disabled={busy || !address.url || !address.siteId}
            onClick={() => run(open)}
          >
            {m[66]}
          </Button>
        </>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {(["forms", "chat", "analytics", "backup"] as const).map(
              (tab, i) =>
                (access === tab ||
                  (access === "operations" && i < 3) ||
                  (access === "restore" && i === 3)) && (
                  <Button
                    key={tab}
                    disabled={busy}
                    variant={tab === mode ? "primary" : "ghost"}
                    onClick={() =>
                      run(async () => {
                        search("");
                        await load(tab, 1, "");
                      })
                    }
                  >
                    {m[67 + i]}
                  </Button>
                ),
            )}
            <Button variant="outline" wrap disabled={busy} onClick={() => run(() => load(mode, page))}>
              {m[7]}
            </Button>
            <Button variant="outline" wrap onClick={disconnect}>{m[71]}</Button>
          </div>
          {offline && <InlineMessage as="p" kind="status">{m[96]}</InlineMessage>}
          {unread.length > 0 && (
            <InlineMessage as="p" kind="status">
              {m[95]} · {unread.length}
            </InlineMessage>
          )}
          {time && (
            <small>
              Service · {address.siteId} · {time}
            </small>
          )}
          {mode === "backup" ? (
            <>
              <p>{m[83]}</p>
              {!config && access === "backup" && (
                <>
                  <Button
                    variant="outline" wrap
                    disabled={disabled || !history}
                    onClick={() => enable(!auto)}
                  >
                    {auto ? m[88] : m[87]}
                  </Button>
                  {pending > 0 && <p>{m[89]}</p>}
                  <Button
                    variant="outline" wrap
                    disabled={disabled}
                    onClick={() =>
                      run(async () =>
                        report(
                          m[91] + " · " + (await collect(client.current!)),
                        ),
                      )
                    }
                  >
                    {m[91]}
                  </Button>
                </>
              )}
              {diff && (diff.length ? (
                <pre className="max-h-64 overflow-auto">{diff.join("\n")}</pre>
              ) : <EmptyState compact>{m[39]}</EmptyState>)}
              {history && (
                <>
                  {!config && access === "backup" && (
                    <Button variant="outline" wrap disabled={disabled} onClick={() => run(backup)}>
                      {m[72]} · v{history.version}
                    </Button>
                  )}
                  <label>
                    {m[73]}
                    <Input
                      disabled={busy}
                      value={destination}
                      onChange={(e) => target(e.target.value)}
                    />
                  </label>
                  {history.items.map((v, index) => (
                    <div key={v.version} className="flex flex-wrap gap-2">
                      {index > 0 && (
                        <Button
                          disabled={busy}
                          onClick={() =>
                            run(async () => {
                              const c = client.current!,
                                signal = controller.current!.signal;
                              const newer = history.items[index - 1];
                              const results = await differences(
                                await download(c, newer),
                                await download(c, v),
                              );
                              if (!signal.aborted)
                                compare([
                                  "v" + v.version + " → v" + newer.version,
                                  ...results,
                                ]);
                            })
                          }
                        >
                          v{v.version} → v{history.items[index - 1]?.version}
                        </Button>
                      )}
                      {!config && (
                        <Button
                          disabled={busy}
                          onClick={() =>
                            run(async () => {
                              const c = client.current!,
                                signal = controller.current!.signal;
                              const results = await differences(
                                await files.pack(signal),
                                await download(c, v),
                              );
                              if (!signal.aborted)
                                compare([
                                  "v" + v.version + " · " + v.createdAt,
                                  ...results,
                                ]);
                            })
                          }
                        >
                          {m[90]} v{v.version}
                        </Button>
                      )}
                      <Button
                        variant="outline" wrap
                        key={v.version}
                        disabled={
                          disabled || !destination.endsWith(".sitenera")
                        }
                        onClick={() =>
                          run(async () => {
                            const signal = controller.current!.signal;
                            const blob = await download(client.current!, v);
                            signal.throwIfAborted();
                            const result = await projectFiles(
                              studio,
                              destination,
                            ).unpack(blob, signal);
                            report(m[8] + " · " + result);
                          })
                        }
                      >
                        {m[33]} v{v.version} · {v.createdAt} ·{" "}
                        {v.digest.slice(0, 10)}
                      </Button>
                    </div>
                  ))}
                </>
              )}
            </>
          ) : mode === "analytics" ? (
            <>
              <div className="flex gap-2">
                <Input
                  type="date"
                  value={from}
                  disabled={busy}
                  onChange={(e) => {
                    start(e.target.value);
                    display(undefined);
                  }}
                />
                <Input
                  type="date"
                  value={to}
                  disabled={busy}
                  onChange={(e) => {
                    end(e.target.value);
                    display(undefined);
                  }}
                />
              </div>
              {stats && (
                <>
                  <strong>
                    {stats.scope} · {stats.timeZone}
                  </strong>
                  <div>
                    {[
                      stats.totals.pageviews,
                      stats.totals.sessions,
                      stats.totals.users,
                    ].map((n, i) => (
                      <p key={i}>
                        {m[84 + i]} ·{" "}
                        {stats.trafficAvailable === false ? "—" : (n ?? "—")}
                      </p>
                    ))}
                  </div>
                  <strong>{m[97]}</strong>
                  {stats.sourceConversions?.map((r) => (
                    <p key={JSON.stringify([r.channel, r.source])}>
                      {r.channel} · {r.source} · {r.converted}/{r.sessions} ·{" "}
                      {r.sessions
                        ? ((100 * r.converted) / r.sessions).toFixed(2) + "%"
                        : "—"}
                    </p>
                  ))}
                  {!stats.sourceConversions?.length && (
                    <p>{stats.sourceConversions ? m[39] : "—"}</p>
                  )}
                  <p>{stats.note}</p>
                </>
              )}
            </>
          ) : (
            <>
              <label>
                {m[74]}
                <Input
                  value={keyword}
                  disabled={busy}
                  onChange={(e) => search(e.target.value)}
                />
              </label>
              <div className="flex gap-2">
                <Button variant="outline" wrap disabled={busy} onClick={() => run(() => load(mode))}>
                  {m[74]}
                </Button>
                <Button
                  disabled={busy || page === 1}
                  onClick={() => run(() => load(mode, page - 1))}
                >
                  {m[75]}
                </Button>
                <Button
                  disabled={busy || page * 20 >= total}
                  onClick={() => run(() => load(mode, page + 1))}
                >
                  {m[47]}
                </Button>
                {page} · {total}
              </div>
              {!busy && !status && !rows.length && <EmptyState compact>{m[39]}</EmptyState>}
              {rows.map((row) => (
                <Button
                  key={row.id}
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      pick(undefined);
                      show([]);
                      edit(row.remark ?? "");
                      if (mode === "chat") await thread(row.id);
                      path("");
                      if (mode === "forms" && !locked && !row.read)
                        await markRead(row, true);
                      else pick(row);
                    })
                  }
                >
                  {((mode === "forms" && !row.read) ||
                    (mode === "chat" && unread.includes(row.id))) &&
                    "● "}
                  {row.surveyTitle || row.path} · {row.reference} ·{" "}
                  {row.createdAt} · {row.mark}
                </Button>
              ))}
              {selected && (
                <>
                  {mode === "forms" ? (
                    <>
                      <Button
                        variant="outline" wrap
                        disabled={disabled}
                        onClick={() =>
                          run(() => markRead(selected, !selected.read))
                        }
                      >
                        {selected.read ? m[93] : m[92]}
                      </Button>
                      {!!selected.files?.length && (
                        <label>
                          {m[94]}
                          <Input
                            value={savePath}
                            disabled={disabled}
                            onChange={(e) => path(e.target.value)}
                          />
                        </label>
                      )}
                      {Object.entries(selected.values ?? {}).map(([k, v]) => (
                        <p key={k}>
                          {k} · {String(v)}
                        </p>
                      ))}
                      {selected.files?.map((f) => (
                        <p key={f.id}>
                          {f.fieldKey} · {f.contentType}
                          <Button
                            variant="outline" wrap
                            disabled={disabled || !savePath.trim()}
                            onClick={() =>
                              run(async () => {
                                const signal = controller.current!.signal;
                                const blob = await attachment(
                                  client.current!,
                                  f.id,
                                );
                                signal.throwIfAborted();
                                await writeStream(savePath, blob, "", signal);
                                studio.notice(m[8], "success");
                              })
                            }
                          >
                            {m[45]}
                          </Button>
                        </p>
                      ))}
                    </>
                  ) : (
                    messages.map((msg) => (
                      <p key={msg.seq}>
                        {msg.role} · {msg.text}
                      </p>
                    ))
                  )}
                  <div className="flex gap-2">
                    {["pending", "useful", "spam"].map((mark, i) => (
                      <Button
                        key={mark}
                        disabled={disabled}
                        onClick={() =>
                          run(async () => {
                            await client.current!.request(
                              mode === "chat"
                                ? "chat.mark"
                                : "survey-submission.mark",
                              { id: selected.id, mark },
                            );
                            await load(mode, page);
                          })
                        }
                      >
                        {m[77 + i]}
                      </Button>
                    ))}
                  </div>
                  <Textarea
                    value={draft}
                    disabled={disabled}
                    onChange={(e) => edit(e.target.value)}
                  />
                  <Button
                    variant="primary" wrap
                    disabled={disabled || (mode === "chat" && !draft.trim())}
                    onClick={() =>
                      run(async () => {
                        if (mode === "chat") {
                          await client.current!.request("chat.reply", {
                            conversationId: selected.id,
                            after: messages.at(-1)?.seq ?? 0,
                            text: draft,
                          });
                          edit("");
                          await thread(selected.id);
                        } else {
                          await client.current!.request(
                            "survey-submission.remark",
                            { id: selected.id, remark: draft },
                          );
                          await load(mode, page);
                        }
                      })
                    }
                  >
                    {mode === "chat" ? m[76] : m[6]}
                  </Button>
                </>
              )}
            </>
          )}
        </>
      )}
      {busy && <LoadingState compact>{m[11]}</LoadingState>}
      {status && <InlineMessage as="p" kind="status">{status}</InlineMessage>}
    </section>
  );
}
