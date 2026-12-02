import { InputError } from "./errors.mjs";

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 50;

export function parsePage(value) {
  if (value === undefined || value === null || value === "") {
    return 1;
  }
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    throw new InputError("page는 1 이상의 정수여야 합니다.");
  }
  return value;
}

export function parsePageSize(value) {
  if (value === undefined || value === null || value === "") {
    return DEFAULT_PAGE_SIZE;
  }
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    throw new InputError("pageSize는 1 이상의 정수여야 합니다.");
  }
  return Math.min(value, MAX_PAGE_SIZE);
}

export function paginate(items, page, pageSize) {
  const start = (page - 1) * pageSize;
  return {
    page,
    pageSize,
    total: items.length,
    hasNext: start + pageSize < items.length,
    items: items.slice(start, start + pageSize)
  };
}
