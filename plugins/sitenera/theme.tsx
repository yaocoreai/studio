import { InlineMessage } from '@studio/ui'
import { Canvas } from "./canvas";
import { useEffect, useState } from "react";
import type { projectFiles } from "@studio/sdk/react";
import { Button, SelectField, Textarea } from "@studio/ui";
import type { Workspace } from "./project";

type Files = ReturnType<typeof projectFiles>;
export function ThemePanel({
  w,
  files,
  name,
  tab = "canvas",
  locked,
  m,
  onDirty,
  onEdit,
  reload,
}: {
  w: Workspace;
  files: Files;
  name: string;
  tab: string;
  locked: boolean;
  m: string[];
  onDirty: (value: boolean) => void;
  reload: () => void;
  onEdit: (route: Workspace["routes"][number]) => void;
}) {
  const base = "themes/" + name;
  const root =
    base + (["templates", "sections"].includes(tab) ? "/" + tab : "");
  const [path, change] = useState(root);
  const [items, list] = useState<Awaited<ReturnType<Files["list"]>>>([]);
  const [file, open] = useState<{
    path: string;
    text: string;
    revision: string;
    editableText: boolean;
  }>();
  const [text, edit] = useState("");
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  const [index, select] = useState("0");
  const [changed, mark] = useState(false);
  const route = w.routes[Number(index)];
  const dirty = !!file && file.text !== text;
  useEffect(() => {
    if (tab === "canvas") return;
    const c = new AbortController();
    list([]);
    fail("");
    files
      .list(path, c.signal)
      .then((items) => {
        if (!c.signal.aborted)
          list(items.filter((i) => !i.blocked && !i.guarded));
      })
      .catch((e) => {
        if (!c.signal.aborted) fail(String(e));
      });
    return () => c.abort();
  }, [path, files, tab]);
  async function read(next: string) {
    fail("");
    wait(true);
    try {
      const doc = await files.read(next);
      if ("protectedFields" in doc && doc.protectedFields)
        throw Error("PROTECTED_CONTENT");
      open({ ...doc, path: next });
      edit(doc.text);
      onDirty(false);
    } catch (e) {
      fail(String(e));
    } finally {
      wait(false);
    }
  }
  async function save() {
    if (!file || locked || !file.editableText || !file.revision || busy) return;
    wait(true);
    try {
      if (file.path.endsWith(".json")) JSON.parse(text);
      await files.save(file.path, text, file.revision);
      await read(file.path);
    } catch (e) {
      fail(String(e));
    } finally {
      wait(false);
    }
  }
  if (tab === "canvas")
    return (
      <>
        <SelectField
          label={m[43]}
          items={w.routes.map((r, i) => ({
            label: r.locale + " · " + r.path,
            value: String(i),
          }))}
          value={index}
          disabled={changed}
          onValueChange={select}
        />
        {route && (
          <article className="rounded-lg border p-6">
            <small>
              {name} / {route.template} · {route.path}
            </small>
            <h1 className="my-4 text-2xl font-semibold">{route.title}</h1>
            <p>{route.description}</p>
            <Canvas
              key={index}
              {...{ w, files, name, locked, m, route, reload }}
              onDirty={(v) => {
                mark(v);
                onDirty(v);
              }}
            />
            <Button disabled={changed} onClick={() => onEdit(route)}>
              {m[13]}
            </Button>
            {route.items?.map((r) => (
              <section key={r.href} className="border-t py-3">
                {r.title}
              </section>
            ))}
          </article>
        )}
      </>
    );
  return (
    <section style={{ display: "grid", gap: 10, minWidth: 0 }}>
      {error && <InlineMessage as="p" kind="alert">{error}</InlineMessage>}
      <small>{file?.path ?? path}</small>
      {!file && (
        <div>
          {path !== root && (
            <Button
              disabled={busy}
              onClick={() => change(path.slice(0, path.lastIndexOf("/")))}
            >
              ..
            </Button>
          )}
          {items.map((i) => (
            <Button
              key={i.name}
              disabled={
                busy ||
                (!i.dir &&
                  !/\.(astro|ts|js|css|json|html|md|txt|svg|mjs|tsx)$/.test(
                    i.name,
                  ))
              }
              onClick={() =>
                i.dir
                  ? change(path + "/" + i.name)
                  : void read(path + "/" + i.name)
              }
            >
              {i.name}
              {i.dir ? "/" : ""}
            </Button>
          ))}
        </div>
      )}
      {file && (
        <>
          <Textarea
            aria-label={m[24]}
            rows={18}
            className="font-mono"
            disabled={locked || busy || !file.editableText}
            value={text}
            onChange={(e) => {
              edit(e.target.value);
              onDirty(e.target.value !== file.text);
            }}
          />
          <div>
            <Button variant="primary" disabled={busy || !dirty || locked} onClick={save}>
              {m[6]}
            </Button>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => {
                open(undefined);
                onDirty(false);
              }}
            >
              {dirty ? m[12] : "←"}
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
