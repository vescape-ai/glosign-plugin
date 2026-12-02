import assert from "node:assert/strict";
import test from "node:test";
import { paginate, parsePageSize } from "../mcp/src/paging.mjs";

test("pages a large list and caps page size at 50", () => {
  const items = Array.from({ length: 45 }, (_, index) => ({ id: index + 1 }));
  const first = paginate(items, 1, 20);
  const second = paginate(items, 2, 20);
  const third = paginate(items, 3, 20);
  assert.equal(first.total, 45);
  assert.equal(first.hasNext, true);
  assert.equal(first.items.length, 20);
  assert.equal(second.items[0].id, 21);
  assert.equal(second.hasNext, true);
  assert.equal(third.items.length, 5);
  assert.equal(third.hasNext, false);
  assert.equal(parsePageSize(500), 50);
});
