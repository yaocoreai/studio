import type { RequestJSON } from "./remote";
const step = 131072,
  limit = 33554432;
export function bucket(
  account: string,
  name: string,
  prefix: string,
  send: RequestJSON,
) {
  if (
    !/^[0-9a-f]{32}$/.test(account) ||
    !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(name)
  )
    throw Error("INVALID_BUCKET");
  const base = "https://" + account + ".r2.cloudflarestorage.com/" + name + "/";
  async function call(method: string, key: string, options: object = {}) {
    if (
      !key.startsWith(prefix) ||
      key.split("/").some((s) => s === "." || s === "..")
    )
      throw Error("INVALID_KEY");
    const { status, text } = await send({
      base,
      address: base,
      method,
      body: JSON.stringify({ key, ...options }),
    });
    if (status < 200 || status >= 300) throw Error("R2_" + status);
    return JSON.parse(text);
  }
  return {
    base,
    async list(cursor = "") {
      const result = await call("LIST", prefix, { cursor });
      const xml = new TextDecoder().decode(
        Uint8Array.from(atob(result.data), (c) => c.charCodeAt(0)),
      );
      if (/<!DOCTYPE/i.test(xml)) throw Error("INVALID_LIST");
      const doc = new DOMParser().parseFromString(xml, "application/xml");
      if (doc.documentElement.localName !== "ListBucketResult")
        throw Error("INVALID_LIST");
      const keys = Array.from(
        doc.getElementsByTagName("Key"),
        (node) => node.textContent || "",
      );
      return {
        keys,
        cursor:
          doc.getElementsByTagName("NextContinuationToken")[0]?.textContent ||
          "",
      };
    },
    async put(key: string, data: Uint8Array) {
      if (data.length > limit) throw Error("SIZE_LIMIT");
      const upload = crypto.randomUUID();
      for (
        let offset = 0;
        offset < data.length || offset === 0;
        offset += step
      ) {
        let raw = "";
        for (
          let i = offset;
          i < Math.min(offset + step, data.length);
          i += 8192
        )
          raw += String.fromCharCode(...data.subarray(i, i + 8192));
        await call("PUT", key, {
          offset,
          upload,
          chunk: btoa(raw),
          last: offset + step >= data.length,
        });
      }
    },
    async get(key: string) {
      let offset = 0,
        etag = "",
        size = 0;
      const parts: Uint8Array<ArrayBuffer>[] = [];
      do {
        const response = await call("GET", key, { offset, etag });
        const bytes = Uint8Array.from(atob(response.data), (c) =>
          c.charCodeAt(0),
        );
        const match = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(response.range);
        if (offset && (etag !== response.etag || size !== Number(match?.[3])))
          throw Error("STALE_REVISION");
        if (
          response.range &&
          (!match ||
            +match[1] !== offset ||
            +match[2] + 1 !== offset + bytes.length)
        )
          throw Error("BAD_RANGE");
        size = match ? +match[3] : bytes.length;
        if (size > limit || (!bytes.length && size)) throw Error("SIZE_LIMIT");
        etag = response.etag;
        parts.push(bytes);
        offset += bytes.length;
      } while (offset < size);
      if (offset !== size) throw Error("BAD_RANGE");
      return new Blob(parts);
    },
    remove: (key: string) => call("DELETE", key),
  };
}
