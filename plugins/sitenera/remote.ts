import {
  storageUpload,
  connectService,
  type ServiceClient,
} from "@sitenera/sdk/service";

export type Connection = { url: string; siteId: string };
export type RequestJSON = (
  input: { base: string; address: string; method: string; body: string },
  signal?: AbortSignal | null,
) => Promise<{ status: number; text: string }>;
export function serviceBase({ url, siteId }: Connection) {
  const parsed = new URL(url);
  if (
    !siteId ||
    parsed.protocol !== "https:" ||
    parsed.username ||
    parsed.password ||
    parsed.port ||
    parsed.search ||
    parsed.hash ||
    !["/", "/_", "/_/"].includes(parsed.pathname)
  )
    throw Error("INVALID_CONFIGURATION");
  return parsed.origin + "/_/admin/";
}
export async function connect(
  config: Connection,
  request: RequestJSON,
  signal: AbortSignal,
  transfer?: RequestJSON,
  workspace = false,
) {
  const base = serviceBase(config);
  // Only the trusted provider supplies an Authorization header. The SDK's
  // local transport marker and all other headers are discarded here.
  const send: typeof fetch = async (input, options) => {
    const address = String(input);
    const storage = new URL(base).origin + "/_/public/storage/";
    const isStorage =
      address.startsWith(storage) && options?.method === "POST" && !!transfer;
    if (
      (!address.startsWith(base) && !isStorage) ||
      (options?.body != null && typeof options.body !== "string")
    )
      throw Error("INVALID_REQUEST");
    const result = await (isStorage ? transfer! : request)(
      {
        base: isStorage ? storage : base,
        address,
        method: options?.method ?? "GET",
        body: options?.body ?? "",
      },
      options?.signal,
    );
    return new Response(result.text, {
      status: result.status,
      headers: { "content-type": "application/json" },
    });
  };
  return connectService({
    ...config,
    workspace,
    signal,
    agentKey: "agt-transport",
    fetch: send,
  });
}
export type Selected = { id: string; locale: string };
export async function readFields(
  client: ServiceClient,
  { id, locale }: Selected,
) {
  const response = await client.readFields({
    ownerType: "siteModuleEntry",
    ownerId: id,
    locale,
  });
  return response;
}
export async function overwrite(
  client: ServiceClient,
  target: Selected,
  revision: number,
  values: Record<string, unknown>,
  backup: (fields: Record<string, unknown>) => Promise<void>,
) {
  const site = await client.readSite();
  if (site.defaultLocale !== target.locale) throw Error("READ_ONLY");
  const owner = { ownerType: "siteModuleEntry" as const, ownerId: target.id };
  const current = await client.readFields({ ...owner, locale: target.locale });
  if (current.revision !== revision) throw Error("STALE_REVISION");
  await backup(current.fields);
  await client.saveFields({
    ...owner,
    expectedRevision: current.revision,
    values,
  });
}
export type Source = {
  themeId: string;
  revision: string;
  readOnly: boolean;
  files: { path: string; kind: string; editable?: boolean }[];
};
export async function tree(client: ServiceClient, themeId: string) {
  const raw = await client.request<Source>("theme.native-source", { themeId });
  if (!raw.revision || !Array.isArray(raw.files))
    throw Error("INVALID_RESPONSE");
  return { ...raw, themeId };
}
export async function sourceText(
  client: ServiceClient,
  index: Source,
  path: string,
) {
  if (
    !index.files.some(
      (x) => x.path === path && (x.kind === "text" || x.editable),
    ) ||
    path
      .split("/")
      .some((s) => !s || s === ".." || s === "." || s.includes("\\"))
  )
    throw Error("INVALID_PATH");
  const data = await client.request<{ text: string }>("theme.native-source", {
    themeId: index.themeId,
    revision: index.revision,
    path,
    format: "text",
  });
  if (typeof data.text !== "string") throw Error("INVALID_RESPONSE");
  return data.text;
}
export async function saveSource(
  client: ServiceClient,
  index: Source,
  path: string,
  text: string,
) {
  const current = await tree(client, index.themeId);
  if (current.readOnly || current.revision !== index.revision)
    throw Error("STALE_REVISION");
  const original = await sourceText(client, current, path);
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(original),
  );
  const originalHash = Array.from(new Uint8Array(hash), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  await client.request("theme.native-source-save", {
    themeId: index.themeId,
    path,
    text,
    originalHash,
  });
}

export type Channel = {
  id: string;
  label: string;
  capabilities?: { uploadResource?: boolean };
  config?: { mountKey?: string; storageKey?: string };
};
export async function uploadMedia(
  client: ServiceClient,
  source: Channel,
  file: File,
  authorize: (base: string) => Promise<void>,
  transfer: RequestJSON,
  signal: AbortSignal,
) {
  if (
    !source.capabilities?.uploadResource ||
    !source.config?.mountKey ||
    client.readOnly
  )
    throw Error("READ_ONLY");
  if (!file.size || file.size > 33554432 || /[\\/\x00-\x1f]/.test(file.name))
    throw Error("INVALID_FILE");
  const active = () => signal.throwIfAborted();
  active();
  await authorize(client.origin + "/_/public/storage/");
  active();
  const completed = await storageUpload(
    client,
    {
      signal,
      authorizeUpload: async (origin) => {
        await authorize(origin + "/");
        return true;
      },
      fetch: async (input, options) => {
        const address = String(input),
          base = new URL(address).origin + "/",
          body = options?.body;
        if (options?.method !== "PUT" || !(body instanceof Blob))
          throw Error("INVALID_REQUEST");
        const upload = crypto.randomUUID();
        const step = 131072;
        for (let offset = 0; offset < body.size; offset += step) {
          active();
          const last = offset + step >= body.size;
          const bytes = new Uint8Array(
            await body.slice(offset, offset + step).arrayBuffer(),
          );
          let raw = "";
          for (let i = 0; i < bytes.length; i += 8192)
            raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
          const result = await transfer(
            {
              base,
              address,
              method: "PUT",
              body: JSON.stringify({
                offset,
                upload,
                last,
                chunk: btoa(raw),
                headers: last
                  ? Object.fromEntries(new Headers(options.headers))
                  : undefined,
              }),
            },
            options.signal,
          );
          if (last) {
            const { etag } = JSON.parse(result.text);
            return new Response(null, {
              status: result.status,
              headers: etag ? { etag } : {},
            });
          }
          if (result.status !== 202) throw Error("UPLOAD_FAILED");
        }
        throw Error("INVALID_FILE");
      },
    },
    {
      id: source.id,
      config: { ...source.config, mountKey: source.config.mountKey },
    },
    file,
    active,
  );
  active();
  if (!completed?.id) throw Error("INVALID_RESPONSE");
  const result = await client.request<{ asset: { assetId: string } }>(
    "asset.storage-ensure",
    { sourceId: source.id, storageEntryId: completed.id },
  );
  if (!result.asset?.assetId) throw Error("INVALID_RESPONSE");
}
export async function deleteMedia(
  client: ServiceClient,
  asset: { assetId?: string; revision?: number; storageUpdatedAt?: string },
) {
  const { assetId, revision, storageUpdatedAt } = asset;
  if (!assetId || !revision || !Number.isSafeInteger(revision) || revision < 1)
    throw Error("REVISION_REQUIRED");
  const response = await client.request<{ deleted: boolean; id: string }>(
    storageUpdatedAt ? "asset.storage-delete" : "asset.extension-delete",
    storageUpdatedAt
      ? {
          assetId,
          expectedRevision: revision,
          expectedStorageUpdatedAt: storageUpdatedAt,
        }
      : { extensionId: assetId, expectedRevision: revision },
  );
  if (!response.deleted || response.id !== assetId)
    throw Error("INVALID_RESPONSE");
}
