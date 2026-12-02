import { z } from "zod";
import { InputError, optionalId, optionalText, requireId } from "./errors.mjs";
import { readApiKey } from "./key.mjs";
import { extractList, matchesKeyword, matchesStatus, summarizeTemplate } from "./lists.mjs";
import { paginate, parsePage, parsePageSize } from "./paging.mjs";
import { resolveRange } from "./range.mjs";
import { sanitize, sanitizeText } from "./sanitize.mjs";
import { buildTemplateSendBody, parseSignRequest, previewFromRequest } from "./send.mjs";

const readAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true
};

const dateShape = {
  dateFrom: z.string().optional().describe("조회 시작일 YYYYMMDD 또는 YYYY-MM-DD. 생략하면 종료일 기준 1년 전. API는 시작일과 종료일이 둘 다 필요해 항상 채워서 보냅니다."),
  dateTo: z.string().optional().describe("조회 종료일 YYYYMMDD 또는 YYYY-MM-DD. 생략하면 오늘(서울).")
};

const filterShape = {
  status: z.string().optional().describe("응답의 contract_status, status, state와 정확히 일치하는 값. 계약 목록은 서버에도 state로 전달합니다."),
  keyword: z.string().optional().describe("제목, 식별자, 상태, 수신자 문자열에 대한 부분 일치. 서버에는 검색 파라미터가 없어 이번 목록에서 거릅니다."),
  page: z.number().int().optional().describe("1부터 시작하는 페이지. 기본값 1."),
  pageSize: z.number().int().optional().describe("페이지 크기. 기본값 20, 최대 50.")
};

const memberShape = {
  clientId: z.string().optional().describe("구성원 ID(list_members의 clientId). 생략하면 이 API 키 계정 본인 것만 봅니다. 다른 구성원 것은 그 계정 권한이 있을 때만 보입니다."),
  allMembers: z.boolean().optional().describe("true면 list_members의 모든 구성원을 하나씩 조회해 합칩니다. clientId와 함께 쓸 수 없습니다.")
};

const listShape = { ...dateShape, ...memberShape, ...filterShape };

const companyListShape = {
  ...dateShape,
  companyCode: z.string().optional().describe("기업 코드. 생략하면 get_account의 company_code를 씁니다."),
  state: z.string().optional().describe("서버 서식 상태: step0 미완성, step1 완성, step2 삭제, step3 미리서명."),
  folderName: z.string().optional().describe("서식 폴더 이름."),
  ...filterShape
};

const MAX_MEMBERS = 50;

const LIST_NOTE = "날짜는 from/to(YYYYMMDD)로 전달했고 생략하면 최근 1년입니다. keyword, page는 서버에 해당 파라미터가 없어 이번 응답 목록에 적용했습니다.";

function previewShape(response) {
  if (!response || typeof response !== "object") {
    return response ?? null;
  }
  const preview = {};
  for (const [key, value] of Object.entries(response)) {
    if (Array.isArray(value)) {
      preview[key] = { arrayLength: value.length };
    } else if (value && typeof value === "object") {
      preview[key] = { objectKeys: Object.keys(value).slice(0, 30) };
    } else {
      preview[key] = value;
    }
  }
  return preview;
}

function okResult(data, apiKey) {
  return {
    content: [{ type: "text", text: JSON.stringify(sanitize(data, { apiKey }), null, 2) }]
  };
}

function asText(value) {
  if (typeof value === "string") {
    return value;
  }
  return JSON.stringify(value);
}

function errorResult(message) {
  return {
    isError: true,
    content: [{ type: "text", text: asText(message) }]
  };
}

function formatApiError(error, apiKey) {
  const status = error && typeof error === "object" && "status" in error ? error.status : undefined;
  const raw = error instanceof Error ? error.message : String(error);
  const body = error && typeof error === "object" && typeof error.body === "string" ? error.body : "";
  let text = status ? `글로싸인 API 오류 (${status}): ${raw}` : `글로싸인 API 오류: ${raw}`;
  if (body && !raw.includes(body)) {
    text = `${text} ${body}`;
  }
  const cleaned = sanitizeText(text, apiKey);
  return typeof cleaned === "string" ? cleaned : "글로싸인 API 오류가 발생했습니다.";
}

function isWaitingForSigner(error) {
  const message = `${error?.body || ""} ${error?.message || ""}`;
  return /not complete|contract not complete/i.test(message);
}

function apiStatus(error) {
  return error && typeof error === "object" && "status" in error ? error.status : undefined;
}

function apiText(error) {
  return `${error?.body || ""} ${error instanceof Error ? error.message : ""}`;
}

/** The API answers 404 "... not found" for an empty range. That is an empty list, not a failure. */
export function isEmptyNotFound(error) {
  return apiStatus(error) === 404 && /not found/i.test(apiText(error));
}

function isUserNotFound(error) {
  return apiStatus(error) === 400 && /user not found/i.test(apiText(error));
}

function isCompanyNotFound(error) {
  return apiStatus(error) === 400 && /company not found/i.test(apiText(error));
}

async function fetchList(call) {
  try {
    return { response: await call(), empty: false };
  } catch (error) {
    if (isEmptyNotFound(error)) {
      return { response: null, empty: true };
    }
    throw error;
  }
}

function itemTime(item) {
  return String(item?.updated_at || item?.created_at || "");
}

function itemId(item) {
  return item?.contract_id ?? item?.contractId ?? item?.id ?? item?.templateId;
}

async function fetchMembers(ctx) {
  const { response, empty } = await fetchList(() => ctx.client.request({ routePath: "/company/person" }));
  if (empty) {
    return [];
  }
  const list = Array.isArray(response) ? response : Array.isArray(response?.personList) ? response.personList : [];
  return list
    .map((person) => ({
      clientId: person?.clientid ?? person?.clientId ?? person?.id ?? null,
      name: person?.name ?? null,
      email: person?.email ?? null
    }))
    .filter((member) => member.clientId);
}

async function listKind(kind, args, ctx) {
  const range = resolveRange(args?.dateFrom, args?.dateTo, ctx.now ? ctx.now() : new Date());
  const status = optionalText(args?.status, "status", { max: 40 });
  const keyword = optionalText(args?.keyword, "keyword", { max: 200 });
  const page = parsePage(args?.page);
  const pageSize = parsePageSize(args?.pageSize);
  const clientId = kind === "company-templates" ? undefined : optionalId(args?.clientId, "clientId");
  const allMembers = kind === "company-templates" ? false : args?.allMembers === true;
  if (clientId && allMembers) {
    throw new InputError("clientId와 allMembers는 함께 쓸 수 없습니다.");
  }

  const base = { from: range.from, to: range.to };
  const notes = [];
  let extracted;
  let membersQueried;
  let companyCode;
  let empty = false;

  if (kind === "company-templates") {
    companyCode = optionalId(args?.companyCode, "companyCode");
    if (!companyCode) {
      const user = await ctx.client.getUser();
      companyCode = user?.company_code || user?.companyCode;
      if (!companyCode) {
        throw new InputError("get_account에 company_code가 없습니다. companyCode를 직접 넣으세요.");
      }
    }
    const query = {
      ...base,
      companycode: companyCode,
      state: optionalText(args?.state, "state", { max: 20 }),
      foldername: optionalText(args?.folderName, "folderName", { max: 100 })
    };
    let result;
    try {
      result = await fetchList(() => ctx.client.listCompanyTemplates(query));
    } catch (error) {
      if (!isCompanyNotFound(error)) {
        throw error;
      }
      result = { response: null, empty: true };
      notes.push("글로싸인이 이 기업 코드를 등록된 기업으로 찾지 못했습니다(company not found). get_company가 빈 배열이면 이 계정에는 조회할 기업 서식이 없는 상태입니다.");
    }
    empty = result.empty;
    extracted = empty ? [] : extractList(result.response, kind);
    if (extracted === null) {
      return unrecognized(kind, result.response);
    }
  } else {
    let skippedMembers = 0;
    const one = async (memberId, { skipUnknownUser = false } = {}) => {
      const query = { ...base };
      if (memberId) {
        query.clientid = memberId;
      }
      if (kind === "contracts") {
        query.state = status;
      }
      let result;
      try {
        result = await fetchList(() => (kind === "contracts" ? ctx.client.listContracts(query) : ctx.client.listTemplates(query)));
      } catch (error) {
        if (skipUnknownUser && isUserNotFound(error)) {
          skippedMembers += 1;
          return { list: [], empty: true };
        }
        throw error;
      }
      return result.empty ? { list: [], empty: true } : { list: extractList(result.response, kind), empty: false, raw: result.response };
    };
    if (allMembers) {
      const members = (await fetchMembers(ctx)).slice(0, MAX_MEMBERS);
      membersQueried = members.length;
      const seen = new Set();
      extracted = [];
      for (const member of members) {
        const result = await one(member.clientId, { skipUnknownUser: true });
        if (result.list === null) {
          return unrecognized(kind, result.raw);
        }
        for (const item of result.list) {
          const id = itemId(item);
          if (id !== undefined && seen.has(id)) {
            continue;
          }
          seen.add(id);
          extracted.push(item);
        }
      }
      extracted.sort((left, right) => itemTime(right).localeCompare(itemTime(left)));
      empty = extracted.length === 0;
      if (skippedMembers > 0) {
        notes.push(`글로싸인이 구성원 ${skippedMembers}명의 clientid를 받지 않아(user not found) 그 구성원은 건너뛰었습니다.`);
      }
    } else {
      // The contract list answers 404 when clientid is omitted, so default to this key's own user.
      // The template list rejects clientid with 400 "user not found", so it is only sent when asked for.
      let memberId = clientId;
      if (!memberId && kind === "contracts") {
        const user = await ctx.client.getUser();
        memberId = user?.id || undefined;
      }
      const result = await one(memberId);
      if (result.list === null) {
        return unrecognized(kind, result.raw);
      }
      extracted = result.list;
      empty = result.empty || extracted.length === 0;
      if (empty && !clientId) {
        notes.push("이 API 키 계정 본인 것은 없습니다. 다른 구성원 것은 list_members로 clientId를 찾아 넣거나 allMembers:true로 조회하세요(그 계정에 권한이 있을 때만 보입니다).");
      }
    }
  }

  const filtered = extracted.filter((item) => matchesStatus(item, status) && matchesKeyword(item, keyword, kind));
  const pageResult = paginate(filtered, page, pageSize);
  return {
    kind,
    filters: {
      dateFrom: range.from,
      dateTo: range.to,
      dateDefaulted: range.defaulted,
      status: status ?? null,
      keyword: keyword ?? null,
      clientId: clientId ?? null,
      allMembers,
      ...(companyCode ? { companyCodeFromAccount: !args?.companyCode } : {})
    },
    ...(membersQueried !== undefined ? { membersQueried } : {}),
    paging: {
      page: pageResult.page,
      pageSize: pageResult.pageSize,
      total: pageResult.total,
      hasNext: pageResult.hasNext
    },
    note: [LIST_NOTE, ...notes].join(" "),
    items: pageResult.items
  };
}

function unrecognized(kind, response) {
  return {
    kind,
    unrecognizedShape: true,
    responseKeys: response && typeof response === "object" ? Object.keys(response) : [],
    shape: previewShape(response),
    note: LIST_NOTE,
    items: []
  };
}

async function listMembers(_args, ctx) {
  const members = await fetchMembers(ctx);
  return { total: members.length, members };
}

async function getAccount(_args, ctx) {
  return { account: await ctx.client.getUser() };
}

async function getCompany(_args, ctx) {
  return { company: await ctx.client.getCompany() };
}

async function listContracts(args, ctx) {
  return listKind("contracts", args, ctx);
}

async function getContract(args, ctx) {
  const contractId = requireId(args?.contractId, "contractId");
  return { contractId, contract: await ctx.client.getContract(contractId) };
}

async function getContractSignInfo(args, ctx) {
  const contractId = requireId(args?.contractId, "contractId");
  try {
    return { contractId, signInfo: await ctx.client.getContractSignInfo(contractId) };
  } catch (error) {
    if (isWaitingForSigner(error)) {
      return {
        contractId,
        signInfo: {
          status: "waiting_for_signer",
          detail: "contract not complete"
        }
      };
    }
    if (apiStatus(error) === 400 && /contract not found/i.test(apiText(error))) {
      throw new InputError(`${formatApiError(error, ctx.apiKey)} 글로싸인이 이 계약의 서명 정보를 내주지 않았습니다. 서명자별 상태는 get_contract의 receiver[].status, signComplete로 확인하세요.`);
    }
    throw error;
  }
}

async function listTemplates(args, ctx) {
  return listKind("templates", args, ctx);
}

async function listCompanyTemplates(args, ctx) {
  return listKind("company-templates", args, ctx);
}

async function getTemplate(args, ctx) {
  const templateId = requireId(args?.templateId, "templateId");
  const clientId = optionalId(args?.clientId, "clientId");
  const template = await ctx.client.getTemplate(templateId, clientId ? { clientId } : {});
  const summary = summarizeTemplate(template);
  return { templateId, summary, template };
}

async function sendFromTemplate(args, ctx) {
  const request = parseSignRequest(args);
  const template = await ctx.client.getTemplate(request.templateId);
  const summary = summarizeTemplate(template);
  const preview = previewFromRequest(request, summary);
  if (!request.confirm) {
    return preview;
  }
  let sent;
  try {
    sent = await ctx.client.sendTemplateContract(buildTemplateSendBody(request));
  } catch (error) {
    if (error instanceof InputError) {
      throw error;
    }
    throw new InputError(`${formatApiError(error, ctx.apiKey)} 다시 보내기 전에 list_contracts로 같은 계약이 이미 있는지 확인하세요.`);
  }
  return {
    dryRun: false,
    sent: true,
    templateId: request.templateId,
    templateName: summary.title,
    contractName: request.contractName,
    receivers: preview.receivers,
    result: sent,
    actor: preview.actor
  };
}

export const TOOLS = [
  {
    name: "get_account",
    description: "현재 API 키 계정의 글로싸인 사용자 정보를 조회합니다. SDK getUser(), GET /user. 이 키의 계정이 조회 행위자입니다.",
    inputShape: {},
    annotations: readAnnotations,
    handler: getAccount
  },
  {
    name: "get_company",
    description: "현재 API 키 계정의 글로싸인 회사 정보를 조회합니다. SDK getCompany(), GET /user/company.",
    inputShape: {},
    annotations: readAnnotations,
    handler: getCompany
  },
  {
    name: "list_members",
    description: "같은 회사 구성원의 clientId, 이름, 이메일을 조회합니다. 읽기 전용 GET /company/person(SDK request()로 이 경로 하나만 호출). list_contracts의 clientId에 쓰는 값을 찾을 때 씁니다.",
    inputShape: {},
    annotations: readAnnotations,
    handler: listMembers
  },
  {
    name: "list_contracts",
    description: "계약 목록을 조회합니다. SDK listContracts(), GET /contract/list?from&to[&state&clientid]. 날짜를 생략하면 최근 1년(서울 기준)입니다. 기본은 이 API 키 계정 본인 계약(get_account의 id를 clientid로 전달)이고, 다른 구성원 것은 clientId 또는 allMembers로 봅니다. 결과가 없으면 빈 목록입니다. 서명 URL과 파일 바이트는 제거합니다.",
    inputShape: listShape,
    annotations: readAnnotations,
    handler: listContracts
  },
  {
    name: "get_contract",
    description: "계약 한 건을 조회합니다. SDK getContract(), GET /contract?id=. 서명 URL, 비밀번호, 파일 바이트는 제거합니다.",
    inputShape: {
      contractId: z.string().describe("글로싸인 계약 ID")
    },
    annotations: readAnnotations,
    handler: getContract
  },
  {
    name: "get_contract_sign_info",
    description: "서명자 완료 상태를 조회합니다. 글로싸인이 contract not found를 돌려주면 get_contract의 receiver 상태를 쓰라고 안내합니다. SDK getContractSignInfo(), GET /contract/sign/info. 아직 완료되지 않았으면 waiting_for_signer로 반환합니다. 이것은 감사 추적 전체가 아닙니다.",
    inputShape: {
      contractId: z.string().describe("글로싸인 계약 ID")
    },
    annotations: readAnnotations,
    handler: getContractSignInfo
  },
  {
    name: "list_templates",
    description: "내 서식 목록을 조회합니다. SDK listTemplates(), GET /template/list?from&to. 날짜를 생략하면 최근 1년(서울 기준)입니다. 서식이 없으면 빈 목록입니다.",
    inputShape: listShape,
    annotations: readAnnotations,
    handler: listTemplates
  },
  {
    name: "list_company_templates",
    description: "회사 서식 목록을 조회합니다. SDK listCompanyTemplates(), GET /template/list/company?from&to&companycode. 기업 코드를 생략하면 get_account의 company_code를 씁니다. 날짜를 생략하면 최근 1년입니다. 보이는 범위는 이 API 키 계정의 글로싸인 권한을 따릅니다.",
    inputShape: companyListShape,
    annotations: readAnnotations,
    handler: listCompanyTemplates
  },
  {
    name: "get_template",
    description: "서식 상세와 서명 역할, 필드(sign, stamp, text, check, drop, image, hand, date)를 조회합니다. SDK getTemplate(), GET /template.",
    inputShape: {
      templateId: z.string().describe("글로싸인 서식 ID"),
      clientId: z.string().optional().describe("SDK getTemplate의 clientId. 필요할 때만 전달합니다.")
    },
    annotations: readAnnotations,
    handler: getTemplate
  },
  {
    name: "send_from_template",
    description: "기존 서식으로 계약을 보냅니다. SDK sendTemplateContract(), POST /template/send. confirm이 true가 아니면 미리보기만 반환하고 발송하지 않습니다. confirm:true는 사람이 채팅에서 미리보기를 승인한 뒤에만 사용합니다. 이 키의 계정이 법적 발신자입니다. 전화번호 발송, 취소, 삭제, 수정, 재알림은 하지 않습니다.",
    inputShape: {
      templateId: z.string().describe("기존 서식 ID"),
      contractName: z.string().describe("계약명"),
      receivers: z.array(z.object({
        signOrderNumber: z.number().int().describe("서명 순서 번호. 1부터."),
        name: z.string().describe("서명자 이름"),
        email: z.string().describe("서명자 이메일"),
        expired_day: z.number().int().optional().describe("서명 기한 일수. 생략하면 1."),
        message: z.string().optional().describe("서명자에게 보낼 메시지")
      }).strict()).min(1).max(20),
      confirm: z.boolean().optional().describe("true일 때만 발송합니다. 생략하거나 false면 미리보기입니다.")
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true
    },
    handler: sendFromTemplate
  }
];

export async function handleTool(name, args, deps) {
  const tool = TOOLS.find((item) => item.name === name);
  if (!tool) {
    return errorResult(`알 수 없는 도구: ${name}`);
  }
  const key = readApiKey(deps?.env);
  if (!key.ok) {
    return errorResult(key.message);
  }
  let client;
  try {
    client = deps.createClient(key.value);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return errorResult(sanitizeText(message, key.value));
  }
  try {
    const data = await tool.handler(args ?? {}, { client, apiKey: key.value, now: deps?.now });
    return okResult(data, key.value);
  } catch (error) {
    if (error instanceof InputError) {
      return errorResult(sanitizeText(error.message, key.value));
    }
    return errorResult(formatApiError(error, key.value));
  }
}
