<div align="center">

<img src="https://doitgo.pages.dev/favicon.ico" alt="DOITGO · Mr. Doitgo mascot" width="96" />

# DOITGO · 두잇고

### LESS PAPERWORK, MORE LIFE.

**A browser-first workspace for everyday documents.**

PDF 편집부터 문서 작성, 서명, 제출까지 — 하나의 작업 공간에서.

[**Explore DOITGO ↗**](https://doitgo.pages.dev/)

![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs)
![React](https://img.shields.io/badge/React-19-20232a?logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Cloudflare](https://img.shields.io/badge/Cloudflare-Pages-F38020?logo=cloudflare&logoColor=white)

</div>

---

## 서비스 소개

DOITGO는 일상적인 문서 작업을 하나의 브라우저 기반 워크스페이스로 통합하는 프로젝트입니다. 별도의 프로그램 설치나 회원가입 없이 PDF를 편집하고 문서를 작성할 수 있도록 설계했습니다.

**Mr. Doitgo (미스터 두잇고)** — Your friendly document assistant. 복잡한 문서 작업을 조금 더 친근하게 만들어 주는 DOITGO의 공식 콧수염 종이 캐릭터입니다.

## 주요 기능

| Workspace | Capabilities |
| :--- | :--- |
| PDF Editor | 본문 글자 수정, 텍스트, 이미지, 서명, 양식, 영구 가림 |
| PDF Organizer | 병합, 분할, 추출, 회전, 페이지 순서 변경 |
| Hangul Editor | HWP·HWPX 문단·표 칸 수정, 체크 표시, 서명·도장 |
| Sheet Editor | XLSX 원본 서식을 유지하는 셀·수식·시트 편집 |
| File Converter | PDF · HWP · HWPX · Word · Excel · 이미지 변환 |
| Document Builder | 문서 서식 및 입사지원서 작성 |
| Document Validator | 제출 전 검증, HWP/HWPX 구조 검사 |
| Local Workspace | 브라우저 저장, 한국어·영어 지원 |

## 기술 설계

세 가지 설계 원칙을 중심으로 개발하고 있습니다.

- **Browser-first:** PDF 처리 로직을 클라이언트에서 실행하여 문서 처리 서버에 파일을 업로드할 필요가 없는 구조.
- **Local-first:** IndexedDB 기반 문서 저장과 작업 상태 관리.
- **Static delivery:** Next.js 정적 내보내기와 Cloudflare Pages를 활용한 서버 런타임 없는 배포.

```mermaid
flowchart LR
    A[Local document] --> B[React workspace]
    B --> C[PDF.js rendering]
    B --> D[pdf-lib processing]
    B <--> E[(IndexedDB)]
    D --> F[Export document]
```

| Layer | Technology |
| :--- | :--- |
| Application | Next.js 16 · React 19 · TypeScript |
| Interface | Tailwind CSS 4 |
| Document engine | PDF.js · pdf-lib · Fontkit · qpdf · rhwp · Tesseract |
| State & persistence | Zustand · SWR · IndexedDB |
| Infrastructure | Cloudflare Pages · Node.js 22 · pnpm |

한국어·영어 랜딩 페이지, 정적 sitemap, 구조화 데이터 및 PWA 기반도 구성되어 있습니다.

## 실행 방법

Node.js 22 및 pnpm 12.3.4 기준입니다.

```bash
pnpm install --frozen-lockfile
pnpm dev
```

Open http://localhost:3000.

```bash
pnpm check
pnpm build
pnpm preview
```

## 현재 상태와 한계

- [x] PDF 본문 글자 수정, 서명, 양식, 영구 가림, 병합·분할·회전
- [x] PDF 용량 줄이기, 문자 인식(OCR, 한국어·영어), 비밀번호
- [x] HWP·HWPX와 XLSX 편집, 형식 변환
- [x] 한국어·영어 화면, 웹 배포
- [ ] 모바일 앱 출시

지원하지 않는 것: 인증서 전자서명, 배포용·DRM 문서 열기, 공동 편집과 클라우드 동기화, 글꼴·테두리·머리말·각주를 바꾸는 한글 편집, Excel 차트와 피벗 편집, 매크로 문서. Word와 PowerPoint 변환은 글과 표를 옮기며 디자인은 달라집니다.
브라우저에 저장된 중요한 문서는 따로 내려받아 보관해 주세요. 검수 결과는 [RELEASE_AUDIT.md](RELEASE_AUDIT.md)에 있습니다.

## Documentation

[Development Guide](docs/DEVELOPMENT.md) · [Deployment](docs/DEPLOY_CLOUDFLARE.md) · [SEO](docs/seo-setup.md) · [Release Audit](RELEASE_AUDIT.md) · [Test Results](TEST_RESULTS.md) · [Release Checklist](RELEASE_CHECKLIST.md)

## Feedback & License

GitHub Issues를 통해 오류 및 개선 의견을 남겨 주세요. 개인정보나 실제 민감 문서는 첨부하지 말아 주세요.

저장소 공개 자체가 소스코드의 재배포 또는 상업적 이용을 허용하는 것은 아닙니다. 적용되는 라이선스 및 제3자 고지를 확인해 주세요.

---

<div align="center">

**Designed & developed by Yeeun Lee · LY STUDIO**

DOITGO — Less paperwork, more life.

</div>

## 예외 처리 및 재현 가능한 검증 (2027-01-02)

- **문제와 해결:** ZIP 백업의 중복 ID/경로, 잘못된 참조·폴더, 누락 파일, 손상된 형식, 상속 속성을 복원 전에 거부합니다. PAPERLY v1 호환성을 유지합니다.
- **구현:** [lib/backup-manifest.ts](lib/backup-manifest.ts)
- **신규 자동 테스트:** Node.js 24.24.0에서 **16/16 통과** ([테스트 소스](tests/reliability.test.mjs)).
- **재현:** `node --test tests/reliability.test.mjs` (의존성 설치 없이 실행, Node.js 24).
- 이 수치는 해당 변경 모듈의 단위 회귀 검사입니다. 전체 브라우저 E2E, 플랫폼 빌드, 실제 기기·운영 배포의 재검증 결과와는 구분합니다.
- [상세 검증 기록](docs/RELIABILITY_20270102.md)


## 근거 검색 및 RAG 실험 (2027-01-02)

- [근거 검색 화면](public/evidence/index.html): 한국어 어휘·바이그램 기반 랭킹, 출처 링크, 기한 경과 표시, 무근거 질문 보류.
- 큐레이션된 요약 자료로 구성한 소규모 검색 인덱스이며 원문 전체나 벡터 임베딩 기반 검색이 아니다. 검색 자료 내 인용 일치 검사는 의미적 사실성을 증명하지 않는다.
- 모델이 반환한 JSON의 출처 ID와 인용 문구를 검증하고, 일치하더라도 사람이 해석을 검토해야 한다.
- 선택적 OpenAI 호환 모델 연결: `LLM_BASE_URL`, `LLM_MODEL`, (필요시) `LLM_API_KEY` 환경 변수 설정 후 `node scripts/rag-model.mjs "질문"`. 브라우저는 외부 모델에 자료를 자동 전송하지 않는다. 실제 외부 모델 연결 및 품질 측정은 미검증이다.
- 검증: Node.js 24에서 `node --test tests/rag.test.mjs` **16/16 통과** (검색·무근거·기한·인용 오류·청킹·자료 고유 ID). GitHub Actions에 독립 회귀 검증 추가.


## 하이브리드 검색 · 신뢰성 평가 (2027-01-02)

- 어휘 검색과 2,048차원 해시 문자 벡터 코사인 검색 결합, 만료 근거·의심 지시 제외, 출처 검증, 외부 모델 호출 오류 처리.
- Node 24 회귀 테스트 **35/35 통과**(기존 16 + 신규 19); 실제 루프백 HTTP 서버에서 정상·조작·429·응답 크기 초과 검증. 개발용 10문항에서 각 검색 모드 Top-1 6/6, Recall@3 6/6, 무근거 보류 4/4. 작은 자체 평가이며 모델 정확도 개선을 입증하지 않는다.
- 재현 방법, 실패 원인 및 개선 과정: [기술 검증 문서](docs/HYBRID_RAG_20270102.md). 외부 유료 모델 실측 및 실제 사용자 평가 미완료.


## Neural RAG 실험 (2027-01-02)

- 기존 브라우저 검색은 오프라인 문자 벡터 방식 유지. 선택적 Node CLI는 실제 다국어 E5 신경망 임베딩으로 의미 기반 검색과 어휘 결합, 출처·인용 검증용 프롬프트 생성을 지원.
- 의존성: 프로젝트 외부 임시 경로 또는 로컬 개발 환경에 `@huggingface/transformers@3.7.2`를 설치하고 `node scripts/neural-rag.mjs "질문"` 실행. 처음에는 모델 가중치 다운로드가 필요하며 입력 질문을 외부 추론 API로 보내지 않는다.
- `node --test tests/rag.test.mjs tests/hybrid.test.mjs tests/neural.test.mjs`: **42/42 통과** (기존 35 + 신규 7; 신경망 어댑터 계약은 합성 벡터). 실제 신경망 및 두 오픈웨이트 LLM 비교는 공통 NEXTWAY 평가 CI에서 별도로 실행한다. 사용자 테스트는 모집 전까지 보류. 운영 배포 여부와 별개.
- [기술 설계와 검증 범위](docs/NEURAL_RAG_20270102.md).


### 실제 오픈웨이트 모델 평가 결과
GitHub Actions [실행 기록](https://github.com/dev-playground-lab/nextway-saas/actions/runs/53167136042): 384차원 multilingual E5 실제 CPU 추론, 5개 프로젝트·50개 자체 평가 문항에서 정답 근거 Top-1 30/30, Recall@3 30/30, 부정 질문 보류 20/20. 작고 사전에 작성한 데이터셋이며 일반화 성능이 아님.

| 모델 | 인용 일치 | 평균 추론 시간 | API 비용 |
|---|---:|---:|---:|
| SmolLM2 135M Instruct | 0/5 | 8,734 ms | $0 |
| SmolLM2 360M Instruct | 0/5 | 16,079 ms | $0 |

두 모델의 10개 출력 모두 인용 검증 실패로 거부. 결과가 유효하지 않은 생성 모델은 서비스 기본 경로에 배치하지 않음. 무료 로컬 CPU 실험으로 호스팅·전력 비용은 제외. 실패 출력 자체는 저장하지 않았으므로 세부 원인(형식, 인용 ID, 인용 문자열 등)은 확정할 수 없음. 향후 한국어 지원 모델·구조화 출력 제약을 별도 평가할 것. 사용자 테스트는 모집 전까지 보류.


## 다국어 모델 후속 실험 (2027-01-02)

- SmolLM2 2종의 인용 검증 실패 이후, 다국어 Qwen2.5 0.5B·1.5B 모델을 동일한 5개 질문과 별도 20개 출처 선택 평가에 적용하는 실험 구성. 모델이 반환한 단일 출처 번호를 엄격 검증하고, 통과하면 서비스가 원래 큐레이션 자료만 표시한다. 자유 생성 답변과 구분하며 사용 전 사람이 관련성을 검토해야 한다.
- `node --test tests/rag.test.mjs tests/hybrid.test.mjs tests/neural.test.mjs tests/source-selection.test.mjs`: **52/52 통과**(기존 42 + 신규 10). 실제 모델 측정은 NEXTWAY 공통 CI의 별도 결과 참조.
- 실험용 로컬 CLI: `node scripts/local-select.mjs "질문"` (별도 Transformers.js 설치/모델 가중치 다운로드 필요). 브라우저의 기본 오프라인 검색과 분리되며 모델은 운영에 자동 적용하지 않는다. 사용자 평가 모집 전 보류.


## 정적 배포 검증 보완
Cloudflare 운영 근거 검색 주소 404 확인. GitHub 빌드 산출물 자체를 검사하는 회귀 검사와 실제 export 화면 스모크 테스트를 Quality regression에 추가했다. Cloudflare 운영 연결 상태 확인 및 재배포는 보류한다.


## Qwen2.5 로컬 모델 비교 실험 (2027-01-02 KST)
GitHub Actions 실제 CPU 추론: [실험 실행 기록](https://github.com/dev-playground-lab/nextway-saas/actions/runs/53168703759). 5개 제품 공통 자체 설계 평가(모델당 자유 생성 5건, 출처 선택 20건).

| 모델 | 자유 생성 인용 일치 | 유근거 선택 | 근거 없음 보류 | 전체 선택 | 평균 추론 시간(생성 / 선택) |
|---|---:|---:|---:|---:|---:|
| Qwen2.5-0.5B-Instruct | 0/5 | 0/15 | 5/5 | 5/20 | 15.20s / 3.91s |
| Qwen2.5-1.5B-Instruct | 0/5 | 11/15 | 0/5 | 11/20 | 45.31s / 11.51s |

0.5B는 근거 있는 입력에도 모두 보류했고, 1.5B는 근거 없는 입력 5건을 모두 잘못 선택했다. 자유 생성은 JSON/스키마/인용/존재하지 않는 출처 검증에서 두 모델 모두 0/5. 따라서 생성 답변과 모델 출처 선택을 운영에 활성화하지 않는다. 검증된 검색·원문 근거와 보류 규칙을 유지한다. 유료 추론 API 비용 $0(컴퓨팅·호스팅 비용 제외). 작은 자체 평가이며 일반화·실제 사용자 성능을 증명하지 않는다.
