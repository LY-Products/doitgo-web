export const docs=[
  {
    "id": "backup",
    "title": "DOITGO 문서 저장과 백업",
    "text": "문서는 브라우저의 IndexedDB에 보관된다. 중요한 문서는 별도로 내려받아 보관하고 백업 ZIP을 복원할 때에는 손상 및 중복 참조 검증을 수행한다.",
    "url": "/app/settings/",
    "tags": "백업 복원 원본 데이터 저장 손상"
  },
  {
    "id": "validation",
    "title": "제출 전 점검",
    "text": "문서의 누락 여부, 서명, 개인정보 및 제출 요구 조건을 확인할 수 있는 검증 도구를 이용한다. 실제 기관 제출 기준은 해당 공고 원문을 따른다.",
    "url": "/app/validate/",
    "tags": "제출 서명 개인정보 점검 조건 검증"
  },
  {
    "id": "format",
    "title": "파일 호환성 및 지원 한계",
    "text": "파일 형식별 처리 범위가 다르다. 암호화 또는 DRM 등 보호된 파일의 접근 제한을 우회하지 않으며 변환 결과의 원본 모양을 별도로 확인한다.",
    "url": "/app/convert/",
    "tags": "PDF 변환 HWP 파일 암호화 호환성"
  }
]
export const example="원본 문서 보존과 백업은 어떻게 하나요?"
