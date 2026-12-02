import { Buffer } from "node:buffer";

const REDACTED = "[redacted]";
const REDACTED_URL = "[redacted-url]";
const MAX_DEPTH = 40;
const MAX_STRING = 8000;
const BINARY_STRING = 1500;

const SENSITIVE_KEY =
  /(password|passwd|secret|api[-_]?key|access[-_]?token|refresh[-_]?token|authorization|token|signing[-_]?(url|link|uri)|sign[-_]?(url|link|uri)|security|file[-_]?(data|bytes)|pdf[-_]?bytes)/i;

const URL_KEY = /^(url|uri|link|href|preview[-_]?url)$/i;

function isBinaryString(value) {
  if (value.startsWith("data:") && /;base64,/i.test(value.slice(0, 80))) {
    return true;
  }
  const compact = value.replace(/\s+/g, "");
  if (compact.startsWith("JVBERi0")) {
    return true;
  }
  if (value.length < BINARY_STRING) {
    return false;
  }
  if (compact.length < BINARY_STRING || compact.length % 4 !== 0) {
    return false;
  }
  return /^[A-Za-z0-9+/]+=*$/.test(compact);
}

export function sanitizeText(value, apiKey) {
  if (typeof value !== "string") {
    return value;
  }
  let text = value;
  if (apiKey && text.includes(apiKey)) {
    text = text.split(apiKey).join("[redacted-key]");
  }
  if (/^data:[^,]{0,80};base64,/i.test(text) || isBinaryString(text)) {
    return { omitted: "binary", chars: value.length };
  }
  text = text.replace(/https?:\/\/[^\s"'<>]+/gi, REDACTED_URL);
  if (text.length > MAX_STRING) {
    return `${text.slice(0, MAX_STRING)}…[truncated]`;
  }
  return text;
}

function markerFor(value) {
  if (typeof value === "string" && /^https?:\/\//i.test(value.trim())) {
    return REDACTED_URL;
  }
  if (typeof value === "string" && isBinaryString(value)) {
    return { omitted: "binary", chars: value.length };
  }
  return REDACTED;
}

export function sanitize(value, options = {}, depth = 0) {
  const apiKey = options.apiKey;
  if (value == null) {
    return value;
  }
  if (typeof value === "string") {
    return sanitizeText(value, apiKey);
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if (typeof value === "bigint") {
    return value.toString();
  }
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
    return { omitted: "binary", bytes: value.byteLength };
  }
  if (depth > MAX_DEPTH) {
    return "[truncated-depth]";
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitize(item, options, depth + 1));
  }
  if (typeof value === "object") {
    const output = {};
    for (const [key, child] of Object.entries(value)) {
      if (SENSITIVE_KEY.test(key) || URL_KEY.test(key)) {
        output[key] = markerFor(child);
        continue;
      }
      output[key] = sanitize(child, options, depth + 1);
    }
    return output;
  }
  return undefined;
}
