import test from "node:test";
import assert from "node:assert/strict";
import { validateChangeSet, validateReadPath } from "./github.js";

test("accepts a small, normal source change", () => {
  const changes = validateChangeSet([{ path: "src/app.js", content: "export const ok = true;" }]);
  assert.equal(changes.length, 1);
  assert.equal(changes[0].path, "src/app.js");
});

test("rejects traversal and absolute paths", () => {
  assert.throws(() => validateChangeSet([{ path: "../secrets.txt", content: "x" }]));
  assert.throws(() => validateChangeSet([{ path: "/etc/passwd", content: "x" }]));
  assert.throws(() => validateChangeSet([{ path: "src\\..\\secret", content: "x" }]));
});

test("rejects environment files and private keys", () => {
  assert.throws(() => validateChangeSet([{ path: ".env", content: "SECRET=x" }]));
  assert.throws(() => validateChangeSet([{ path: "keys/id_rsa", content: "private" }]));
  assert.throws(() => validateChangeSet([{ path: "certs/service.pem", content: "private" }]));
});

test("requires workflow changes to be reviewed separately", () => {
  assert.throws(() => validateChangeSet([{ path: ".github/workflows/deploy.yml", content: "name: deploy" }]));
});

test("rejects duplicate paths, too many files, and oversized content", () => {
  assert.throws(() => validateChangeSet([
    { path: "src/a.js", content: "one" },
    { path: "src/a.js", content: "two" }
  ]));
  assert.throws(() => validateChangeSet(Array.from({ length: 31 }, (_, i) => ({ path: "src/" + i + ".js", content: "" }))));
  assert.throws(() => validateChangeSet([{ path: "large.txt", content: "x".repeat(512_001) }]));
});
test("allows normal repository paths but blocks secret and traversal paths from reading", () => {
  assert.equal(validateReadPath("src/app.js"), "src/app.js");
  assert.throws(() => validateReadPath("../.env"));
  assert.throws(() => validateReadPath(".env.local"));
  assert.throws(() => validateReadPath("config/service.pem"));
  assert.throws(() => validateReadPath("src\\\\private.js"));
});
