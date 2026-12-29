# 글로싸인 전자계약 (@glosign/sdk wrap)

글로싸인(비즈니스온)이 MIT 라이선스로 배포하는 [`@glosign/sdk@0.1.0-beta.8`](https://www.npmjs.com/package/@glosign/sdk)를 감싼 공개 Cursor/Agent 플러그인입니다. 각 사용자의 본인 API 키로 계정, 회사, 계약, 서식을 조회하고, 기존 서식으로 계약을 보내기 전에 미리보기를 거친 뒤 확인이 있을 때만 발송합니다.

원 패키지의 저작권과 라이선스 전문은 [NOTICE](NOTICE)에 있습니다. 이 저장소의 플러그인 코드는 [LICENSE](LICENSE)의 MIT를 따릅니다.

## 설치

1. Cursor 대시보드에서 **Plugins**로 이동합니다.
2. 팀 마켓플레이스에서 GitHub URL로 이 저장소를 가져옵니다. `https://github.com/vescape-ai/glosign-plugin`
3. 각 구성원이 **Plugins → Configure**에서 자신의 `GLOSIGN_API_KEY`를 입력합니다.

플러그인 설치는 `npm install`을 실행하지 않아도 됩니다. `mcp/server.mjs`는 `@glosign/sdk`와 `@modelcontextprotocol/sdk`를 포함한 번들이며, `node mcp/server.mjs`로 바로 실행됩니다.

### Claude Code

```text
/plugin marketplace add vescape-ai/glosign-plugin
/plugin install glosign@glosign-plugin
```

```bash
claude plugin marketplace add vescape-ai/glosign-plugin
claude plugin install glosign@glosign-plugin
```

플러그인을 활성화하면 Claude Code가 본인 계정의 `GLOSIGN_API_KEY` 입력을 요청하며, 값은 `sensitive: true`로 자격 증명 저장소(키체인)에 저장됩니다.

### Codex CLI

```bash
codex plugin marketplace add vescape-ai/glosign-plugin
codex plugin add glosign@glosign-plugin
```

Codex CLI 안에서 `/plugins`로 설치할 수도 있으며, 설치 후 새 세션을 시작합니다.

> **Codex CLI 제한 사항:** 루트 `mcp.json`의 `${CURSOR_PLUGIN_ROOT}`와 `${GLOSIGN_API_KEY}`가 Codex에서 치환되지 않아, 플러그인 설치만으로는 스킬만 로드되고 번들 MCP 서버는 동작하지 않습니다. MCP 도구까지 쓰려면 저장소를 로컬에 받고 본인 셸에 `GLOSIGN_API_KEY`를 설정한 뒤 `~/.codex/config.toml`에 별도 이름으로 등록하세요.
>
> ```toml
> [mcp_servers.glosign-local]
> command = "node"
> args = ["/절대/경로/glosign-plugin/mcp/server.mjs"]
> env_vars = ["GLOSIGN_API_KEY"]
> ```

## 본인 키

글로싸인은 계정마다 API 키를 발급하고, 모든 행위를 그 키의 계정에 귀속합니다. 회사 공용 키는 없습니다. 보이는 계약과 서식은 그 계정의 글로싸인 권한을 따릅니다. 키 뒤에 있는 계정이 법적 발신자이자 행위자입니다.

각 구성원은 본인 계정으로 키를 발급합니다.

1. [글로싸인](https://www.glosign.com/) 기업 회원으로 가입합니다.
2. [https://admin.glosign.com/token/api](https://admin.glosign.com/token/api)로 바로 들어가 REST API 액세스 토큰을 발급합니다. 관리 화면 메뉴에는 이 페이지가 보이지 않으니 주소로 직접 들어가세요.
3. 그 값을 본인의 플러그인 변수 `GLOSIGN_API_KEY`에만 넣습니다.

다른 사람의 키로 실행하지 마세요. 이 저장소에는 키, 기본값, `.env` 파일이 없습니다. `mcp.json`은 `${GLOSIGN_API_KEY}`만 넘깁니다. 키가 없거나 치환되지 않은 자리표시자면 서버는 시작하지 않고, 모든 도구는 같은 오류를 반환합니다.

## 안전

- v1은 조회와 기존 서식 발송만 합니다. 취소, 삭제, 수정, 재알림은 하지 않습니다.
- `send_from_template`은 `confirm: true`일 때만 발송합니다. 그 전에는 서식 이름, 서명 순서, 이름, 이메일, 기한을 보여주는 미리보기만 반환합니다.
- 채팅에서 사람이 그 미리보기를 명시적으로 승인한 뒤에만 `confirm: true`를 사용합니다.
- 서명 URL, 토큰, 비밀번호, security 값, 파일 바이트는 결과에서 제거합니다. 결과에 들어 있는 http(s) 주소도 서명 링크일 수 있어 제거합니다. 파일 다운로드 도구는 없습니다.
- 테스트와 예시는 합성 데이터만 사용합니다. 실제 계약, 실제 키, 실제 로그를 커밋하지 마세요.

## 도구

| 도구 | SDK | HTTP |
| --- | --- | --- |
| `get_account` | `getUser()` | `GET /user` |
| `get_company` | `getCompany()` | `GET /user/company` |
| `list_members` | `request()`, 이 경로 하나만 | `GET /company/person` |
| `list_contracts` | `listContracts()` | `GET /contract/list` |
| `get_contract` | `getContract()` | `GET /contract` |
| `get_contract_sign_info` | `getContractSignInfo()` | `GET /contract/sign/info` |
| `list_templates` | `listTemplates()` | `GET /template/list` |
| `list_company_templates` | `listCompanyTemplates()` | `GET /template/list/company` |
| `get_template` | `getTemplate()` | `GET /template` |
| `send_from_template` | `sendTemplateContract()` | `POST /template/send` |

목록 조회 규칙(실제 API 응답으로 확인):

- 날짜는 `from`, `to`(`YYYYMMDD`)로 전달합니다. 둘 다 필수라서 생략하면 종료일은 오늘(서울), 시작일은 종료일 1년 전으로 채웁니다. `YYYY-MM-DD`로 넣어도 변환합니다.
- 결과가 없을 때 API는 404 `... list not found`를 돌려줍니다. 플러그인은 이것을 빈 목록으로 처리합니다.
- `list_contracts`는 `clientid`를 생략하면 404만 돌려줘서, 기본으로 이 키 계정 본인(`get_account`의 `id`) 계약을 조회합니다. 다른 구성원 것은 `list_members`로 `clientId`를 찾아 넣거나 `allMembers: true`로 구성원 전체를 합쳐 봅니다. 보이는 범위는 키 계정의 글로싸인 권한을 따릅니다.
- `list_company_templates`는 `companycode`가 필요해서, 생략하면 `get_account`의 `company_code`를 씁니다.
- `status`(계약 목록은 서버 `state`로도 전달), `keyword`, `page`는 이번 응답 목록에 적용합니다. 페이지 크기는 기본 20, 최대 50입니다.

`get_contract_sign_info`는 서명 완료 상태입니다. 아직 완료되지 않았으면 `waiting_for_signer`를 반환합니다. 감사 추적 전체는 아닙니다.

## SDK에 없어 v1에서 빼 둔 것

- 계약 이력·감사 추적 전용 조회
- 계약 취소, 삭제, 수정, 재발송(`resendContract`), 만료 연장(`extendContractExpire`)
- 서식 업로드(`uploadTemplateDocument`)와 링크 계약(`createLinkContract`)
- 완료 문서 다운로드(`downloadContractCopy`)와 미리보기 바이너리(`getContractPreview`)
- 임의 경로를 호출하는 `request()`
- 서식 필드 값 바인딩(`coord`). v1 `SignRequest`에는 수신자, 순서, 이름, 이메일, 기한, 메시지만 있습니다.

## 주간 자동 갱신 (초안 PR)

`.github/workflows/upstream-sync.yml`이 매주 월요일 09:27(KST)에, 그리고 수동 실행(`workflow_dispatch`)으로 원본(npm `@glosign/sdk`)을 확인합니다. 바뀌었으면 `upstream-sync/auto` 브랜치로 **초안 PR 하나**를 열거나 갱신하고, 가짜 키·목 데이터로 돌린 검증 결과를 PR 본문에 붙입니다. 자동으로 병합하지 않습니다.

- 감지: npm 레지스트리 latest와 `package.json`에 고정된 버전을 비교합니다. 바뀌면 고정 버전 문자열을 바꾸고 `npm install`로 잠금 파일을, `npm run build`로 `mcp/server.mjs`를 다시 만들며, 테스트·validate·handshake(가짜 키)로 검증합니다.
- 수동 실행에서 `force`를 켜면 변화가 없어도 검증만 돌립니다(PR은 변경이 있을 때만 생깁니다).
- 기본 토큰(`GITHUB_TOKEN`)으로 만든 PR은 다른 워크플로를 깨우지 않아 검증을 같은 워크플로 안에서 돌립니다. 이 PR에서 CI까지 돌리려면 저장소 시크릿 `UPSTREAM_SYNC_TOKEN`(PAT)을 넣습니다.

## 개발

```bash
npm ci
npm run build
npm test
npm run validate
npm run handshake
```

`npm test`는 모킹한 클라이언트만 사용합니다. `npm run validate`는 [plugin schema](https://agent-plugins.org/schemas/1.0.0/plugin.schema.json)와 [mcp schema](https://agent-plugins.org/schemas/1.0.0/mcp.schema.json)로 `plugin.json`과 `mcp.json`을 검사합니다. `npm run handshake`는 합성 키로 stdio 서버를 띄워 `initialize`와 `tools/list`를 확인합니다. 실제 글로싸인 API는 호출하지 않습니다.

소스를 고친 뒤에는 `npm run build`로 `mcp/server.mjs`를 다시 만들고 그 파일을 커밋합니다.
