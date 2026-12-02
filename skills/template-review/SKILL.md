---
name: template-review
description: 글로싸인 서식 목록과 서식 상세를 검토할 때 사용합니다. 서식 이름, 상태, 서명 역할, sign·stamp·text 등 필드를 확인하고, 발송 전에 서명 필드가 있는지 볼 때 사용합니다.
---

# 서식 검토

발송 전에 기존 서식을 읽습니다. 서식을 만들거나 고치거나 업로드하지 않습니다. 다른 사람의 키로 실행하지 마세요. 키 계정의 글로싸인 권한으로 보이는 서식만 나옵니다.

## 도구

1. `list_templates`로 내 서식을 찾습니다. SDK `listTemplates()`, `GET /template/list`.
2. 회사 서식은 `list_company_templates`로 찾습니다. 기업 코드를 생략하면 `get_account`의 `company_code`를 씁니다. 기간을 생략하면 최근 1년이고, 서식이 없으면 빈 목록입니다. SDK `listCompanyTemplates()`, `GET /template/list/company`.
3. 고른 `templateId`로 `get_template`을 호출합니다. SDK `getTemplate()`, `GET /template`.

날짜, status, keyword, page 규칙은 계약 조회와 같습니다. `status`는 서식의 `state` 또는 `status`에 맞춥니다.

## 상세에서 볼 것

`get_template` 응답의 `summary`를 먼저 읽습니다.

- `title`, `state`, `templateId`
- `receivers`의 `signOrderNumber`, `role`, `name`
- `fields`의 `type`과 `label`
- `hasSignOrStampField`

SDK가 안내하는 필드 타입은 `sign`, `stamp`, `text`, `check`, `drop`, `image`, `hand`, `date`입니다. 요약에 잡히지 않은 구조는 함께 반환된 `template`에서 확인합니다. 서명 URL과 파일 바이트는 제거되어 있습니다.

발송하려면 서명자 역할마다 `sign` 또는 `stamp` 필드가 있는 서식이어야 합니다. `hasSignOrStampField`가 false이면 그 사실을 사용자에게 말하고, 서식을 글로싸인에서 확인하게 하세요. 필드 좌표를 지어 넣지 마세요.

## 하지 않는 일

v1은 서식 업로드, 필드 수정, 링크 계약 생성을 하지 않습니다. 그런 요청은 글로싸인 서식 화면으로 안내합니다.
