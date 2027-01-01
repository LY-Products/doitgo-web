# Neural RAG experiment

The existing browser mode is intentionally offline, without model downloads. Optional Node CLI loads [multilingual E5 small](https://huggingface.co/Xenova/multilingual-e5-small) locally, encodes passages with the passage prefix and questions with the query prefix, mean-pools normalized vectors, combines cosine and lexical score, rejects suspect or stale evidence and exports a grounded prompt. Local embeddings are not a guarantee of truth. Semantic confidence thresholds are heuristics, not a calibrated classifier.

Node 24: 42/42 local tests. Seven added tests cover paraphrase using deterministic injected vectors, abstention, malicious source/query, invalid dimensions/count/non-finite values, and expiry after indexing. Injected vector tests are not actual neural inference. The shared NEXTWAY workflow separately runs E5 over five domains and compares two public SmolLM2 models on CPU using the same prompts, reports citation validation, latency and zero paid inference API fee (runner/electricity excluded). Small English-oriented models may perform poorly in Korean; citation match is not answer correctness. No live provider API evaluation is claimed. No external inference is triggered by browser use.

User study explicitly deferred until participant recruitment. Do not record automated browser results as human feedback. Production verification requires checking the actual host/repository mapping and current deployed content.


### 실제 오픈웨이트 모델 평가 결과
GitHub Actions [실행 기록](https://github.com/dev-playground-lab/nextway-saas/actions/runs/53167136042): 384차원 multilingual E5 실제 CPU 추론, 5개 프로젝트·50개 자체 평가 문항에서 정답 근거 Top-1 30/30, Recall@3 30/30, 부정 질문 보류 20/20. 작고 사전에 작성한 데이터셋이며 일반화 성능이 아님.

| 모델 | 인용 일치 | 평균 추론 시간 | API 비용 |
|---|---:|---:|---:|
| SmolLM2 135M Instruct | 0/5 | 8,734 ms | $0 |
| SmolLM2 360M Instruct | 0/5 | 16,079 ms | $0 |

두 모델의 10개 출력 모두 인용 검증 실패로 거부. 결과가 유효하지 않은 생성 모델은 서비스 기본 경로에 배치하지 않음. 무료 로컬 CPU 실험으로 호스팅·전력 비용은 제외. 실패 출력 자체는 저장하지 않았으므로 세부 원인(형식, 인용 ID, 인용 문자열 등)은 확정할 수 없음. 향후 한국어 지원 모델·구조화 출력 제약을 별도 평가할 것. 사용자 테스트는 모집 전까지 보류.
