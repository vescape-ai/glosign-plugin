import assert from "node:assert/strict";
import test from "node:test";
import { buildTemplateSendBody, parseSignRequest } from "../mcp/src/send.mjs";

test("maps SignRequest onto the SDK template send body", () => {
  const request = parseSignRequest({
    templateId: "synthetic-template-0001",
    contractName: "합성 계약",
    receivers: [
      { signOrderNumber: 2, name: "이합성", email: "b@example.com", userPhone: "01000000000" },
      { signOrderNumber: 1, name: "김합성", email: "a@example.com", expired_day: 3, message: "확인" }
    ]
  });
  const body = buildTemplateSendBody(request);
  assert.equal(request.signOrder, true);
  assert.deepEqual(body, {
    templateId: "synthetic-template-0001",
    contractName: "합성 계약",
    emailFlag: true,
    mobileFlag: false,
    contractList: [
      {
        signOrder: true,
        isReview: false,
        contractName: "합성 계약",
        receiverList: [
          {
            signOrderNumber: 1,
            name: "김합성",
            email: "a@example.com",
            lang: "kr",
            expired_day: 3,
            message: "확인",
            coord: []
          },
          {
            signOrderNumber: 2,
            name: "이합성",
            email: "b@example.com",
            lang: "kr",
            expired_day: 1,
            coord: []
          }
        ]
      }
    ]
  });
  assert.equal(JSON.stringify(body).includes("userPhone"), false);
});

test("a single signer uses the SDK one-signer signOrder flag", () => {
  const request = parseSignRequest({
    templateId: "synthetic-template-0001",
    contractName: "단일",
    receivers: [{ signOrderNumber: 1, name: "김합성", email: "a@example.com" }]
  });
  assert.equal(request.signOrder, false);
  assert.equal(request.confirm, false);
});

test("confirm must be a boolean", () => {
  assert.throws(() => parseSignRequest({
    templateId: "synthetic-template-0001",
    contractName: "단일",
    receivers: [{ signOrderNumber: 1, name: "김합성", email: "a@example.com" }],
    confirm: "true"
  }), /confirm/);
});
