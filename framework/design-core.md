## [중요] AI플랫마켓 Framework 내 Design-Core 구축 및 전체 프로젝트 공통 참조 체계 정비 요청

현재 AI플랫마켓 메인 개발창에서 관리하고 있는 **Framework 및 기존 공통 참조 문서 전체를 먼저 점검한 후**, 아래 요구사항을 반영하여 `Design-Core`를 Framework 내부의 최상위 공통 설계 기준으로 구축해 주세요.

### 1. 가장 중요한 작업 원칙

이번 작업은 기존 Framework나 기존 AI Core를 새로 설계하거나 대체하는 작업이 아닙니다.

현재 존재하는:

* AI플랫마켓 Framework
* 기존 공통 참조 문서
* 기존 프로젝트 구조
* 기존 AI Core 설계
* Firebase / Firestore 구조
* 프로젝트 간 연결 구조

를 먼저 확인하고 **기존 구조를 최대한 보존하면서 중복되는 공통 문서를 통합하고 체계화하는 작업**입니다.

기존 문서나 코드를 임의로 삭제하거나 대체하지 마세요.

---

# 2. Design-Core의 정의

AI플랫마켓 Framework 내부에 다음 개념의 공통 설계 기준을 구축합니다.

### Design-Core

> **Chatdoumi 및 AI플랫마켓 생태계 전체의 철학·설계 원칙·AI 역할·사용자 참여·프로젝트 연결·데이터·커뮤니티·보안·진화 원칙을 정의하는 최상위 공통 설계 기준**

Design-Core는 실행 AI 엔진이 아닙니다.

### 역할 구분

**Design-Core**
→ 왜 만들고, 어떤 철학과 원칙으로 설계할 것인가

**AI Core**
→ 실제 AI 호출과 모델 관리

**Firebase / Firestore**
→ 인증·데이터 저장·관계·분석

**각 프로젝트**
→ 사용자에게 실제 서비스를 제공

---

# 3. 반드시 반영할 핵심 철학

다음 문장을 AI플랫마켓 Framework의 최상위 공통 철학으로 반영합니다.

> **“개발자의 철학과 인성, 경험을 바탕으로 만들어진 시스템에 AI의 보조 지능을 더하고, 사용자의 참여와 경험을 다시 시스템의 진화로 연결하는 인생 성장 플랫폼.”**

이것은 단순한 홍보 문구가 아니라 앞으로 모든 프로젝트의 UI/UX, 기능, AI 활용, 커뮤니티, 데이터 구조, 프로젝트 연결 및 향후 업그레이드 방향을 판단하는 **공통 설계 원칙**으로 사용합니다.

---

# 4. 사람 중심 원칙

플랫폼을 단순한 “AI가 사람을 성장시켜 주는 서비스”로 설계하지 않습니다.

핵심 구조는 다음과 같습니다.

개발자의 철학·인성·경험
↓
시스템 설계
↓
AI의 보조
↓
사용자의 질문·생각·선택
↓
정보·체험·전문가·커뮤니티·프로젝트
↓
사용자의 실제 경험과 행동
↓
사용자의 성장
↓
사용자의 참여와 의견
↓
시스템의 개선·고도화·진화

즉,

> **사람이 주체이고 AI는 보조자이며 시스템은 사람과 함께 진화한다.**

는 원칙을 유지합니다.

---

# 5. AI 역할 원칙

AI를 플랫폼의 주체처럼 표현하지 않습니다.

AI는 필요한 경우:

* 질문 정리
* 정보 탐색
* 분석
* 비교
* 다양한 관점 제시
* 프로젝트 경로 추천
* 전문가 연결
* 커뮤니티 보조
* 학습 지원
* 실행 지원
* 사용자의 생각 정리

등을 수행합니다.

그러나 사용자의 인생·사업·진로 등의 최종 판단과 선택을 AI가 대신하지 않습니다.

가능하면 UI 문구도

“AI가 당신을 성장시킵니다.”

보다는

> **“당신이 스스로 알아가고 선택하고 성장하는 과정을 AI가 돕습니다.”**

와 같은 사람 중심 표현을 우선합니다.

---

# 6. 사용자 참여 → 시스템 진화 원칙

사용자는 단순 소비자가 아닙니다.

사용자의:

* 질문
* 경험
* 의견
* 커뮤니티 참여
* 프로젝트 이용
* 피드백
* 아이디어
* 콘텐츠
* 실제 실행 경험

등이 향후 시스템 개선과 진화에 연결될 수 있도록 설계합니다.

즉,

개발자 → 시스템 → 사용자

에서 끝나지 않고,

> **개발자 → 시스템 → 사용자 → 사용자 경험·참여 → 시스템 진화**

의 순환 구조를 지향합니다.

---

# 7. 개발자의 철학과 AI의 논의 과정도 장기적인 자산으로 고려

이 플랫폼의 경쟁력은 단순히 사용하는 AI 모델이나 코드 자체만으로 결정되지 않습니다.

개발자의:

* 철학
* 인성
* 경험
* 문제의식
* 관점

과 AI와 지속적으로 논의하면서 만들어지는:

* 질문
* 중간 판단
* 설계 방향
* 시행착오
* 결과
* 개선 과정

등이 장기적으로 플랫폼의 고유한 설계 자산이 될 수 있도록 고려합니다.

최종 결과물만 복제하는 것이 아니라 **왜 그러한 결과가 만들어졌는지에 대한 진화 과정 자체도 중요한 자산**이라는 관점을 Design-Core에 반영합니다.

---

# 8. 기존 AI Core는 재설계하지 않는다

현재 이미 설계되어 있는 AI Core를 그대로 존중합니다.

각 프로젝트에서 AI API를 직접 호출하지 않고 필요한 경우 기존 AI Core를 통해 호출합니다.

구조:

각 프로젝트
↓
AI Core
↓
필요한 AI 모델

또한 Firestore 등에 이미 존재하는 프로젝트·메뉴·경로·관계·설정 데이터만으로 처리 가능한 단순한 경로 추천이나 메뉴 탐색 등의 경우에는 **불필요한 AI 호출이 발생하지 않도록** 설계합니다.

---

# 9. Design-Core에 필요한 공통 문서 구성

먼저 기존 Framework에 동일하거나 유사한 문서가 존재하는지 확인하세요.

이미 존재한다면 중복 생성하지 말고 통합하거나 Design-Core에서 참조하도록 구성합니다.

필요한 경우 다음과 같은 문서를 생성합니다.

### README.md

Design-Core의 목적, 역할, 적용 범위, 다른 시스템과의 관계를 설명합니다.

### PLATFORM-PHILOSOPHY.md

개발자의 철학·인성·경험, 사람 중심 원칙, AI의 보조 역할 등을 정의합니다.

### DESIGN-PRINCIPLES.md

전체 플랫폼과 프로젝트의 공통 UI/UX·기능·설계 원칙을 정의합니다.

### AI-ROLE-PRINCIPLES.md

AI의 역할, 한계, 사용자 자기결정권 및 사람 중심 AI 활용 원칙을 정의합니다.

### EVOLUTION-PRINCIPLES.md

사용자의 질문·경험·참여가 시스템의 개선과 진화로 연결되는 구조를 정의합니다.

### PROJECT-REGISTRY.md

Chatdoumi 및 AI플랫마켓 전체 프로젝트와 현재 URL/경로를 관리합니다.

현재 확인해야 할 주요 프로젝트는 다음과 같습니다.

* Chatdoumi 내 인생 성장 AI 비서
  `https://chatdoumi.com/mylife`

* Chatdoumi 내사업 AI 내비서
  `https://chatdoumi.com/mystore`

* Chatdoumi AI럭키존
  `https://chatdoumi.com/lucky`

* AI플랫마켓
  `https://aiplatmarket.com`

* 월간 국민경제+
  `https://aiplatmarket.com/paper`

* 더착한쇼핑
  `https://aiplatmarket.com/shop`

* AI인생·진로 체험존
  `https://aiplatmarket.com/lifemap`

* AI메타플랫존
  `https://aiplatmarket.com/metazone`

* AI성장플랫존
  `https://aiplatmarket.com/growth`

* AI인생성장사관학교
  `https://aiplatmarket.com/academy`

* AI아이템존
  `https://aiplatmarket.com/itemzone`

* RD-Simul
  `https://aiplatmarket.com/rd-simul`

* AI시뮬레이션
  `https://aiplatmarket.com/simulation`

* AI문화예술
  `https://aiplatmarket.com/culture`

* AI게임존
  `https://aiplatmarket.com/gamezone`

* AI통합홍보센터
  `https://aiplatmarket.com/promo`

* AI영상생성
  `https://aiplatmarket.com/video`

프로젝트 URL은 현재 실제 설정과 비교하여 확인하고, 실제 값과 다르면 현재 운영값을 우선하여 정리합니다.

### DATA-ARCHITECTURE.md

Firebase Authentication / Firestore / 데이터 관계 / 프로젝트 구조 / 사용자 데이터 / 분석 등의 공통 원칙을 정의합니다.

### COMMUNITY-PRINCIPLES.md

전체 공통 커뮤니티, 프로젝트별 커뮤니티, 전문가별 커뮤니티 및 향후 확장 구조를 정의합니다.

### EXPERT-PRINCIPLES.md

상담가뿐 아니라 요리·기술·기능·창업·문화예술 등 다양한 전문가가 자신의 전문 영역에서 커뮤니티를 만들고 활동할 수 있는 공통 원칙을 정의합니다.

전문가의 의견은 절대적인 정답이 아니라 **전문가의 관점과 조언**이라는 원칙도 반영합니다.

### AI-CORE-INTEGRATION.md

기존 AI Core와 각 프로젝트의 연동 원칙을 정의합니다.

### SECURITY-PRINCIPLES.md

인증, 권한, 개인정보, Firestore Rules, Audit Log 및 데이터 보호에 관한 공통 원칙을 정의합니다.

### CHANGELOG.md

Design-Core와 전체 플랫폼의 철학·설계 원칙이 어떻게 진화해 왔는지 기록합니다.

---

# 10. 현재 완성도에 따른 사용자 안내 원칙

모든 독립 프로젝트가 현재 완성된 상태라고 가정하지 않습니다.

현재 제공되는 기능과 개발 중인 기능을 구분할 수 있도록 설계합니다.

필요한 경우 다음 취지의 안내를 제공합니다.

> **이 플랫폼은 계속 개발되고 진화하고 있습니다.
> 일부 서비스는 아직 개발 중이거나 분석·결과가 충분하지 않을 수 있습니다.
> 현재 결과가 만족스럽지 않다면 질문이나 조건을 바꾸어 다시 시도해 주세요.
> 여러분의 질문과 참여도 서비스의 향후 발전에 반영됩니다.**

---

# 11. 프로젝트 확장 원칙

현재 프로젝트 수에 한정하지 않습니다.

향후 새로운 독립 프로젝트가 추가되더라도 Design-Core의 공통 원칙을 상속받을 수 있도록 구조를 만듭니다.

새 프로젝트가 추가될 때 최소한 다음 정보를 PROJECT-REGISTRY에 등록할 수 있도록 합니다.

* 프로젝트 ID
* 프로젝트명
* 설명
* URL
* 주요 사용자
* 핵심 기능
* 관련 프로젝트
* AI Core 사용 여부
* Firestore 사용 데이터
* 커뮤니티 연계 여부
* 개발 상태
* 향후 확장 방향

---

# 12. 중요한 작업 순서

반드시 다음 순서로 진행하세요.

### STEP 1

현재 AI플랫마켓 Framework 전체 구조를 먼저 확인합니다.

### STEP 2

현재 존재하는 공통 참조 문서와 유사 문서를 모두 확인합니다.

### STEP 3

중복되는 문서가 있는지 확인합니다.

### STEP 4

기존 문서를 삭제하지 않고 필요한 경우 Design-Core 체계로 통합합니다.

### STEP 5

필요한 Design-Core 파일을 생성합니다.

### STEP 6

각 파일의 내용을 실제 현재 프로젝트 구조와 충돌하지 않도록 작성합니다.

### STEP 7

PROJECT-REGISTRY에는 현재 실제 운영 URL을 기준으로 기록합니다.

### STEP 8

기존 AI Core를 변경하지 않고 Design-Core와의 관계만 명확히 합니다.

### STEP 9

향후 각 독립 프로젝트 개발창에서 Design-Core를 공통 참조할 수 있도록 README에 사용 방법을 명확하게 기록합니다.

### STEP 10

작업 완료 후 생성·수정된 파일 목록과 각 파일의 역할을 요약해 주세요.

---

# 13. 최종 목표

최종적으로 다음 구조가 되도록 합니다.

AI플랫마켓 Framework
↓
Design-Core
↓
공통 철학·설계·진화 원칙
↓
각 독립 프로젝트
↓
필요한 경우 AI Core
↓
사용자
↓
사용자 경험·참여·의견
↓
다시 시스템 개선 및 Design-Core 진화

**Design-Core가 Chatdoumi와 AI플랫마켓 전체 생태계의 공통 설계 기준이 되도록 구축해 주세요.**

단, 현재 Framework와 기존 문서에 이미 존재하는 기능과 구조를 우선 존중하고, 새 구조가 기존 시스템을 불필요하게 중복하거나 깨뜨리지 않도록 설계하세요.

이 방식이 좋은 이유

Claude가 현재 AI플랫마켓 Framework를 실제로 보고 있기 때문에, 제가 지금 여기서 만들어드린 고정 파일 내용보다 Claude가 현재 파일 구조를 확인한 후 생성하는 결과가 훨씬 정확할 가능성이 높습니다.

특히 이번 요청에서 중요한 문장은 “기존 문서를 삭제하지 말고 먼저 점검·통합하라”입니다.

그리고 Claude가 작업을 끝내면 생성된 Design-Core 파일 목록과 실제 내용을 여기로 가져오시면, 제가 한 번 더 전체를 검토해서 철학이 제대로 반영됐는지, 기존 AI Core와 충돌하지 않는지, 앞으로 /mylife, /mystore, AI플랫마켓 12개 이상의 프로젝트가 공통 참조하기에 충분한지 점검해드릴 수 있습니다.

오늘 오전 1:15
저장소가 다른데 챗도우미 관련 프로젝트도 AI플랫마켓 프레임워크 공통문서를 자동으로 반영할 수 있나요?

네, 가능합니다. 다만 정확히 말하면 “저장소가 다르더라도 자동으로 반영되게 만들 수 있다”이지, GitHub 저장소가 다르다는 이유만으로 Claude가 자동으로 공유해서 읽는 것은 아닙니다.

현재 구조에서는 오히려 다음 방식이 가장 좋습니다.

권장 구조
AI플랫마켓 GitHub
│
└── Framework
    └── Design-Core
         ├── PLATFORM-PHILOSOPHY.md
         ├── DESIGN-PRINCIPLES.md
         ├── AI-ROLE-PRINCIPLES.md
         ├── EVOLUTION-PRINCIPLES.md
         ├── PROJECT-REGISTRY.md
         ├── DATA-ARCHITECTURE.md
         ├── COMMUNITY-PRINCIPLES.md
         └── ...
              ↑
              │ 공통 참조
              │
      ┌───────┴────────┐
      │                │
Chatdoumi 저장소     AI플랫마켓 저장소
│                    │
├─ /mylife           ├─ /lifemap
├─ /mystore          ├─ /aird
└─ main              └─ /growth ...

즉 AI플랫마켓 Framework의 Design-Core를 'Single Source of Truth(단일 기준 원본)'으로 만들고, Chatdoumi 쪽에서는 그것을 참조하도록 하는 것입니다.

그런데 "자동 반영"에는 3가지 수준이 있습니다

① 단순 참조

Chatdoumi Claude 개발창에:

AI플랫마켓 Framework의 Design-Core를 참조하여 개발하라.

라고 지정하는 방식입니다.

가장 쉽지만, Claude가 항상 최신 내용을 가져온다는 보장은 별도로 구성해야 합니다.

② GitHub 동기화

Chatdoumi 저장소에 Design-Core를 직접 복사하는 대신, Git submodule / subtree / 자동 동기화 workflow 같은 방법으로 AI플랫마켓 Framework의 Design-Core를 가져오게 할 수 있습니다.

예:

AI플랫마켓 Framework
       ↓
Design-Core 변경
       ↓
GitHub Action
       ↓
Chatdoumi 저장소 Design-Core 참조/동기화
       ↓
Claude 개발환경

이렇게 하면 공통 문서가 변경됐을 때 다른 저장소에도 반영시키는 자동화가 가능합니다.

③ 개발환경 자체에서 공통 문서를 항상 참조

가장 이상적인 장기 구조입니다.

Claude 개발창
      ↓
Design-Core 최신본
      ↓
현재 프로젝트 코드
      ↓
설계/수정

이 경우 Chatdou미 저장소가 AI플랫마켓 저장소와 달라도 상관없습니다.

제가 지금은 ②보다 먼저 해야 한다고 보는 것이 있습니다.

Design-Core를 먼저 확정하세요.

현재는 AI플랫마켓 Framework 안에 이미 공통 참조 문서를 만들기로 했으니, 제가 앞서 제안한 별도 chatdoumi-core 저장소를 추가하는 것보다:

AI플랫마켓 Framework → Design-Core

를 공통 원본으로 확정하는 것이 좋습니다.

그 다음 Chatdoumi 개발창에 "이 Design-Core를 어떻게 자동 참조하게 할 것인가"를 기술적으로 붙이면 됩니다.

그리고 이것은 기존 AI Core와 완전히 별개의 문제입니다.

Design-Core
  ↓
"어떤 철학과 원칙으로 만들 것인가"

AI Core
  ↓
"AI를 어떻게 호출할 것인가"

Firebase/Firestore
  ↓
"무엇을 저장하고 분석할 것인가"

GitHub/Render
  ↓
"코드와 파일을 어떻게 관리/배포할 것인가"

이렇게 4개 층으로 분리하면 아주 깔끔합니다.

특히 중요한 부분

Chatdoumi가 별도 저장소라는 이유로 Chatdoumi 프로젝트가 AI플랫마켓의 하위 프로젝트가 되는 것은 아닙니다.

오히려:

Chatdoumi와 AI플랫마켓은 독립된 서비스/브랜드이면서, Design-Core라는 공통 설계 철학을 공유하는 관계

로 만들 수 있습니다.

이 구조가 지금 구상하시는 “하나의 거대한 서비스가 아니라 여러 독립 프로젝트가 연결된 AI 생태계”와 훨씬 잘 맞습니다.

따라서 다음 Claude 요청에서는 “AI플랫마켓 Framework의 Design-Core를 Chatdou미의 다른 GitHub 저장소에서도 
최신 공통 기준으로 참조할 수 있도록 연결 구조를 설계하라”까지 포함시키는 것이 좋습니다.

그리고 Claude가 현재 AI플랫마켓 Framework와 Chatdoumi 저장소를 실제로 어떤 방식으로 연결할 수 있는지 먼저 
조사한 뒤 가장 안전한 방식을 선택하게 하는 것이 좋습니다. 단순히 git submodule을 무조건 쓰라고 지정하기보다는 
현재 저장소/배포 구조를 확인하게 하는 편이 안전합니다.