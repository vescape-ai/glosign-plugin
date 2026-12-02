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
      contract_id: `synthetic-contract-${String(index + 1).padStart(4, "0")}`,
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
        async getUser() {
          return { id: "synthetic-user-0001", company_code: "SYNTHCODE1" };
        },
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
    clientid: "synthetic-user-0001",
    state: "complete"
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
        async getUser() {
          return { id: "synthetic-user-0001" };
        },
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
  assert.equal(page.items[0].contract_id, "synthetic-contract-0001");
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

function notFound(message, status = 404) {
  const error = new Error(`Glosign request failed: ${status} {"message":"${message}"}`);
  error.status = status;
  error.body = JSON.stringify({ message });
  return error;
}

const FIXED_NOW = () => new Date("2026-12-02T16:30:00Z"); // 2026-12-03 01:30 in Seoul

test("list tools fill both dates (to=today in Seoul, from=one year earlier) and accept dashed dates", async () => {
  const calls = [];
  const deps = {
    env: { GLOSIGN_API_KEY: "synthetic-key" },
    now: FIXED_NOW,
    createClient() {
      return {
        async getUser() {
          return { id: "synthetic-user-0001" };
        },
        async listContracts(query) {
          calls.push(query);
          return { contractList: [] };
        },
        async listTemplates(query) {
          calls.push(query);
          return { templateList: [] };
        }
      };
    }
  };
  const first = resultJson(await handleTool("list_contracts", {}, deps));
  assert.deepEqual(calls[0], { from: "20251203", to: "20261203", clientid: "synthetic-user-0001", state: undefined });
  assert.deepEqual(first.filters.dateDefaulted, { from: true, to: true });
  await handleTool("list_templates", { dateFrom: "2026-01-02" }, deps);
  assert.deepEqual(calls[1], { from: "20260102", to: "20261203" });
  const bad = await handleTool("list_contracts", { dateFrom: "2026-13-40" }, deps);
  assert.equal(bad.isError, true);
  const reversed = await handleTool("list_contracts", { dateFrom: "20261231", dateTo: "20260101" }, deps);
  assert.equal(reversed.isError, true);
});

test("404 not found on an empty range becomes an empty list with a hint, other errors still fail", async () => {
  const deps = {
    env: { GLOSIGN_API_KEY: "synthetic-key" },
    createClient() {
      return {
        async getUser() {
          return { id: "synthetic-user-0001" };
        },
        async listContracts() {
          throw notFound("contract list not found");
        },
        async listTemplates() {
          throw notFound("template list not found");
        }
      };
    }
  };
  const contracts = resultJson(await handleTool("list_contracts", {}, deps));
  assert.equal(contracts.paging.total, 0);
  assert.deepEqual(contracts.items, []);
  assert.match(contracts.note, /allMembers/);
  const templates = resultJson(await handleTool("list_templates", {}, deps));
  assert.equal(templates.paging.total, 0);

  const failing = {
    env: { GLOSIGN_API_KEY: "synthetic-key" },
    createClient() {
      return {
        async getUser() {
          return { id: "synthetic-user-0001" };
        },
        async listContracts() {
          throw notFound("access denied", 401);
        }
      };
    }
  };
  const failed = await handleTool("list_contracts", {}, failing);
  assert.equal(failed.isError, true);
});

test("allMembers lists every member, merges, de-duplicates and sorts newest first", async () => {
  const seen = [];
  const deps = {
    env: { GLOSIGN_API_KEY: "synthetic-key" },
    createClient() {
      return {
        async request(options) {
          assert.equal(options.routePath, "/company/person");
          return [
            { clientid: "synthetic-member-1", name: "김합성", email: "a@example.com" },
            { clientid: "synthetic-member-2", name: "이합성", email: "b@example.com" },
            { clientid: "synthetic-member-3", name: "박합성", email: "c@example.com" }
          ];
        },
        async listContracts(query) {
          seen.push(query.clientid);
          if (query.clientid === "synthetic-member-3") {
            throw notFound("contract list not found");
          }
          return {
            contractList: [
              { contract_id: "synthetic-contract-shared", title: "공유", updated_at: "2026-02-01T00:00:00" },
              { contract_id: `synthetic-contract-${query.clientid}`, title: "개별", updated_at: query.clientid === "synthetic-member-1" ? "2026-01-01T00:00:00" : "2026-03-01T00:00:00" }
            ]
          };
        }
      };
    }
  };
  const body = resultJson(await handleTool("list_contracts", { allMembers: true }, deps));
  assert.deepEqual(seen, ["synthetic-member-1", "synthetic-member-2", "synthetic-member-3"]);
  assert.equal(body.membersQueried, 3);
  assert.deepEqual(body.items.map((item) => item.contract_id), [
    "synthetic-contract-synthetic-member-2",
    "synthetic-contract-shared",
    "synthetic-contract-synthetic-member-1"
  ]);
  const conflict = await handleTool("list_contracts", { allMembers: true, clientId: "synthetic-member-1" }, deps);
  assert.equal(conflict.isError, true);
});

test("explicit clientId is passed through and list_members returns only id, name and email", async () => {
  const queries = [];
  const deps = {
    env: { GLOSIGN_API_KEY: "synthetic-key" },
    createClient() {
      return {
        async listContracts(query) {
          queries.push(query);
          return { contractList: [] };
        },
        async request() {
          return [{ clientid: "synthetic-member-1", name: "김합성", email: "a@example.com", tags: [{ tagKey: "k", tagValue: "v" }] }];
        }
      };
    }
  };
  await handleTool("list_contracts", { clientId: "synthetic-member-1" }, deps);
  assert.equal(queries[0].clientid, "synthetic-member-1");
  const members = resultJson(await handleTool("list_members", {}, deps));
  assert.deepEqual(members, { total: 1, members: [{ clientId: "synthetic-member-1", name: "김합성", email: "a@example.com" }] });
});

test("template allMembers skips members the API rejects with user not found", async () => {
  const deps = {
    env: { GLOSIGN_API_KEY: "synthetic-key" },
    createClient() {
      return {
        async request() {
          return [{ clientid: "synthetic-member-1" }, { clientid: "synthetic-member-2" }];
        },
        async listTemplates(query) {
          if (query.clientid === "synthetic-member-1") {
            throw notFound("user not found", 400);
          }
          return { templateList: [{ id: "synthetic-template-0001", title: "합성 서식" }] };
        }
      };
    }
  };
  const body = resultJson(await handleTool("list_templates", { allMembers: true }, deps));
  assert.equal(body.paging.total, 1);
  assert.match(body.note, /건너뛰었/);
});

test("list_company_templates fills companycode from get_account and treats company not found as empty", async () => {
  const calls = [];
  const deps = {
    env: { GLOSIGN_API_KEY: "synthetic-key" },
    now: FIXED_NOW,
    createClient() {
      return {
        async getUser() {
          return { id: "synthetic-user-0001", company_code: "SYNTHCODE1" };
        },
        async listCompanyTemplates(query) {
          calls.push(query);
          if (query.companycode === "SYNTHCODE1") {
            throw notFound("company not found.", 400);
          }
          return { templateList: [{ id: "synthetic-template-0002", title: "회사 서식" }] };
        }
      };
    }
  };
  const empty = resultJson(await handleTool("list_company_templates", {}, deps));
  assert.deepEqual(calls[0], { from: "20251203", to: "20261203", companycode: "SYNTHCODE1", state: undefined, foldername: undefined });
  assert.equal(empty.paging.total, 0);
  assert.equal(empty.filters.companyCodeFromAccount, true);
  assert.match(empty.note, /company not found/);
  const given = resultJson(await handleTool("list_company_templates", { companyCode: "OTHERCODE9", state: "step1" }, deps));
  assert.equal(calls[1].companycode, "OTHERCODE9");
  assert.equal(calls[1].state, "step1");
  assert.equal(given.paging.total, 1);
  assert.equal(given.filters.companyCodeFromAccount, false);
});

test("get_contract_sign_info adds a get_contract hint when the API says contract not found", async () => {
  const deps = {
    env: { GLOSIGN_API_KEY: "synthetic-key" },
    createClient() {
      return {
        async getContractSignInfo() {
          throw notFound("contract not found", 400);
        }
      };
    }
  };
  const result = await handleTool("get_contract_sign_info", { contractId: "synthetic-contract-0001" }, deps);
  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /get_contract/);
});
