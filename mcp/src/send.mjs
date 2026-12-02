import { InputError, optionalText, requireId, requireText } from "./errors.mjs";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DEFAULT_EXPIRED_DAY = 1;

function requireReceiver(value, index) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new InputError(`receivers[${index}]는 객체여야 합니다.`);
  }
  const signOrderNumber = value.signOrderNumber;
  if (typeof signOrderNumber !== "number" || !Number.isInteger(signOrderNumber) || signOrderNumber < 1) {
    throw new InputError(`receivers[${index}].signOrderNumber는 1 이상의 정수여야 합니다.`);
  }
  const expired = value.expired_day;
  let expiredDay = DEFAULT_EXPIRED_DAY;
  let expiredDayDefaulted = true;
  if (expired !== undefined && expired !== null) {
    if (typeof expired !== "number" || !Number.isInteger(expired) || expired < 1 || expired > 365) {
      throw new InputError(`receivers[${index}].expired_day는 1 이상 365 이하의 정수여야 합니다.`);
    }
    expiredDay = expired;
    expiredDayDefaulted = false;
  }
  const message = optionalText(value.message, `receivers[${index}].message`, { max: 2000 });
  return {
    signOrderNumber,
    name: requireText(value.name, `receivers[${index}].name`, { max: 100 }),
    email: requireText(value.email, `receivers[${index}].email`, { max: 200, pattern: EMAIL_PATTERN }),
    expired_day: expiredDay,
    expiredDayDefaulted,
    ...(message === undefined ? {} : { message })
  };
}

export function parseSignRequest(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new InputError("send_from_template 인자는 객체여야 합니다.");
  }
  if (!Array.isArray(input.receivers) || input.receivers.length === 0) {
    throw new InputError("receivers에는 서명자 1명 이상이 필요합니다.");
  }
  if (input.receivers.length > 20) {
    throw new InputError("receivers는 한 번에 20명까지입니다.");
  }
  const receivers = input.receivers.map((receiver, index) => requireReceiver(receiver, index));
  receivers.sort((left, right) => left.signOrderNumber - right.signOrderNumber || left.email.localeCompare(right.email));
  const distinctOrders = new Set(receivers.map((receiver) => receiver.signOrderNumber));
  const signOrder = receivers.length > 1 && distinctOrders.size > 1;
  const confirm = input.confirm === true;
  if (input.confirm !== undefined && typeof input.confirm !== "boolean") {
    throw new InputError("confirm은 true 또는 false여야 합니다. 문자열은 발송으로 받아들이지 않습니다.");
  }
  return {
    templateId: requireId(input.templateId, "templateId"),
    contractName: requireText(input.contractName, "contractName", { max: 200 }),
    receivers,
    signOrder,
    confirm
  };
}

export function buildTemplateSendBody(request) {
  return {
    templateId: request.templateId,
    contractName: request.contractName,
    emailFlag: true,
    mobileFlag: false,
    contractList: [
      {
        signOrder: request.signOrder,
        isReview: false,
        contractName: request.contractName,
        receiverList: request.receivers.map((receiver) => ({
          signOrderNumber: receiver.signOrderNumber,
          name: receiver.name,
          email: receiver.email,
          lang: "kr",
          expired_day: receiver.expired_day,
          ...(receiver.message === undefined ? {} : { message: receiver.message }),
          coord: []
        }))
      }
    ]
  };
}

export function previewFromRequest(request, templateSummary) {
  return {
    dryRun: true,
    sent: false,
    templateId: request.templateId,
    templateName: templateSummary?.title ?? null,
    templateState: templateSummary?.state ?? null,
    hasSignOrStampField: templateSummary?.hasSignOrStampField ?? false,
    contractName: request.contractName,
    signOrder: request.signOrder,
    receivers: request.receivers.map((receiver) => ({
      signOrderNumber: receiver.signOrderNumber,
      name: receiver.name,
      email: receiver.email,
      expired_day: receiver.expired_day,
      expiredDayDefaulted: receiver.expiredDayDefaulted
    })),
    actor: "이 API 키의 글로싸인 계정이 법적 발신자입니다.",
    next: "사람에게 이 미리보기를 보여주고, 채팅에서 명시적으로 승인한 뒤에만 confirm:true로 다시 호출하세요. 지금은 계약을 보내지 않았습니다."
  };
}
