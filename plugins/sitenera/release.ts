import type { pluginStorage } from "@studio/sdk/react";
type Store = ReturnType<typeof pluginStorage>;
// A fresh revision fences each outgoing mutation. No timer survives a closed view.
export async function exclusive<T>(
  store: Store,
  key: string,
  work: (renew: () => Promise<void>) => Promise<T>,
  now = Date.now,
) {
  const old = await store.read(key);
  if (old && (typeof old.value !== "number" || old.value > now()))
    throw Error("PUBLISH_BUSY");
  let rev = await store.write(key, now() + 90000, old?.revision ?? null);
  const renew = async () => {
    rev = await store.write(key, now() + 90000, rev);
  };
  try {
    return await work(renew);
  } finally {
    await store.remove(key, rev).catch(() => {});
  }
}
export type Task = {
  state: "prepared" | "submitted" | "published";
  target: string;
  head: string;
  revision: string;
  commit?: string;
  rollback?: boolean;
};
export async function reconcile(
  task: Task,
  remote: string,
  advance: (id: string) => Promise<string>,
) {
  if (task.state === "submitted" && task.commit === remote) return remote;
  if (remote !== task.head) throw Error("REMOTE_DIVERGED");
  if (task.state === "submitted" && task.commit) return advance(task.commit);
  if (task.state !== "prepared") throw Error("INVALID_TASK");
}
