import { fresh } from "./section-id";
import { Button, Input, Textarea } from "@studio/ui";

export function ServiceCanvas({
  m,
  value,
  change,
  disabled,
}: {
  m: string[];
  value: string;
  change: (value: string) => void;
  disabled: boolean;
}) {
  let page:
    | {
        slots?: Record<
          string,
          {
            id?: string;
            key?: string;
            settings?: { title?: string };
            messages?: { title?: string };
          }[]
        >;
      }
    | undefined;
  try {
    page = JSON.parse(value);
  } catch {}
  const items = page?.slots?.["page.main"] ?? [];
  function replace(next: unknown[]) {
    change(
      JSON.stringify(
        { ...page, slots: { ...page?.slots, "page.main": next } },
        null,
        2,
      ),
    );
  }
  return (
    <>
      {page &&
        typeof page === "object" &&
        !Array.isArray(page) &&
        (!("slots" in page) ||
          (page.slots &&
            typeof page.slots === "object" &&
            !Array.isArray(page.slots))) &&
        Array.isArray(items) && (
          <>
            <h3>page.main</h3>
            {items.map((item, i) => (
              <div key={i}>
                <Input
                  aria-label={m[22]}
                  disabled={disabled}
                  value={String(item?.key ?? "")}
                  onChange={(e) =>
                    replace(
                      items.map((old, n) =>
                        n !== i ? old : { ...item, key: e.target.value },
                      ),
                    )
                  }
                />
                {(item?.key === "intro" || item?.key === "title1") && (
                  <Input
                    aria-label={m[54]}
                    disabled={disabled}
                    value={String(
                      item.messages?.title ?? item.settings?.title ?? "",
                    )}
                    onChange={(e) => {
                      const title = e.target.value;
                      replace(
                        items.map((old, n) =>
                          n !== i
                            ? old
                            : {
                                ...item,
                                settings: { ...item.settings, title },
                                messages: { ...item.messages, title },
                              },
                        ),
                      );
                    }}
                  />
                )}
                {[-1, 1].map((delta) => (
                  <Button
                    key={delta}
                    disabled={disabled || !items.at(i + delta) || i + delta < 0}
                    onClick={() =>
                      replace(
                        items.map((old, n) =>
                          n === i
                            ? items[i + delta]
                            : n === i + delta
                              ? item
                              : old,
                        ),
                      )
                    }
                  >
                    {m[delta < 0 ? 50 : 51]}
                  </Button>
                ))}
                <Button
                  disabled={disabled}
                  onClick={() => replace(items.filter((_, n) => i !== n))}
                >
                  {m[46]}
                </Button>
              </div>
            ))}
            <Button
              disabled={disabled}
              onClick={() =>
                replace([
                  ...items,
                  {
                    id: fresh(page.slots ?? {}),
                    key: "intro",
                    settings: {},
                    messages: {},
                  },
                ])
              }
            >
              {m[49]}
            </Button>
          </>
        )}
      <Textarea
        aria-label="JSON"
        disabled={disabled}
        value={value}
        onChange={(e) => change(e.target.value)}
      />
    </>
  );
}
