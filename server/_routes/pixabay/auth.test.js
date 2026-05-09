import assert from "node:assert/strict";
import test from "node:test";

import importHandler from "./import.js";
import searchHandler from "./search.js";

function createResponseCapture() {
  return {
    statusCode: 0,
    headers: {},
    body: "",
    setHeader(name, value) {
      this.headers[name.toLowerCase()] = value;
    },
    end(value) {
      this.body = String(value || "");
    },
    json() {
      return JSON.parse(this.body || "{}");
    },
  };
}

test("Pixabay search rejects unauthenticated requests with 401", async () => {
  const res = createResponseCapture();

  await searchHandler(
    {
      method: "GET",
      url: "/api/pixabay/search?q=music&type=video",
      headers: {},
    },
    res,
  );

  assert.equal(res.statusCode, 401);
  assert.equal(res.json().error, "Sign in is required to search stock assets.");
});

test("Pixabay import rejects unauthenticated requests with 401 before reading import body", async () => {
  const res = createResponseCapture();

  await importHandler(
    {
      method: "POST",
      url: "/api/pixabay/import",
      headers: {},
      body: { id: "12345", type: "video" },
    },
    res,
  );

  assert.equal(res.statusCode, 401);
  assert.equal(res.json().error, "Sign in is required to import stock assets.");
});
