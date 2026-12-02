export class InputError extends Error {
  constructor(message) {
    super(message);
    this.name = "InputError";
  }
}

export function requireText(value, label, { max = 200, pattern } = {}) {
  if (typeof value !== "string") {
    throw new InputError(`${label}은 문자열이어야 합니다.`);
  }
  const text = value.trim();
  if (text === "") {
    throw new InputError(`${label}이 비어 있습니다.`);
  }
  if (text.length > max) {
    throw new InputError(`${label}은 ${max}자를 넘을 수 없습니다.`);
  }
  if (pattern && !pattern.test(text)) {
    throw new InputError(`${label} 형식이 올바르지 않습니다.`);
  }
  return text;
}

export function optionalText(value, label, options) {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }
  return requireText(value, label, options);
}

export function requireYmd(value, label) {
  return requireText(value, label, { max: 8, pattern: /^\d{8}$/ });
}

export function optionalYmd(value, label) {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }
  return requireYmd(value, label);
}

const ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

export function requireId(value, label) {
  return requireText(value, label, { max: 128, pattern: ID_PATTERN });
}

export function optionalId(value, label) {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }
  return requireId(value, label);
}
