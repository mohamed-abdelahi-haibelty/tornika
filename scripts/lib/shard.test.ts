import { describe, expect, it } from "vitest";
import { parseShard, shardOf } from "./shard.ts";

describe("parseShard", () => {
  it("reads index/total", () => {
    expect(parseShard("2/3")).toEqual({ index: 2, total: 3 });
  });

  it.each(["", "0/3", "4/3", "1/0", "a/b", "1/2/3", "1.5/2", "-1/2"])("refuses %j", (value) => {
    expect(parseShard(value)).toBeNull();
  });
});

describe("shardOf", () => {
  const pages = ["/", "/r/TESTCD", "/how-to-play", "/shop"];

  it("takes every nth item, starting at the shard's index", () => {
    expect(shardOf(pages, { index: 1, total: 3 })).toEqual(["/", "/shop"]);
    expect(shardOf(pages, { index: 2, total: 3 })).toEqual(["/r/TESTCD"]);
    expect(shardOf(pages, { index: 3, total: 3 })).toEqual(["/how-to-play"]);
  });

  it("covers every item exactly once across all shards", () => {
    for (const total of [1, 2, 3, 4, 5]) {
      const all = Array.from({ length: total }, (_, i) =>
        shardOf(pages, { index: i + 1, total }),
      ).flat();
      expect(all.sort()).toEqual([...pages].sort());
    }
  });

  it("leaves a shard empty when there are more shards than items", () => {
    expect(shardOf(["/"], { index: 2, total: 3 })).toEqual([]);
  });
});
