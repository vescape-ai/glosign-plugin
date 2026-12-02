---
name: contract-lookup
description: 글로싸인 계정, 회사, 구성원, 계약 목록, 계약 상세, 서명 완료 상태를 본인 API 키로 조회할 때 사용합니다. 계약 찾기, 진행 상태, 서명자 완료 여부, 기간·키워드 검색에 사용하고, 발송이나 파일 다운로드에는 사용하지 않습니다.
---

# 계약 조회

이 스킬은 `@glosign/sdk@0.1.0-beta.8`의 조회 메서드만 사용합니다. 키 뒤에 있는 글로싸인 계정이 조회 행위자입니다. 다른 사람의 키로 실행하지 마세요.

## 키

`GLOSIGN_API_KEY`는 사용자 본인의 글로싸인 REST API 액세스 토큰입니다. 공유 키나 기본 키는 없습니다. 키가 없으면 서버가 시작하지 않고, 도구는 오류를 반환합니다. 키 값을 채팅, 로그, 커밋에 남기지 마세요.

## 도구

1. `get_account`로 현재 키 계정을 확인합니다. SDK `getUser()`, `GET /user`.
2. `get_company`로 회사 정보를 확인합니다. SDK `getCompany()`, `GET /user/company`.
3. `list_members`로 같은 회사 구성원의 `clientId`를 찾습니다. 읽기 전용 `GET /company/person`입니다.
4. `list_contracts`로 계약을 찾습니다. SDK `listContracts()`, `GET /contract/list`.
5. 목록 항목의 `contract_id`를 `contractId`로 넣어 `get_contract`를 호출합니다. SDK `getContract()`, `GET /contract`.
6. 서명 완료 여부는 `get_contract_sign_info`로 봅니다. SDK `getContractSignInfo()`, `GET /contract/sign/info`.

글로싸인이 `contract not found`를 돌려주는 계약이 있습니다. 그때는 `get_contract`의 `receiver[]` 상태(`status`, `signComplete`)로 서명자별 진행을 봅니다.

`get_contract_sign_info`가 `waiting_for_signer`를 반환하면 서명자가 아직 완료하지 않은 상태입니다. 실패로 다시 던지지 마세요. 이 도구는 서명 완료 상태이며, 감사 추적 전체는 아닙니다.

## 필터와 페이지

- `dateFrom`, `dateTo`는 `YYYYMMDD` 또는 `YYYY-MM-DD`입니다. API가 둘 다 요구해서 생략하면 종료일은 오늘(서울), 시작일은 종료일 1년 전으로 채웁니다. 결과가 없으면 빈 목록입니다.
- 기본은 이 키 계정 본인 계약입니다. 비어 있으면 `note`를 보고 `clientId`(구성원 ID) 또는 `allMembers: true`로 다시 조회합니다. 다른 구성원 것은 키 계정에 그 권한이 있을 때만 보입니다.
- `status`는 응답의 `contract_status`, `status`, `state`와 일치하는 값입니다.
- `keyword`는 제목, 식별자, 상태, 수신자 문자열의 부분 일치입니다.
- `page` 기본값은 1, `pageSize` 기본값은 20, 최대값은 50입니다.
- 서버에 검색·페이지 파라미터가 없으므로 keyword, page는 이번 응답 목록에 적용됩니다(status는 서버 `state`로도 전달). `paging.total`과 `paging.hasNext`를 보고 다음 페이지만 요청하세요. 전체 목록을 한 번에 이어 붙이지 마세요.

## 결과에 없는 것

서명 URL, 토큰, 비밀번호, security 값, 파일 바이트는 도구가 제거합니다. v1에는 다운로드 도구가 없습니다. 완료 문서가 필요하면 글로싸인 화면에서 받도록 안내하세요.

계약 이력·감사 추적 전용 API는 이 SDK에 없습니다. 없는 경로를 만들지 마세요.
