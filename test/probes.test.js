// Run with node --test on Node.js 18+ after npm ci.
const test = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const os = require("node:os");
const express = require("express");
const { router, markReady } = require("../src/routes/health");
const info = require("../src/routes/info");
const { appName, appVersion } = require("../src/config");

test("Kubernetes probes and pod identity", async (t) => {
  const app = express();
  app.use("/", router);
  app.use("/info", info);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const base = "http://127.0.0.1:" + server.address().port;

  async function get(path, status) {
    const response = await fetch(base + path);
    assert.equal(response.status, status, path);
    assert.match(response.headers.get("content-type"), /^application\/json/);
    return response.json();
  }

  await t.test("startup keeps liveness healthy while blocking traffic", async () => {
    assert.deepEqual(await get("/health", 200), { status: "ok" });
    assert.deepEqual(await get("/ready", 503), { status: "starting" });
  });

  markReady();
  await t.test("readiness changes without affecting liveness", async () => {
    assert.deepEqual(await get("/ready", 200), { status: "ready" });
    assert.deepEqual(await get("/health", 200), { status: "ok" });
  });

  await t.test("info identifies the running instance", async () => {
    const data = await get("/info", 200);
    assert.equal(data.name, appName);
    assert.equal(data.version, appVersion);
    assert.equal(data.instance, os.hostname());
    assert.equal(new Date(data.timestamp).toISOString(), data.timestamp);
  });
});
