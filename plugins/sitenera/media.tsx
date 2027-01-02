import { InlineMessage } from '@studio/ui'
import { useEffect, useState } from "react";
import { readStream, writeStream } from "@studio/sdk/react";
import { Button, FilePicker, Input } from "@studio/ui";
const mime: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  svg: "image/svg+xml",
  mp4: "video/mp4",
  webm: "video/webm",
  wav: "audio/wav",
  mp3: "audio/mpeg",
  pdf: "application/pdf",
};
export function type(name: string) {
  const ext = name.split(".").at(-1)!;
  return /^[a-z0-9-]+\.[a-z0-9]+$/.test(name) && Object.hasOwn(mime, ext)
    ? mime[ext]
    : "";
}
export async function bytes(path: string, max: number, signal?: AbortSignal) {
  const result = await readStream(path, { signal });
  if (result.size > max) {
    await result.stream.cancel();
    throw Error("SIZE_LIMIT");
  }
  const bytes = await new Response(result.stream).arrayBuffer();
  if (bytes.byteLength > max) throw Error("SIZE_LIMIT");
  return new Uint8Array(bytes);
}
export function Media({
  root,
  names,
  locked,
  m,
  reload,
}: {
  root: string;
  names: string[];
  locked: boolean;
  m: string[];
  reload: () => void;
}) {
  const [name, choose] = useState("");
  const [preview, show] = useState("");
  const [error, fail] = useState("");
  const [filter, search] = useState("");
  const [files, set] = useState<File[]>([]);
  const [busy, wait] = useState(false);
  const [page, turn] = useState(0);
  const results = names.filter((x) => x.includes(filter));
  const base = root + "/resources/local/";
  useEffect(() => {
    show("");
    fail("");
    if (!type(name) || type(name) === "application/pdf") return;
    let url = "";
    const c = new AbortController();
    bytes(base + name, 32 * 1024 * 1024, c.signal)
      .then((data) => {
        if (c.signal.aborted) return;
        url = URL.createObjectURL(new Blob([data], { type: type(name) }));
        show(url);
      })
      .catch((e) => {
        if (!c.signal.aborted) fail(String(e));
      });
    return () => {
      c.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [base, name]);
  async function upload() {
    if (locked || busy) return;
    wait(true);
    fail("");
    try {
      for (const file of files) {
        if (
          !type(file.name) ||
          file.name.endsWith(".svg") ||
          names.includes(file.name)
        )
          throw Error("INVALID_OR_EXISTING_FILE");
        await writeStream(base + file.name, file);
      }
      set([]);
      reload();
    } catch (e) {
      fail(String(e));
    } finally {
      wait(false);
    }
  }
  return (
    <div className="grid gap-3">
      {!locked && (
        <>
          <FilePicker files={files} onChange={set} />
          <Button variant="primary" disabled={!files.length || busy} onClick={upload}>
            {m[6]}
          </Button>
        </>
      )}
      <Input
        aria-label={m[19]}
        value={filter}
        onChange={(e) => {
          search(e.target.value);
          turn(0);
        }}
      />
      <div>
        {results.slice(page * 50, page * 50 + 50).map((n) => (
          <Button key={n} onClick={() => choose(n)}>
            {n}
          </Button>
        ))}
      </div>
      {results.length > 50 && (
        <div>
          {[-1, 1].map((n) => (
            <Button
              key={n}
              disabled={page + n < 0 || (page + n) * 50 >= results.length}
              onClick={() => turn(page + n)}
            >
              {n < 0 ? "←" : "→"}
            </Button>
          ))}
        </div>
      )}
      {error && <InlineMessage as="p" kind="alert">{error}</InlineMessage>}
      {preview &&
        (type(name).startsWith("image/") ? (
          <img
            alt={name}
            src={preview}
            style={{ maxHeight: 380, maxWidth: "100%" }}
          />
        ) : type(name).startsWith("audio/") ? (
          <audio controls src={preview} />
        ) : (
          <video
            controls
            src={preview}
            style={{ maxHeight: 380, maxWidth: "100%" }}
          />
        ))}
    </div>
  );
}
