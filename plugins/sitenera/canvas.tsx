import { InlineMessage } from '@studio/ui'
import { fresh } from "./section-id";
import { useEffect, useState, useRef } from "react";
import type { projectFiles } from "@studio/sdk/react";
import { Button, Textarea, Input } from "@studio/ui";
import { save, type Workspace } from "./project";
type Block = { id: string; key: string; setting?: Record<string, unknown> };
type Slots = Record<string, Block[]>;
export function Canvas({
  w,
  files,
  route,
  name,
  locked,
  m,
  onDirty,
  reload,
}: {
  w: Workspace;
  files: ReturnType<typeof projectFiles>;
  route: Workspace["routes"][number];
  name: string;
  locked: boolean;
  m: string[];
  onDirty: (dirty: boolean) => void;
  reload: () => void;
}) {
  const base = "pages/" + route.module + "/" + route.id + "/";
  const path = base + "locales/" + route.locale + ".json";
  const target = w.targets.find((t) => t.path === path);
  const [filter, search] = useState("");
  const [palette, setPalette] = useState<string[]>([]);
  const [draft, setDraft] = useState<Slots>();
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  const [custom, choose] = useState("");
  const [editing, edit] = useState<{ index: number; text: string }>();
  const drag = useRef<number | string | null>(null);
  useEffect(() => {
    const c = new AbortController();
    files
      .list("themes/" + name + "/sections", c.signal)
      .then((items) => {
        if (!c.signal.aborted)
          setPalette(
            items
              .filter((i) => i.dir && !i.blocked && !i.guarded)
              .map((i) => i.name),
          );
      })
      .catch(() => {
        if (!c.signal.aborted) fail("SECTIONS_UNAVAILABLE");
      });
    return () => c.abort();
  }, [files, name]);
  if (!target) return null;
  const doc = w.docs.get(path)!;
  const shared = JSON.parse(w.docs.get(base + "page.json")!.text).slots ?? {};
  const local: Slots = JSON.parse(doc.text).slots ?? {};
  const slots: Slots = { ...shared, ...(draft ?? local) };
  const slot = custom || Object.keys(slots)[0] || "page.main";
  const blocks = Object.hasOwn(slots, slot) ? slots[slot] : [];
  const disabled =
    locked ||
    busy ||
    !doc.editableText ||
    !/^[a-z][\w.-]*$/i.test(slot) ||
    ["constructor", "prototype"].includes(slot);
  function update(next: Block[]) {
    if (disabled) return;
    setDraft({ ...(draft ?? local), [slot]: next });
    onDirty(true);
    edit(undefined);
    fail("");
  }
  function move(from: number | string | null, to: number) {
    if (from === null || editing) return;
    const next = blocks.slice();
    if (typeof from === "string") {
      if (!palette.includes(from)) return;
      next.splice(to, 0, {
        id: fresh(slots),
        key: from,
        setting: { title: from },
      });
    } else if (next[from]) next.splice(to, 0, next.splice(from, 1)[0]);
    update(next);
  }
  async function persist() {
    if (!target || disabled || !draft || editing) return;
    wait(true);
    try {
      await save(files, w, target, { slots: JSON.stringify(draft) });
      onDirty(false);
      setDraft(undefined);
      reload();
    } catch (e) {
      fail(String(e));
    } finally {
      wait(false);
    }
  }
  return (
    <section className="grid gap-3 py-4">
      <label>
        {m[53]}
        <Input
          value={custom}
          placeholder={slot}
          disabled={!!editing || busy}
          onChange={(e) => choose(e.target.value)}
        />
      </label>
      <div>
        {Object.keys(slots).map((k) => (
          <Button
            key={k}
            disabled={!!editing || busy}
            onClick={() => choose(k)}
          >
            {k}
          </Button>
        ))}
      </div>
      {palette.length > 12 && (
        <Input
          aria-label={m[55]}
          placeholder={m[55]}
          value={filter}
          onChange={(e) => search(e.target.value)}
        />
      )}
      <div
        className="flex flex-wrap gap-1 overflow-auto"
        style={{ maxHeight: 180 }}
      >
        {palette
          .filter((k) => k.includes(filter.trim().toLowerCase()))
          .map((key) => (
            <Button
              variant="outline"
              key={key}
              disabled={disabled || !!editing}
              draggable={!disabled}
              onDragStart={(e) => {
                drag.current = key;
                e.dataTransfer.setData("text/plain", key);
              }}
              onDragEnd={() => (drag.current = null)}
              onClick={() => move(key, blocks.length)}
            >
              {m[49]} · {key}
            </Button>
          ))}
      </div>
      <div
        className="grid gap-2 rounded-lg border p-3"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          move(drag.current, blocks.length);
          drag.current = null;
        }}
      >
        <small>
          {slot} · {route.locale}
        </small>
        {blocks.map((b, i) => (
          <article
            key={b.id}
            className="rounded-lg border p-4"
            draggable={!disabled && !editing}
            onDragStart={(e) => {
              drag.current = i;
              e.dataTransfer.setData("text/plain", b.id);
            }}
            onDragEnd={() => (drag.current = null)}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              move(drag.current, i);
              drag.current = null;
            }}
          >
            <small>
              {b.key} · {b.id}
            </small>
            <h2 className="py-3 text-xl">
              {String(b.setting?.title ?? b.key)}
            </h2>
            <p>{String(b.setting?.description ?? "")}</p>
            {editing?.index === i ? (
              <>
                <div
                  className="flex flex-wrap gap-1 overflow-auto"
                  style={{ maxHeight: 124 }}
                >
                  {w.assetList
                    .filter((n) =>
                      /^[a-z0-9-]+\.(?:jpe?g|png|webp|avif|gif)$/.test(n),
                    )
                    .map((n) => (
                      <Button
                        disabled={disabled}
                        key={n}
                        onClick={() => {
                          try {
                            const next = JSON.parse(editing.text);
                            if (
                              !next ||
                              Array.isArray(next) ||
                              typeof next !== "object"
                            )
                              throw Error();
                            next.image = { reference: "asset.image", id: n };
                            edit({
                              index: i,
                              text: JSON.stringify(next, null, 2),
                            });
                            fail("");
                          } catch {
                            fail("INVALID_SETTINGS");
                          }
                        }}
                      >
                        {m[56] + " · " + n}
                      </Button>
                    ))}
                </div>
                <Textarea
                  aria-label={m[54]}
                  value={editing.text}
                  onChange={(e) => edit({ index: i, text: e.target.value })}
                />
                <Button
                  variant="outline"
                  disabled={disabled}
                  onClick={() => {
                    try {
                      const setting = JSON.parse(editing.text);
                      if (
                        !setting ||
                        Array.isArray(setting) ||
                        typeof setting !== "object"
                      )
                        throw Error();
                      update(
                        blocks.map((v, j) => (i === j ? { ...v, setting } : v)),
                      );
                    } catch {
                      fail("INVALID_SETTINGS");
                    }
                  }}
                >
                  {m[41]}
                </Button>
              </>
            ) : (
              <>
                <Button
                  variant="outline"
                  disabled={disabled || !!editing}
                  onClick={() => {
                    edit({
                      index: i,
                      text: JSON.stringify(b.setting ?? {}, null, 2),
                    });
                    onDirty(true);
                  }}
                >
                  {m[54]}
                </Button>
                <Button
                  disabled={disabled || !!editing || !i}
                  onClick={() => move(i, i - 1)}
                >
                  {m[50]}
                </Button>
                <Button
                  disabled={disabled || !!editing || i === blocks.length - 1}
                  onClick={() => move(i, i + 1)}
                >
                  {m[51]}
                </Button>
                <Button
                  disabled={disabled || !!editing}
                  onClick={() =>
                    update([
                      ...blocks.slice(0, i + 1),
                      { ...b, id: fresh(slots) },
                      ...blocks.slice(i + 1),
                    ])
                  }
                >
                  {m[52]}
                </Button>
                <Button
                  disabled={disabled || !!editing}
                  onClick={() => update(blocks.filter((_, j) => j !== i))}
                >
                  {m[46]}
                </Button>
              </>
            )}
          </article>
        ))}
      </div>
      <Button variant="primary" disabled={!draft || disabled || !!editing} onClick={persist}>
        {m[6]}
      </Button>
      <Button
        variant="outline"
        disabled={busy || (!draft && !editing)}
        onClick={() => {
          setDraft(undefined);
          edit(undefined);
          onDirty(false);
          fail("");
        }}
      >
        {m[12]}
      </Button>
      {error && <InlineMessage as="p" kind="alert">{error}</InlineMessage>}
    </section>
  );
}
