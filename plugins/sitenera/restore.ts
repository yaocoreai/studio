import type { Build } from "./publish";

export async function restoreCopy(
  build: Build,
  create: (name: string) => Promise<void>,
  write: (name: string, value: string, binary: boolean) => Promise<void>,
) {
  const seen = new Set<string>();
  async function ensure(path: string) {
    let name = "";
    const parts = path.split("/");
    if (
      !parts.every(
        (s) => /^[a-z0-9_-][a-z0-9._-]*$/i.test(s) && s !== "node_modules",
      )
    )
      throw Error("INVALID_PATH");
    for (const part of parts.slice(0, -1)) {
      name = name ? name + "/" + part : part;
      if (!seen.has(name)) {
        await create(name);
        seen.add(name);
      }
    }
  }
  for (const dir of ["pages", "data", "resources/local"])
    await ensure(dir + "/placeholder");
  for (const [file, value] of Object.entries(build.source)) {
    if (
      !/^(site\.json|manifest\.json|(?:pages|data|themes|resources\/local)\/.+)$/.test(
        file,
      )
    )
      throw Error("INVALID_PATH");
    await ensure(file);
    await write(file, value, false);
  }
  for (const [key, value] of Object.entries(build.media)) {
    if (
      !/^[a-z0-9-]+\.(?:jpg|jpeg|png|gif|avif|webp|mp3|mp4|webm|wav|pdf)$/.test(
        key,
      )
    )
      throw Error("INVALID_MEDIA");
    await write("resources/local/" + key, value, true);
  }
  await write(
    "project.json",
    JSON.stringify(
      { version: 2, mode: "static", theme: build.theme },
      null,
      2,
    ) + "\n",
    false,
  );
}
