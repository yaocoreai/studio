export function fresh(slots: Record<string, { id?: string }[]>) {
  const ids = new Set(
    Object.values(slots)
      .flat()
      .map((x) => x?.id),
  );
  for (let n = 0; n < 17576; n++) {
    const id = String.fromCharCode(
      97 + Math.floor(n / 676),
      97 + (Math.floor(n / 26) % 26),
      97 + (n % 26),
    );
    if (!ids.has(id)) return id;
  }
  throw Error("SECTION_LIMIT");
}
