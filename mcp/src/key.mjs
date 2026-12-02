export const API_KEY_ENV = "GLOSIGN_API_KEY";
export const UNEXPANDED_PLACEHOLDER = "${GLOSIGN_API_KEY}";

export const MISSING_KEY_MESSAGE = [
  "GLOSIGN_API_KEY가 없습니다.",
  "이 플러그인에는 기본 키나 공유 키가 없습니다.",
  "본인 글로싸인 계정에서 발급한 키만 플러그인 변수 GLOSIGN_API_KEY로 넣으세요. 발급: https://admin.glosign.com/token/api (메뉴에 없으니 주소로 직접).",
  "다른 사람의 키로 실행하지 마세요.",
  "키 뒤에 있는 계정이 법적 발신자이자 행위자입니다."
].join(" ");

export function readApiKey(env = process.env) {
  const raw = env?.[API_KEY_ENV];
  if (typeof raw !== "string") {
    return { ok: false, message: MISSING_KEY_MESSAGE };
  }
  const value = raw.trim();
  if (value === "" || value === UNEXPANDED_PLACEHOLDER) {
    return { ok: false, message: MISSING_KEY_MESSAGE };
  }
  return { ok: true, value };
}
