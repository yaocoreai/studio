import { useState, useEffect } from "react";
import { Button, Textarea } from "@studio/ui";
import type { ProjectText } from "@studio/sdk/react";

import {
  definePlugin,
  projectFiles,
  useData,
  useStudio,
  type Item,
} from "@studio/sdk/react";
import { studio as manifest } from "./package.json";

import translations from "./languages/messages.json";

const messages: Record<string, string> = translations.messages;
const labels: Record<string, string[]> = translations.labels;

function parseList(text: string) {
  const [title, ...lines] = text.split(/\r?\n/).map((line) => line.trim());
  const entries = lines.filter(Boolean);
  if (!title || !entries.length) throw Error("Invalid list");
  return { title, entries };
}

function parseTrip(index: string, body: string) {
  const title = JSON.parse(index.replace(/^\uFEFF/, ""))?.title;
  if (typeof title !== "string" || !title.trim() || !body.trim())
    throw Error("Invalid trip");
  return { title: title.trim(), body };
}

type Props = { item: Item };

function Failure({ item }: Props) {
  const language = useStudio().config.language?.split("-")[0];
  return (
    <p role="alert" data-studio-check="failed">
      {messages[language ?? "en"] ?? messages.en} · {item.name}
    </p>
  );
}

type Source = {
  name: string;
  read: (signal?: AbortSignal) => Promise<ProjectText>;
  save: (
    text: string,
    revision: string,
  ) => Promise<{ text?: string; revision: string }>;
};
type Draft = Source & {
  base: ProjectText;
  text: string;
  conflict?: ProjectText;
  status?: string;
};
function Editor({ item, initial }: { item: Item; initial: Draft[] }) {
  const studio = useStudio();
  const [rows, setRows] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [save, saved, invalid, failed, conflict, accept, readonly] =
    labels[studio.config.language?.split("-")[0] ?? "en"] ?? labels.en;
  const dirty = busy || rows.some((r) => r.text !== r.base.text || r.conflict);
  useEffect(() => {
    studio.set("dirty:" + item.path, dirty);
  }, [dirty, item.path]);
  useEffect(
    () => () => {
      studio.set("dirty:" + item.path, false);
    },
    [item.path],
  );
  function patch(index: number, changes: Partial<Draft>) {
    setRows((current) =>
      current.map((row, i) => (i === index ? { ...row, ...changes } : row)),
    );
  }
  function writable(doc: ProjectText) {
    return (
      !studio.readonly &&
      !item.readOnly &&
      !item.guarded &&
      !item.blocked &&
      doc.editableText &&
      !!doc.revision
    );
  }
  async function commit(i: number) {
    const row = rows[i];
    if (busy || row.conflict || !writable(row.base)) return;
    setBusy(true);
    patch(i, { status: "" });
    try {
      const result = await row.save(row.text, row.base.revision);
      const text = result.text ?? row.text;
      patch(i, {
        base: { ...row.base, text, revision: result.revision },
        text,
        status: saved,
      });
    } catch {
      try {
        const current = await row.read();
        if (current.revision !== row.base.revision) {
          patch(i, { conflict: current });
          return;
        }
      } catch {
        // A failed read cannot establish a new revision.
      }
      patch(i, { status: failed });
    } finally {
      setBusy(false);
    }
  }
  let preview;
  try {
    if (item.dir) {
      const trip = parseTrip(rows[0].text, rows[1].text);
      preview = (
        <>
          <h1>{trip.title}</h1>
          <p style={{ whiteSpace: "pre-wrap" }}>{trip.body}</p>
        </>
      );
    } else {
      const list = parseList(rows[0].text);
      preview = (
        <>
          <h1>{list.title}</h1>
          <ul>
            {list.entries.map((entry, i) => (
              <li key={i}>{entry}</li>
            ))}
          </ul>
        </>
      );
    }
  } catch {
    preview = null;
  }
  return (
    <article
      style={{
        height: "100%",
        overflow: "auto",
        padding: 16,
        overflowWrap: "anywhere",
      }}
    >
      {preview ?? <p role="alert">{invalid}</p>}
      {rows.map((row, i) => {
        const editable =
          writable(row.base) && (!row.conflict || writable(row.conflict));
        return (
          <section
            key={row.name}
            style={{ display: "grid", gap: 8, marginBottom: 16 }}
          >
            <strong>{row.name}</strong>
            <Textarea
              aria-label={row.name}
              style={{ minHeight: 100 }}
              readOnly={busy || !editable}
              value={row.text}
              onChange={(e) => patch(i, { text: e.target.value, status: "" })}
            />
            {row.conflict && (
              <>
                <div role="alert">{conflict}</div>
                <pre style={{ whiteSpace: "pre-wrap" }}>
                  {row.conflict.text}
                </pre>
                {editable && (
                  <Button
                    disabled={busy}
                    onClick={() =>
                      patch(i, { base: row.conflict, conflict: undefined })
                    }
                  >
                    {accept}
                  </Button>
                )}
              </>
            )}
            {editable ? (
              <Button
                variant="primary"
                disabled={
                  busy ||
                  !preview ||
                  !!row.conflict ||
                  row.text === row.base.text
                }
                onClick={() => commit(i)}
              >
                {save} · {row.name}
              </Button>
            ) : (
              <small>{readonly}</small>
            )}
            {row.status && <span role="status">{row.status}</span>}
          </section>
        );
      })}
    </article>
  );
}

function Load({ item, sources }: Props & { sources: Source[] }) {
  const { data, error } = useData(
    async (signal) => {
      const rows: Draft[] = [];
      for (const source of sources) {
        const base = await source.read(signal);
        rows.push({ ...source, base, text: base.text });
      }
      if (item.dir) parseTrip(rows[0].text, rows[1].text);
      else parseList(rows[0].text);
      return rows;
    },
    [item.path],
  );
  if (error) return <Failure item={item} />;
  return data ? <Editor key={item.path} item={item} initial={data} /> : null;
}

function PackingList({ item }: Props) {
  const studio = useStudio();
  const source: Source = {
    name: item.name,
    async read(signal) {
      const file = await studio.api("read", { path: item.path }, signal);
      if (file.preview || typeof file.text !== "string")
        throw Error("Incomplete file");
      return file;
    },
    save: (text, revision) =>
      studio.api("save", { path: item.path, text, revision, returnRead: true }),
  };
  return <Load key={item.path} item={item} sources={[source]} />;
}

function Trip({ item }: Props) {
  const files = projectFiles(useStudio(), item.path);
  const sources: Source[] = ["index.json", "body.txt"].map((name) => ({
    name,
    read: (signal) => files.read(name, signal),
    save: (text, revision) => files.save(name, text, revision),
  }));
  return <Load key={item.path} item={item} sources={sources} />;
}

export default definePlugin(
  manifest.contributes.slots.map((row) =>
    row.slot === "resource.views"
      ? { ...row, view: row.id === "packing-list" ? PackingList : Trip }
      : row,
  ),
);
