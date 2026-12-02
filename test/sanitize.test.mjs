import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Buffer } from "node:buffer";
import test from "node:test";
import { sanitize } from "../mcp/src/sanitize.mjs";

const contract = JSON.parse(readFileSync(new URL("./fixtures/contract-detail.json", import.meta.url), "utf8"));

test("strips signing urls, tokens, passwords, and security objects", () => {
  const cleaned = sanitize(contract, { apiKey: "synthetic-live-key-should-not-leak" });
  const text = JSON.stringify(cleaned);
  assert.equal(cleaned.contract.signUrl, "[redacted-url]");
  assert.equal(cleaned.contract.userToken, "[redacted]");
  assert.equal(cleaned.contract.password, "[redacted]");
  assert.equal(cleaned.contract.security, "[redacted]");
  assert.equal(cleaned.contract.file.omitted, "binary");
  assert.equal(cleaned.contract.title, "합성 근로계약");
  assert.equal(cleaned.contract.receiverList[0].email, "signer@example.com");
  assert.equal(text.includes("sekret-token"), false);
  assert.equal(text.includes("synthetic-password"), false);
  assert.equal(text.includes("https://sign.example.test"), false);
});

test("strips raw file bytes and embedded urls", () => {
  const payload = {
    note: "서명 링크 https://sign.example.test/path?token=abc 를 제거",
    pdf: Buffer.from("%PDF-1.4 synthetic"),
    blob: new Uint8Array([1, 2, 3, 4]),
    document: `data:application/pdf;base64,${"A".repeat(80)}`,
    archive: "A".repeat(1600)
  };
  const cleaned = sanitize(payload);
  const text = JSON.stringify(cleaned);
  assert.equal(cleaned.note.includes("https://"), false);
  assert.match(cleaned.note, /\[redacted-url\]/);
  assert.equal(cleaned.pdf.omitted, "binary");
  assert.equal(cleaned.blob.omitted, "binary");
  assert.equal(cleaned.document.omitted, "binary");
  assert.equal(cleaned.archive.omitted, "binary");
  assert.equal(text.includes("%PDF"), false);
});

test("redacts the api key if it appears in a payload", () => {
  const cleaned = sanitize({ message: "key synthetic-live-key was echoed" }, { apiKey: "synthetic-live-key" });
  assert.equal(cleaned.message.includes("synthetic-live-key"), false);
  assert.match(cleaned.message, /\[redacted-key\]/);
});
