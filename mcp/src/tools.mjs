import { z } from "zod";
import { InputError, optionalId, optionalText, optionalYmd, requireId } from "./errors.mjs";
import { readApiKey } from "./key.mjs";
import { extractList, matchesKeyword, matchesStatus, summarizeTemplate } from "./lists.mjs";
import { paginate, parsePage, parsePageSize } from "./paging.mjs";
import { sanitize, sanitizeText } from "./sanitize.mjs";
import { buildTemplateSendBody, parseSignRequest, previewFromRequest } from "./send.mjs";

const readAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true
};

const listShape = {
  dateFrom: z.string().optional().describe("조회 시작일 YYYYMMDD. SDK CLI와 같이 from, start_date로 전달합니다."),
  dateTo: z.string().optional().describe("조회 종료일 YYYYMMDD. SDK CLI와 같이 to, end_date로 전달합니다."),
  status: z.string().optional().describe("응답의 contract_status, status, state와 정확히 일치하는 값. 서버 쿼리가 아니라 이번 목록에서 거릅니다."),
  keyword: z.string().optional().describe("제목, 식별자, 상태, 수신자 문자열에 대한 부분 일치. SDK CLI와 같이 이번 목록에서 거릅니다."),
  page: z.number().int().optional().describe("1부터 시작하는 페이지. 기본값 1."),
  pageSize: z.number().int().optional().describe("페이지 크기. 기본값 20, 최대 50.")
};

const LIST_NOTE = "status, keyword, page는 @glosign/sdk가 서버 페이지 파라미터를 제공하지 않아 이번 응답 목록에 적용했습니다. 날짜는 SDK CLI와 같이 from, to, start_date, end_date로 전달했습니다.";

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

async function listKind(kind, args, ctx) {
  const dateFrom = optionalYmd(args?.dateFrom, "dateFrom");
  const dateTo = optionalYmd(args?.dateTo, "dateTo");
  const status = optionalText(args?.status, "status", { max: 40 });
  const keyword = optionalText(args?.keyword, "keyword", { max: 200 });
  const page = parsePage(args?.page);
  const pageSize = parsePageSize(args?.pageSize);
  const query = {
    from: dateFrom,
    to: dateTo,
    start_date: dateFrom,
    end_date: dateTo
  };
  const response = kind === "contracts"
    ? await ctx.client.listContracts(query)
    : kind === "company-templates"
      ? await ctx.client.listCompanyTemplates(query)
      : await ctx.client.listTemplates(query);
  const extracted = extractList(response, kind);
  if (extracted === null) {
    return {
      kind,
      unrecognizedShape: true,
      responseKeys: response && typeof response === "object" ? Object.keys(response) : [],
      shape: previewShape(response),
      note: LIST_NOTE,
      items: []
    };
  }
  const filtered = extracted.filter((item) => matchesStatus(item, status) && matchesKeyword(item, keyword, kind));
  const pageResult = paginate(filtered, page, pageSize);
  return {
    kind,
    filters: {
      dateFrom: dateFrom ?? null,
      dateTo: dateTo ?? null,
      status: status ?? null,
      keyword: keyword ?? null
    },
    paging: {
      page: pageResult.page,
      pageSize: pageResult.pageSize,
      total: pageResult.total,
      hasNext: pageResult.hasNext
    },
    note: LIST_NOTE,
    items: pageResult.items
  };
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
    name: "list_contracts",
    description: "계약을 조회합니다. SDK listContracts(), GET /contract/list. 날짜는 from/to와 start_date/end_date로 전달하고, status·keyword·page는 이번 응답에서 적용합니다. 서명 URL과 파일 바이트는 제거합니다.",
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
    description: "서명자 완료 상태를 조회합니다. SDK getContractSignInfo(), GET /contract/sign/info. 아직 완료되지 않았으면 waiting_for_signer로 반환합니다. 이것은 감사 추적 전체가 아닙니다.",
    inputShape: {
      contractId: z.string().describe("글로싸인 계약 ID")
    },
    annotations: readAnnotations,
    handler: getContractSignInfo
  },
  {
    name: "list_templates",
    description: "서식 목록을 조회합니다. SDK listTemplates(), GET /template/list. 날짜는 from/to와 start_date/end_date로 전달하고, status·keyword·page는 이번 응답에서 적용합니다.",
    inputShape: listShape,
    annotations: readAnnotations,
    handler: listTemplates
  },
  {
    name: "list_company_templates",
    description: "회사 서식 목록을 조회합니다. SDK listCompanyTemplates(), GET /template/list/company. 보이는 범위는 이 API 키 계정의 글로싸인 권한을 따릅니다.",
    inputShape: listShape,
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
    const data = await tool.handler(args ?? {}, { client, apiKey: key.value });
    return okResult(data, key.value);
  } catch (error) {
    if (error instanceof InputError) {
      return errorResult(sanitizeText(error.message, key.value));
    }
    return errorResult(formatApiError(error, key.value));
  }
}
