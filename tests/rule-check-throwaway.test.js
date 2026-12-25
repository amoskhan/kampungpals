const test = require("node:test");
const assert = require("node:assert");
test("fails on purpose to check the rule on main", () => assert.fail("on purpose"));
