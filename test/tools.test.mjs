import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { MISSING_KEY_MESSAGE } from "../mcp/src/key.mjs";
import { TOOLS, handleTool } from "../mcp/src/tools.mjs";

const contractDetail = JSON.parse(readFileSync(new URL("./fixtures/contract-detail.json", import.meta.url), "utf8"));
const templateDetail = JSON.parse(readFileSync(new URL("./fixtures/template-detail.json", import.meta.url), "utf8"));
const contractList = JSON.parse(readFileSync(new URL("./fixtures/contract-list.json", import.meta.url), "utf8"));

function resultText(result) {
  assert.equal(result.isError, undefined);
  return result.content[0].text;
}

function resultJson(result) {
  return JSON.parse(resultText(result));
}

test("every tool returns the missing-key error and does not call the client", async () => {
  let calls = 0;
  const deps = {
    env: {},
    createClient() {
      calls += 1;
      throw new Error("client should not be created");
    }
  };
  for (const tool of TOOLS) {
    const result = await handleTool(tool.name, { templateId: "synthetic-template-0001", contractId: "synthetic-contract-0001", contractName: "합성", receivers: [] }, deps);
    assert.equal(result.isError, true);
    assert.equal(result.content[0].text, MISSING_KEY_MESSAGE);
  }
  assert.equal(calls, 0);
});

test("list_contracts filters status and keyword, pages, and strips signing urls", async () => {
  const many = {
    contractList: Array.from({ length: 25 }, (_, index) => ({
      contractId: `synthetic-contract-${String(index + 1).padStart(4, "0")}`,
      title: index % 2 === 0 ? "합성 근로계약" : "기타 문서",
      contract_status: index % 2 === 0 ? "complete" : "contracting",
      signUrl: `https://sign.example.test/${index}`
    }))
  };
  const calls = [];
  const deps = {
    env: { GLOSIGN_API_KEY: "synthetic-key" },
    createClient() {
      return {
        async listContracts(query) {
          calls.push(query);
          return many;
        }
      };
    }
  };
  const page = resultJson(await handleTool("list_contracts", {
    dateFrom: "20260101",
    dateTo: "20260131",
    status: "complete",
    keyword: "근로",
    page: 1,
    pageSize: 20
  }, deps));
  assert.deepEqual(calls[0], {
    from: "20260101",
    to: "20260131",
    start_date: "20260101",
    end_date: "20260131"
  });
  assert.equal(page.paging.total, 13);
  assert.equal(page.paging.hasNext, false);
  assert.equal(page.items.length, 13);
  assert.equal(JSON.stringify(page).includes("https://"), false);
  assert.equal(page.items[0].signUrl, "[redacted-url]");
});

test("fixture contract list keeps only the requested status", async () => {
  const deps = {
    env: { GLOSIGN_API_KEY: "synthetic-key" },
    createClient() {
      return {
        async listContracts() {
          return contractList;
        }
      };
    }
  };
  const page = resultJson(await handleTool("list_contracts", { status: "complete", pageSize: 1 }, deps));
  assert.equal(page.paging.total, 2);
  assert.equal(page.paging.hasNext, true);
  assert.equal(page.items.length, 1);
  assert.equal(page.items[0].contractId, "synthetic-contract-0001");
  assert.equal(page.items[0].signUrl, "[redacted-url]");
});

test("get_contract strips sensitive fixture fields", async () => {
  const deps = {
    env: { GLOSIGN_API_KEY: "synthetic-key" },
    createClient() {
      return {
        async getContract(id) {
          assert.equal(id, "synthetic-contract-0001");
          return contractDetail;
        }
      };
    }
  };
  const body = resultJson(await handleTool("get_contract", { contractId: "synthetic-contract-0001" }, deps));
  assert.equal(body.contract.contract.title, "합성 근로계약");
  assert.equal(body.contract.contract.password, "[redacted]");
  assert.equal(JSON.stringify(body).includes("sekret-token"), false);
});

test("get_contract_sign_info turns an incomplete contract into a waiting state", async () => {
  const deps = {
    env: { GLOSIGN_API_KEY: "synthetic-key" },
    createClient() {
      return {
        async getContractSignInfo() {
          const error = new Error("Glosign request failed: 400 contract not complete");
          error.status = 400;
          error.body = "contract not complete";
          throw error;
        }
      };
    }
  };
  const body = resultJson(await handleTool("get_contract_sign_info", { contractId: "synthetic-contract-0002" }, deps));
  assert.equal(body.signInfo.status, "waiting_for_signer");
});

test("get_template summarizes signer roles and fields from the fixture", async () => {
  const deps = {
    env: { GLOSIGN_API_KEY: "synthetic-key" },
    createClient() {
      return {
        async getTemplate(id) {
          assert.equal(id, "synthetic-template-0001");
          return templateDetail;
        }
      };
    }
  };
  const body = resultJson(await handleTool("get_template", { templateId: "synthetic-template-0001" }, deps));
  assert.equal(body.summary.title, "합성 표준근로계약 서식");
  assert.equal(body.summary.hasSignOrStampField, true);
  assert.deepEqual(body.summary.receivers.map((receiver) => receiver.role), ["근로자", "사용자"]);
  assert.deepEqual(body.summary.fields.map((field) => field.type), ["sign", "stamp", "text"]);
  assert.equal(body.template.previewUrl, "[redacted-url]");
});

test("send_from_template dry-run previews and does not send", async () => {
  const calls = [];
  const deps = {
    env: { GLOSIGN_API_KEY: "synthetic-key" },
    createClient() {
      return {
        async getTemplate() {
          calls.push("getTemplate");
          return templateDetail;
        },
        async sendTemplateContract() {
          calls.push("send");
          throw new Error("must not send");
        }
      };
    }
  };
  const body = resultJson(await handleTool("send_from_template", {
    templateId: "synthetic-template-0001",
    contractName: "합성 계약",
    receivers: [
      { signOrderNumber: 1, name: "김합성", email: "a@example.com", expired_day: 5 }
    ]
  }, deps));
  assert.deepEqual(calls, ["getTemplate"]);
  assert.equal(body.dryRun, true);
  assert.equal(body.sent, false);
  assert.equal(body.templateName, "합성 표준근로계약 서식");
  assert.deepEqual(body.receivers, [{
    signOrderNumber: 1,
    name: "김합성",
    email: "a@example.com",
    expired_day: 5,
    expiredDayDefaulted: false
  }]);
});

test("send_from_template confirm sends once and strips the signing url", async () => {
  const calls = [];
  const deps = {
    env: { GLOSIGN_API_KEY: "synthetic-key" },
    createClient() {
      return {
        async getTemplate() {
          return templateDetail;
        },
        async sendTemplateContract(body) {
          calls.push(body);
          return {
            contractId: "synthetic-contract-9000",
            signUrl: "https://sign.example.test/sent?token=sent-token"
          };
        }
      };
    }
  };
  const args = {
    templateId: "synthetic-template-0001",
    contractName: "합성 계약",
    confirm: true,
    receivers: [
      { signOrderNumber: 1, name: "김합성", email: "a@example.com", expired_day: 5, userPhone: "01000000000" }
    ]
  };
  const body = resultJson(await handleTool("send_from_template", args, deps));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].contractList[0].receiverList[0].email, "a@example.com");
  assert.equal(Object.hasOwn(calls[0].contractList[0].receiverList[0], "userPhone"), false);
  assert.equal(body.sent, true);
  assert.equal(body.result.contractId, "synthetic-contract-9000");
  assert.equal(body.result.signUrl, "[redacted-url]");
  assert.equal(JSON.stringify(body).includes("sent-token"), false);
});

test("confirm false is still a dry-run", async () => {
  let sent = 0;
  const deps = {
    env: { GLOSIGN_API_KEY: "synthetic-key" },
    createClient() {
      return {
        async getTemplate() {
          return templateDetail;
        },
        async sendTemplateContract() {
          sent += 1;
        }
      };
    }
  };
  const body = resultJson(await handleTool("send_from_template", {
    templateId: "synthetic-template-0001",
    contractName: "합성 계약",
    confirm: false,
    receivers: [{ signOrderNumber: 1, name: "김합성", email: "a@example.com" }]
  }, deps));
  assert.equal(sent, 0);
  assert.equal(body.sent, false);
  assert.equal(body.receivers[0].expired_day, 1);
  assert.equal(body.receivers[0].expiredDayDefaulted, true);
});
