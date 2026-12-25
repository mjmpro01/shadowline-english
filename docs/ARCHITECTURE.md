# Kiến trúc hệ thống Shadowline

Tài liệu này mô tả toàn bộ hệ thống: các thành phần, cách chúng nói chuyện với
nhau, cơ sở dữ liệu, hàng đợi công việc, lưu trữ file, xác thực và triển khai.
Nó là bản đồ tổng; lý do chi tiết của từng quyết định nằm trong README của từng
thư mục (xem [mục 15](#15-đọc-thêm)).

> Schema trong [mục 7](#7-cơ-sở-dữ-liệu) được lấy bằng cách chạy toàn bộ
> migration lên một database trống rồi `pg_dump --schema-only`, tính tới
> migration `00020_tutor_conversations`. Khi thêm migration, hãy cập nhật mục đó.

## Mục lục

1. [Tổng quan](#1-tổng-quan)
2. [Bản đồ repo](#2-bản-đồ-repo)
3. [Sơ đồ thành phần](#3-sơ-đồ-thành-phần)
4. [Các service khi chạy](#4-các-service-khi-chạy)
5. [Hai ứng dụng web](#5-hai-ứng-dụng-web)
6. [API (Go)](#6-api-go)
7. [Cơ sở dữ liệu](#7-cơ-sở-dữ-liệu)
8. [Hàng đợi công việc](#8-hàng-đợi-công-việc)
9. [Các worker (Python)](#9-các-worker-python)
10. [Lưu trữ file](#10-lưu-trữ-file)
11. [Xác thực và phân quyền](#11-xác-thực-và-phân-quyền)
12. [Các luồng chính](#12-các-luồng-chính)
13. [Cấu hình](#13-cấu-hình)
14. [Triển khai, vận hành, kiểm thử](#14-triển-khai-vận-hành-kiểm-thử)
15. [Đọc thêm](#15-đọc-thêm)

---

## 1. Tổng quan

Shadowline là ứng dụng luyện nói tiếng Anh bằng **shadowing**: người học nghe một
câu thoại thật (cắt từ phim, bài giảng…), nói theo ngay, rồi được chấm xem giọng
mình lên xuống, nhấn nhá, giữ nhịp giống bản gốc tới đâu.

Có hai nhóm người dùng:

| Ai | Dùng gì | Làm gì |
| --- | --- | --- |
| **Người học** | App người học (`/`) | Chọn clip trong thư viện, nghe, ghi âm, xem điểm và phân tích, lưu từ vựng, ôn bằng thẻ, nghe bản lồng tiếng, hỏi gia sư AI |
| **Quản trị viên** | Trang quản trị (`/admin/`) | Tải lên bản ghi dài, để máy chép lời, cắt thành clip, xuất bản vào thư viện; quản lý series, người dùng, banner; xem tình trạng hệ thống |

Những việc nặng (chấm điểm, cắt video, chép lời bằng Whisper, lồng tiếng, tra
nghĩa từ) không chạy trong API mà được xếp vào **hàng đợi trong Postgres** và do
các **worker Python** riêng xử lý.

## 2. Bản đồ repo

```
shadowline-english/
├── app/                 App người học — Vite + React + TypeScript (+ toàn bộ e2e Playwright)
├── app-admin/           Trang quản trị — một bản build riêng, phục vụ dưới /admin/
├── server/              API Go (chi, pgx), migration, docker-compose của cả hệ thống
│   ├── cmd/api          main: đọc cấu hình, mở pool, chạy migration, mở HTTP server
│   ├── cmd/seed         Xuất bản thư viện mẫu một lần
│   ├── cmd/importer     Nhập tự động: lấy video từ máy chủ SFTP/FTPS, cắt thành clip, xuất bản (docs/remote-import.md)
│   ├── cmd/notifier     Nhắc học qua Web Push: mục tiêu ngày, chuỗi sắp mất, tập mới (docs/push.md)
│   ├── cmd/vapid        In cặp khoá VAPID mới cho .env (chạy một lần trên server)
│   └── internal/
│       ├── api          Router và handler HTTP
│       ├── auth         Nhà cung cấp OAuth, cookie phiên, ký HMAC
│       ├── config       Mọi biến môi trường, kiểm tra ngay khi khởi động
│       ├── db           Pool + migration nhúng + seed từ điển
│       ├── keycloak     Client Admin API của Keycloak
│       ├── storage      Interface lưu trữ: S3/MinIO hoặc thư mục trên đĩa
│       ├── store        Toàn bộ SQL, viết tay
│       ├── telemetry    OpenTelemetry + /metrics
│       ├── tutor        Client gia sư (OpenAI-compatible) + giới hạn lượt hỏi
│       └── version      Phiên bản code đang chạy
├── scoring/             Các worker Python: chấm điểm, cắt, chép lời, lồng tiếng, tra từ
│   └── shadowline/      worker.py, cutter.py, transcriber.py, dubber.py, glosser.py, *queue.py …
├── ops/
│   ├── nginx/           Cấu hình nginx trong image web
│   ├── jenkins/         Jenkins cho CI/CD trên VPS
│   └── observability/   Grafana LGTM: Alloy, Prometheus, Loki, Tempo, Grafana
├── docs/                Tài liệu vận hành và tài liệu này
├── Jenkinsfile          Pipeline: test app → test server → deploy
└── project/, chats/     Bản thiết kế HTML gốc và hội thoại thiết kế (tham khảo)
```

## 3. Sơ đồ thành phần

```mermaid
flowchart TB
  subgraph Browser["Trình duyệt"]
    APP["App người học<br/>React · /"]
    ADM["Trang quản trị<br/>React · /admin/"]
  end

  subgraph Edge["Máy chủ (VPS)"]
    PROXY["nginx trên host<br/>TLS; /api /auth /files → API"]
    WEB["web<br/>nginx phục vụ 2 SPA"]
  end

  subgraph Core["Lõi"]
    API["api<br/>Go · :8080"]
    KC["keycloak<br/>email/mật khẩu"]
    PG[("postgres<br/>dữ liệu + hàng đợi")]
    S3[("minio<br/>bucket clips, takes")]
  end

  subgraph Workers["Worker Python (cùng một image)"]
    SC["scoring<br/>chấm điểm"]
    CU["cutting<br/>cắt clip"]
    TR["transcribing<br/>Whisper"]
    DU["dubbing<br/>lồng tiếng"]
    GL["glossing<br/>tra nghĩa từ"]
  end

  subgraph External["Dịch vụ bên ngoài"]
    GOO["Google OAuth"]
    LLM["9router / API tương thích OpenAI<br/>(gia sư)"]
    MW["Merriam-Webster"]
    ANT["Claude API<br/>(nghĩa từ dự phòng)"]
  end

  Browser --> PROXY
  Browser -.->|"URL ký sẵn: audio, video, ảnh"| S3
  PROXY --> WEB
  PROXY --> API
  API --> PG
  API --> S3
  API --> KC
  KC --> PG
  API --> GOO
  API --> LLM
  Workers -->|"claim job: for update skip locked"| PG
  Workers -->|"đọc / ghi file"| S3
  GL --> MW
  GL --> ANT
```

Điểm cần nhớ:

- **Một origin.** App người học và trang quản trị được phục vụ cùng một tên
  miền (`/` và `/admin/`). Cookie phiên không có `Domain` và API chỉ cho đúng một
  CORS origin, nên chung origin là thứ làm đăng nhập chạy được ở cả hai.
- **API không xử lý việc nặng.** Nó ghi dòng dữ liệu và job trong **cùng một
  transaction**, rồi trả lời ngay. Worker làm phần còn lại, còn trình duyệt hỏi
  lại (poll) để lấy kết quả.
- **File không đi qua API** khi dùng MinIO/S3: trình duyệt tải audio/video bằng
  URL ký sẵn (presigned). API chỉ nhận file tải lên.
- **Postgres là hàng đợi.** Không có Kafka hay Redis; lý do ở
  [mục 8](#8-hàng-đợi-công-việc).

## 4. Các service khi chạy

Toàn bộ nằm trong [`server/docker-compose.yml`](../server/docker-compose.yml), chung
mạng Docker tên `shadowline` (dùng chung với `ops/observability` và `ops/jenkins`).

| Service | Image / build | Cổng | Vai trò |
| --- | --- | --- | --- |
| `postgres` | `postgres:16-alpine` | 5432 (chỉ 127.0.0.1) | Dữ liệu ứng dụng, 5 hàng đợi job, và database `keycloak` |
| `minio` | `minio/minio` | 9000 (API), 9001 (console, chỉ 127.0.0.1) | Lưu file: bucket `clips` và `takes` |
| `keycloak` | `keycloak:26.0` | 8081 | Đăng ký / đăng nhập bằng email + mật khẩu, quên mật khẩu |
| `mailhog` | `mailhog` | 1025 (SMTP), 8025 (web), chỉ 127.0.0.1 | Nhận thư đặt lại mật khẩu khi chạy local. Trên server cần SMTP thật cho Keycloak |
| `api` | `server/Dockerfile` | 8080 | API Go; tự chạy migration lúc khởi động |
| `web` | `app/Dockerfile` | 8088 | nginx phục vụ 2 bản build SPA (`/` và `/admin/`) |
| `seed` | `server/Dockerfile`, entrypoint `seed` | — | Xuất bản thư viện mẫu một lần rồi thoát |
| `importer` | `server/Dockerfile`, entrypoint `importer` | — | Nhập tự động từ máy chủ SFTP/FTPS cấu hình trong console (`docs/remote-import.md`) |
| `notifier` | `server/Dockerfile`, entrypoint `notifier` | — | Gửi lời nhắc học qua Web Push mỗi phút; không gửi gì khi chưa có khoá VAPID (`docs/push.md`) |
| `scoring` | `scoring/Dockerfile` | — | `python -m shadowline.worker` — chấm điểm bản ghi |
| `cutting` | cùng image | — | `shadowline.cutter` — cắt audio/video/ảnh bìa cho clip |
| `transcribing` | cùng image | — | `shadowline.transcriber` — Whisper chép lời bản tải lên |
| `dubbing` | cùng image | — | `shadowline.dubber` — ghép giọng người học lên hình clip |
| `glossing` | cùng image | — | `shadowline.glosser` — tra phát âm và nghĩa của từ |

Năm worker dùng **chung một image**, khác entrypoint. Chúng tách thành service
riêng vì mỗi loại việc có người chờ khác nhau: người học chờ điểm vài giây,
không ai ngồi chờ một lần cắt, còn quản trị viên theo dõi bản chép lời trong vài
phút. Chung một worker thì một loạt lần cắt sẽ chắn trước điểm số có người đang
chờ. Mỗi worker có thể tăng số bản sao (`deploy.replicas`) độc lập.

## 5. Hai ứng dụng web

Cả hai đều là Vite + React 19 + TypeScript, không dùng thư viện state ngoài;
chữ hiển thị đi qua hệ i18n riêng (`en`, `vi`), và bộ test `i18n.test.ts` bắt
buộc hai ngôn ngữ có cùng khoá.

### App người học (`app/`)

| Đường dẫn | Màn hình |
| --- | --- |
| `/login` | Đăng nhập (Google, email + mật khẩu qua Keycloak) |
| `/dashboard` | Tổng quan: thẻ "Bắt đầu" cho người mới, số liệu, clip nổi bật, bảng xếp hạng |
| `/library`, `/library/s/:slug`, `/library/e/:episodeId` | Thư viện dạng cây: series → tập → clip; tìm kiếm |
| `/library/:videoId/practice` | Luyện: nghe, ghi âm, dải sóng so sánh, điểm |
| `/library/:videoId` | Phân tích chi tiết một bản ghi |
| `/library/:videoId/dub` | Nghe bản lồng tiếng (giọng mình trên hình clip) |
| `/vocabulary`, `/vocabulary/practice` | Từ vựng đã lưu, ôn bằng thẻ (lặp lại ngắt quãng) |
| `/arena` | Đấu trường: tạo võ sĩ (khởi đầu là một trong hai nhân vật miễn phí), xu kiếm từ luyện tập, mở khóa và chọn nhân vật trong 24 người (xem 12.7) |
| `/progress` | Tiến độ theo thời gian, câu yếu nhất (trên điện thoại, vào từ Hồ sơ vì ô Arena thay chỗ nó) |
| `/guide` | Hướng dẫn sử dụng |
| `/profile` | Hồ sơ, ngôn ngữ, giao diện sáng/tối, xuất dữ liệu, xoá tài khoản |

Các phần xuyên suốt: `AppShell` (menu), `TutorChat` (gia sư, chỉ hiện khi server
có `TUTOR_API_KEY`), `TourProvider` (hướng dẫn tương tác cho người mới, trong
`src/tour/`). Dữ liệu người học (bản ghi, từ vựng, hồ sơ) nằm trong
`store/AppStore.tsx`; clip được tải theo từng màn hình chứ không giữ cả thư viện.

### Trang quản trị (`app-admin/`)

Một bản build riêng với `base: '/admin/'`, có trang đăng nhập riêng
(`/admin/login`). Các mục: cắt clip (studio), clip, series, lịch sử tải lên, gia
sư (mức dùng), người dùng, banner, **Hệ thống** (phiên bản code của từng thành
phần và worker nào đang chạy).

Khi phát triển local, dev server của app người học (5173) chuyển `/admin` sang dev
server của trang quản trị (5174), và cả hai chuyển `/api`, `/auth`, `/files` sang
API.

## 6. API (Go)

- **Thư viện:** `chi` cho router, `pgx` cho Postgres, SQL viết tay trong
  `internal/store`.
- **Middleware:** RequestID, RealIP, Recoverer, CORS (đúng một origin
  `APP_ORIGIN`), nạp phiên từ cookie, rồi `requireUser` / `requireAdmin` theo nhóm.
- **Hai hạn giờ:** `requestTimeout` 1 phút cho mọi route; `transferTimeout`
  30 phút cho các route chuyển cả file (tải bản ghi dài lên, `/files/*`);
  `streamTimeout` riêng cho luồng trả lời của gia sư.
- **Migration** nằm trong `internal/db/migrations`, nhúng vào binary, chạy khi API
  khởi động; tên đã chạy (kèm `.sql`) ghi vào bảng `schema_migrations`.
- **Quan sát:** `/healthz`, `/metrics` (Prometheus), trace và log qua
  OpenTelemetry khi có `OTEL_EXPORTER_OTLP_ENDPOINT`.

### Danh sách route

**Công khai**

| Method | Đường dẫn | Việc |
| --- | --- | --- |
| GET | `/healthz` | Kiểm tra sống |
| GET | `/metrics` | Số liệu Prometheus |
| GET | `/files/{bucket}/*` | Phục vụ file khi dùng `DISK_ROOT`, có chữ ký HMAC và hỗ trợ range |
| POST | `/test/reset`, `/test/transcript`, `/test/transcript/fail`, `/test/game/ripen` | **Chỉ khi `AUTH_FAKE=1`** — dùng cho e2e |

**Xác thực (`/auth`)**

| Method | Đường dẫn | Việc |
| --- | --- | --- |
| GET | `/auth/google/start`, `/auth/google/callback` | Đăng nhập Google (OAuth + PKCE); `?from=admin` quay về trang quản trị |
| GET | `/auth/keycloak/start`, `/auth/keycloak/callback`, `/auth/keycloak/forgot` | Đăng nhập / quên mật khẩu qua trang của Keycloak |
| POST | `/auth/login`, `/auth/register`, `/auth/forgot` | Email + mật khẩu ngay trong app |
| GET | `/auth/me` | Người đang đăng nhập |
| POST | `/auth/logout` | Đăng xuất |

**Người học (`/api`, cần đăng nhập)**

| Nhóm | Route |
| --- | --- |
| Thư viện | `GET /playlists` (`?limit=&offset=` trả một trang `{items,total,offset,limit}`; không có `limit` trả cả danh sách), `GET /playlists/{slug}`, `GET /episodes/{id}`, `GET /library/search`, `GET /library/summary`, `GET /library/sections` (các kệ có series, mỗi kệ kèm tối đa 12 series đầu), `GET /library/sections/{slug}` (một kệ theo trang) |
| Clip | `GET /clips`, `GET /clips/featured`, `GET /clips/next-up`, `GET /clips/{id}`, `GET /clips/{id}/audio`, `GET /clips/{id}/video` |
| Bản ghi | `GET /takes`, `POST /takes`, `GET /takes/{id}`, `GET /takes/{id}/audio`, `DELETE /takes/{id}` |
| Lồng tiếng | `POST /takes/{id}/dub` (xếp job), `GET /takes/{id}/dub` |
| Tra từ | `POST /words/{word}` (tra hoặc xếp job), `GET /words/{word}` |
| Từ vựng | `GET /vocab`, `POST /vocab`, `PATCH /vocab/{id}`, `DELETE /vocab/{id}` |
| Hồ sơ | `GET /profile`, `PATCH /profile`, `PUT /profile/avatar` |
| Tài khoản | `GET /account/export`, `POST /account/password`, `DELETE /account` |
| Gia sư | `GET /tutor`, `POST /tutor/chat` (stream), `GET /tutor/conversations`, `GET/DELETE /tutor/conversations/{id}` |
| Arena | `GET /arena` (võ sĩ, xu, chỉ số, nhân vật đã có, danh sách 24 nhân vật), `POST /arena/fighter {name, character}` (tạo, với một nhân vật miễn phí), `PUT /arena/fighter {name}` (đổi tên), `POST /arena/characters/buy {character}`, `POST /arena/characters/select {character}`; `GET /wallet`. Từ chối có mã: 409 `arena.notEnoughCoins`, `arena.owned`, `arena.notOwned`, `arena.noFighter`, `arena.exists`; 400 `arena.invalid` |
| Khác | `GET /leaderboard`, `GET /banners` |

**Quản trị (`/api/admin`, cần quyền admin)**

| Nhóm | Route |
| --- | --- |
| Tải lên | `GET /admin/uploads`, `POST /admin/uploads`, `PUT /admin/uploads/{id}/file`, `GET /admin/uploads/{id}`, `POST /admin/uploads/{id}/retry`, `GET /admin/uploads/{id}/transcript` |
| Clip | `GET /admin/clips`, `GET /admin/clips/next-number`, `POST /admin/clips`, `PATCH /admin/clips/{id}`, `PUT /admin/clips/{id}/audio`, `DELETE /admin/clips/{id}` |
| Series / tập | `PATCH /admin/playlists/{id}`, `DELETE /admin/playlists/{id}`, `PUT/DELETE /admin/playlists/{id}/cover`, `GET/POST /admin/sections`, `PATCH/DELETE /admin/sections/{id}`, `PUT /admin/sections/{id}/series` (thay toàn bộ danh sách series của kệ, theo thứ tự), `PATCH /admin/episodes/{id}`, `DELETE /admin/episodes/{id}` |
| Người dùng | `GET /admin/users`, `PATCH /admin/users/{id}` |
| Banner | `GET/POST /admin/banners`, `PUT/DELETE /admin/banners/{id}`, `PUT/DELETE /admin/banners/{id}/image` |
| Hệ thống | `GET /admin/services` (phiên bản + heartbeat worker), `GET /admin/tutor/usage` |

## 7. Cơ sở dữ liệu

PostgreSQL 16, extension `pgcrypto` (UUID) và `pg_trgm` (tìm kiếm mờ). Có
**20 bảng**: 14 bảng dữ liệu, 5 bảng hàng đợi, 1 bảng migration.

### 7.1 Sơ đồ quan hệ

```mermaid
erDiagram
  users ||--o{ sessions : "đăng nhập"
  users ||--o{ takes : "ghi âm"
  users ||--o{ vocab_words : "lưu từ"
  users ||--o{ tutor_questions : "hỏi gia sư"
  users ||--o{ tutor_conversations : "trò chuyện"
  tutor_conversations ||--o{ tutor_messages : "gồm"
  clips |o--o{ tutor_conversations : "bắt đầu từ clip"
  users |o--o{ clip_sources : "tải lên (created_by)"
  users |o--o{ clips : "tạo (created_by)"

  playlists |o--o{ clip_sources : "series có các tập"
  playlists |o--o{ clips : "series có các clip"
  clip_sources |o--o{ clips : "tập được cắt thành clip"
  clip_sources ||--o| transcripts : "bản chép lời"
  clip_sources ||--o| transcribe_jobs : "job chép lời"

  clips ||--o{ takes : "được luyện"
  clips ||--o| cut_jobs : "job cắt"
  clips |o--o{ vocab_words : "từ lấy từ clip"
  clips |o--o{ tutor_questions : "hỏi về clip"

  takes ||--o| scoring_jobs : "job chấm"
  takes ||--o| dub_jobs : "job lồng tiếng"

  glosses ||..o| gloss_jobs : "cùng khoá word"
```

Bảng không có khoá ngoại: `glosses`, `gloss_jobs` (khoá theo `word`), `banners`,
`worker_heartbeats`, `schema_migrations`.

**Khi xoá:** xoá user thì xoá theo phiên, bản ghi, từ vựng, lượt hỏi gia sư
(`CASCADE`); clip và tập họ tạo chỉ mất `created_by` (`SET NULL`). Xoá clip thì
xoá theo bản ghi và job cắt; từ vựng và lượt hỏi gia sư chỉ mất `clip_id`. Xoá
series thì clip và tập chỉ mất `playlist_id`. File trong MinIO do API dọn riêng
(`dropObjects`), không do database.

### 7.2 Thư viện: series → tập → clip

Ba tầng thư viện tương ứng ba bảng: **series** = `playlists`, **tập** =
`clip_sources` (một bản ghi dài được tải lên), **clip** = `clips` (một câu cắt từ tập).

**`library_sections`** — kệ trong Thư viện (Dành cho trẻ em, Anime…): `slug` (cố định từ lần tạo đầu, đổi tên không đổi link), `title`, `description`, `icon` (một emoji), `position`.
**`library_section_series`** — series nào trên kệ nào, theo `position`; khoá chính `(section_id, playlist_id)`, một series có thể nằm ở nhiều kệ. Xoá kệ hay xoá series đều xoá dòng nối (`on delete cascade`). Kệ không có series nào thì người học không thấy.

**`playlists`** — series (Friends, một khoá bài giảng…)

| Cột | Kiểu | Ghi chú |
| --- | --- | --- |
| `id` | uuid PK | |
| `slug` | text, unique | Dùng trong URL `/library/s/:slug` |
| `title` | text | Unique không phân biệt hoa thường (`lower(title)`) |
| `description` | text | |
| `hot` | boolean | Gắn nhãn "hot" trong thư viện |
| `position` | int | Thứ tự hiển thị |
| `cover_key` | text, null | Ảnh bìa admin tải lên. Không có thì thẻ series dùng khung hình của clip đầu tiên có ảnh |
| `created_at` | timestamptz | |

**`clip_sources`** — tập / bản ghi gốc được tải lên

| Cột | Kiểu | Ghi chú |
| --- | --- | --- |
| `id` | uuid PK | |
| `key` | text | Khoá file trong bucket `clips` (`source/…`) |
| `name`, `title` | text | Tên file gốc; tên tập hiển thị |
| `content_type`, `bytes`, `duration_seconds` | | Thông tin file |
| `has_video` | boolean | Có hình hay chỉ tiếng |
| `playlist_id` | uuid FK → playlists | Series chứa tập (`SET NULL`) |
| `position` | int | Thứ tự trong series |
| `published` | boolean | Đã xuất bản vào thư viện chưa |
| `upload_state` | text | `uploading` \| `stored` \| `failed` |
| `error` | text | Lý do khi tải lên thất bại |
| `created_by` | uuid FK → users | `SET NULL` |

Trạng thái hiển thị trong "Lịch sử tải lên" (`uploading`, `transcribing`,
`ready`, `cutting`, `done`, các trạng thái lỗi…) **không lưu thành cột** mà được
đọc ra từ `upload_state`, job và kết quả hiện có. Lý do ở `server/README.md`,
mục "Uploading is two requests".

**`transcripts`** — lời Whisper nghe được trong một tập

| Cột | Kiểu | Ghi chú |
| --- | --- | --- |
| `source_id` | uuid PK, FK → clip_sources | `CASCADE` |
| `words` | jsonb | `[{ "start": 1.2, "end": 1.5, "text": "have", "ipa": "hæv" }, …]` |
| `language` | text | Ngôn ngữ Whisper nhận ra |

**`clips`** — một câu để luyện

| Cột | Kiểu | Ghi chú |
| --- | --- | --- |
| `id` | uuid PK | |
| `title`, `summary`, `timestamp_label` | text | |
| `source` / `playlist` | text | Tên nguồn / series dạng chữ (dữ liệu cũ, trước khi có bảng `playlists`) |
| `playlist_id` | uuid FK → playlists | `SET NULL` |
| `source_id` | uuid FK → clip_sources | Tập được cắt ra (`SET NULL`) |
| `start_seconds`, `end_seconds`, `duration_seconds` | float | Đoạn cắt trong tập |
| `captions` | jsonb | `[{ "text": "I have an idea.", "ipa": "/aɪ hæv…/" }, …]`, mỗi phần tử là một câu |
| `categories` | text[] | Chủ đề (interview, news, song…) |
| `featured` | boolean | Hiện ở "Clip nổi bật" trên Tổng quan |
| `audio_key` | text | Âm thanh để chấm (`clip/…wav`), do máy cắt tạo |
| `video_key` | text | Video đã cắt (`clip/…mp4`) |
| `poster_key` | text | Ảnh bìa (`clip/…jpg`) |
| `created_by`, `created_at` | | |

Chỉ mục: trigram trên `title` và `captions::text` (tìm kiếm), `featured`, theo
`playlist_id` / `source_id`, và `clips_playlist_cover_idx` để lấy ảnh bìa series.

### 7.3 Người dùng và phiên

**`users`**

| Cột | Kiểu | Ghi chú |
| --- | --- | --- |
| `id` | uuid PK | |
| `email` | text, unique | Danh tính chung cho Google và Keycloak |
| `name`, `avatar_key` | | Ảnh đại diện ở `avatar/…` trong bucket `clips` |
| `is_admin` | boolean | Tính lại mỗi lần đăng nhập: email nằm trong `ADMIN_EMAILS` (chỉ khi email **đã xác minh**) **hoặc** `admin_granted` |
| `admin_granted` | boolean | Quyền admin cấp trong trang quản trị |
| `suspended_at` | timestamptz | Khác null = bị khoá, không đăng nhập được |
| `email_verified_at` | timestamptz | Lần đầu có một lần đăng nhập chứng minh được email này (Google, hoặc Keycloak có email đã xác minh). Khi đã có giá trị, đăng nhập chưa xác minh không vào được tài khoản này nữa |
| `last_signed_in_at`, `created_at` | timestamptz | |

**`sessions`**: `id` (text PK, giá trị ngẫu nhiên trong cookie `shadowline_session`),
`user_id` (FK, `CASCADE`), `expires_at` (30 ngày), `created_at`.

### 7.4 Luyện tập

**`takes`** — một lần ghi âm của người học

| Cột | Kiểu | Ghi chú |
| --- | --- | --- |
| `id` | uuid PK | |
| `user_id` | uuid FK → users | `CASCADE` |
| `clip_id` | uuid FK → clips | `CASCADE` |
| `audio_key` | text | Bản ghi ở `take/…` trong bucket `takes` |
| `status` | enum `take_status` | `pending` → `scored` hoặc `failed` |
| `score` | float | Điểm tổng 0–100, null nếu không chấm được |
| `scores` | jsonb | Điểm thành phần: `Intonation`, `Rhythm`, `Stress`, `Variation` |
| `analysis` | jsonb | Đường cao độ, đường độ lớn, các từ Whisper nghe được… cho màn hình Phân tích |
| `error` | text | Lý do không chấm được |
| `dub_key` | text | Video lồng tiếng (`dub/…mp4`, bucket `takes`) |
| `recorded_at` | timestamptz | |

Bảng xếp hạng, số liệu Tổng quan và Tiến độ đều **tính từ `takes`**, không có
bảng riêng.

**`vocab_words`** — từ người học lưu, kèm lịch ôn

| Cột | Kiểu | Ghi chú |
| --- | --- | --- |
| `id` | uuid PK | unique (`user_id`, `word`) |
| `user_id` | uuid FK | `CASCADE` |
| `word`, `ipa`, `meaning` | text | |
| `status` | text | `new` \| `learning` \| `known` |
| `clip_id` | uuid FK → clips | Clip từ đó được lưu (`SET NULL`) |
| `interval_days`, `due_at`, `reviewed_at` | | Lặp lại ngắt quãng: `due_at` là ngày đến hạn ôn |

**`glosses`** — bộ nhớ đệm nghĩa từ, dùng chung cho mọi người (mỗi từ tra một lần)

| Cột | Kiểu | Ghi chú |
| --- | --- | --- |
| `word` | text PK | Dạng chuẩn hoá |
| `ipa` | text | Từ CMUdict |
| `meaning` | text | Từ Merriam-Webster, hoặc Claude khi từ điển không có |
| `source` | text | Nguồn của nghĩa |

Khi migrate, `internal/db/seed_freetalk.go` nạp sẵn một danh sách từ vào đây.

### 7.5 Gia sư, banner, vận hành

**`tutor_questions`** — mỗi câu hỏi gửi gia sư, dùng để giới hạn lượt và thống kê

| Cột | Kiểu | Ghi chú |
| --- | --- | --- |
| `id` | bigint PK | |
| `user_id` | uuid FK | `CASCADE` |
| `clip_id` | uuid FK | Clip đang luyện khi hỏi (`SET NULL`) |
| `model` | text | Model đã dùng |
| `outcome` | text | `asked` \| `answered` \| `stopped` \| `failed` |
| `prompt_tokens`, `completion_tokens` | int | |
| `asked_at`, `answered_at` | timestamptz | |

Giới hạn mặc định:
- **30 câu mỗi 10 phút** cho một người (`cmd/api/main.go`);
- `TUTOR_DAILY_PER_LEARNER` câu mỗi người mỗi ngày;
- `TUTOR_DAILY_TOTAL` câu cho cả hệ thống mỗi ngày.

**`tutor_conversations`**: `id`, `user_id` (`CASCADE`), `clip_id` (clip lúc bắt
đầu, `SET NULL`), `title` (câu hỏi đầu, tối đa 80 ký tự), `created_at`,
`updated_at`.

**`tutor_messages`**: `id`, `conversation_id` (`CASCADE`), `role`
(`user` | `assistant`), `content`, `created_at`. Đây là lịch sử mà server tự đọc
để gửi cho model, và là thứ hiện ở danh sách lịch sử trong thanh chat.

**`banners`** — thông báo trên Tổng quan hoặc Thư viện

| Cột | Ghi chú |
| --- | --- |
| `title`, `body`, `link_url`, `link_label`, `image_key` | Nội dung; ảnh ở `banner/…` trong bucket `clips` |
| `placement` | `dashboard` \| `library` |
| `locale` | Rỗng = mọi ngôn ngữ |
| `starts_at`, `ends_at`, `enabled`, `position` | Lịch hiển thị (ràng buộc `ends_at > starts_at`) và thứ tự |

**`worker_heartbeats`** — mỗi worker báo "còn sống" 10 giây một lần

| Cột | Ghi chú |
| --- | --- |
| `service` | PK: `transcribing`, `cutting`, `scoring`, `dubbing`, `glossing`, `importer`, `notifier` |
| `seen_at`, `busy` | Lần báo gần nhất; có đang làm việc không. Coi là đang chạy nếu báo trong 45 giây |
| `version`, `started_at` | Phiên bản code và lúc khởi động, cho trang **Hệ thống** |

**`schema_migrations`**: `name` (PK, gồm cả `.sql`), `applied_at`.

### 7.6 Arena

| Bảng | Nội dung |
| --- | --- |
| `wallets` | Số xu của mỗi người học (`coins` ≥ 0) |
| `coin_events` | Sổ xu: mỗi lần vào (`practice`, `goal`, `weekly`, `achievement`, `migrated`) và ra (`buy`), kèm `item` và `amount` |
| `fighters` | Võ sĩ: `name`, nhân vật đang dùng (`character`), `level`, `xp`, năng lượng (`energy` + `energy_at`, hồi theo giờ), tầng cao nhất đã mở (`floor`) |
| `fighter_characters` | Nhân vật đã có (hai nhân vật miễn phí có sẵn) |
| `duels` | Một dòng mỗi trận đấu chữ: tầng, máu hai bên, chỉ số võ sĩ chụp lúc vào trận, nộ, combo, lượt, câu hỏi đang hỏi (`question`, kèm `q_word`/`q_answer` — đáp án không gửi về trình duyệt), `q_block` (đòn mạnh cần đỡ), hạn trả lời, các từ đã hỏi/đã ôn, kết quả (xu, EXP, đồ rơi, lên cấp, lần đầu thắng). Tối đa một trận `active` mỗi người |
| `duel_clears` | Tầng đã thắng và lần đầu thắng lúc nào |
| `arena_week_points` | Mỗi người mỗi tuần: số trận thắng bóng và điểm (3 điểm một trận, 4 nếu đối thủ xếp hạng cao hơn) |
| `arena_awards` | Top 3 bảng Đấu trường mỗi tuần và số xu đã trả (150/90/60) |
| `arena_settled` | Tuần Đấu trường đã chốt, để không trả hai lần |
| `world_bosses` | Trùm tuần: nhân vật huyền thoại, máu chung (500 × số người chơi Đấu trường tuần trước, ít nhất 5), sát thương đã gây, lúc gục, lúc trả thưởng |
| `world_boss_hits` | Sát thương và số trận của mỗi người với trùm tuần (3 trận/ngày) |
| `world_boss_awards` | Thưởng trùm tuần đã trả: 150 xu mỗi người + 500/300/200 cho top 3 khi trùm gục, 50 xu khi trùm còn đứng |
| `word_ranks` | Độ phổ biến của từ, dùng để chọn từ cho câu hỏi |

### 7.7 Lịch sử migration

| File | Nội dung |
| --- | --- |
| `00001_init` | users, clips, takes (+ enum), sessions, vocab_words, scoring_jobs |
| `00002_clip_video` | clip_sources, cut_jobs, cột video của clips |
| `00003_transcripts` | transcripts, transcribe_jobs, `clip_sources.has_video` |
| `00004_clip_poster` | `clips.poster_key` |
| `00005_take_dub` | dub_jobs, `takes.dub_key` |
| `00006_glosses`, `00007_gloss_source` | glosses, gloss_jobs, `glosses.source` |
| `00009_library` | playlists; `playlist_id`, `title`, `position`, `published` cho tập; extension `pg_trgm` và chỉ mục tìm kiếm |
| `00010_vocab_schedule` | lịch ôn: `interval_days`, `due_at` |
| `00011_uploads` | `upload_state`, `bytes`, `duration_seconds`, `error` trên clip_sources |
| `00012_tutor_questions` | tutor_questions |
| `00013_user_access` | `admin_granted`, `suspended_at`, `last_signed_in_at` |
| `00014_banners` | banners |
| `00015_library_indexes` | `clips_playlist_cover_idx`, `takes_recorded_idx` |
| `00016_transcriber_status` | worker_heartbeats |
| `00017_requeue_missing_sound` | Chỉ sửa dữ liệu: xếp lại việc cắt cho clip thiếu âm thanh |
| `00018_worker_versions` | `version`, `started_at` trong worker_heartbeats |
| `00019_email_verified` | `users.email_verified_at`; mọi tài khoản đã có được đánh dấu đã xác minh |
| `00020_tutor_conversations` | `tutor_conversations`, `tutor_messages`: lịch sử chat với gia sư |
| `00021_native_language` | `users.native_language` |
| `00022_playlist_cover` | `playlists.cover_key`: ảnh bìa series |
| `00023_library_sections` | `library_sections`, `library_section_series`: các kệ của Thư viện (Dành cho trẻ em, Phim ảnh, Anime, Luyện IPA được tạo sẵn, để trống) |
| `00024_fetch_from_link` | Nhập video từ link (`fetching`, `source_url`, `source_credit`, `fetch_jobs`) — đã bỏ |
| `00025_drop_fetch_from_link` | Gỡ những gì 00024 thêm; tập đang chờ tải chuyển `failed` |
| `00026_game` | Các bảng Arena (7.6); `00026_word_ranks` ghi lại việc nạp `word_ranks` một lần |
| `00027_battles` | Máu (`game_profiles.hp`, `hp_at`), `game_battles`, `game_spawns` |
| `00028_hammer_soil` | `game_plots.level` cho phép tới 4 (đất làm bằng búa của Bram) |
| `00029_townsfolk` | `game_friendship` (thị trấn Echo, 7.6) |
| `00044_pvp` | `fighters.rating`, `pvp_wins`, `pvp_losses`; `duels.kind`, `opponent` (bản chụp đối thủ), `opponent_user`, `rating_delta`; `arena_week_points`, `arena_awards`, `arena_settled` |
| `00052_daily_words` | Từ mới hôm nay: `daily_word_prefs` (số từ mỗi ngày, trình độ), `daily_words` (từ giao mỗi ngày, mỗi từ giao một lần), `daily_word_days` (ngày đã học xong); `vocab_words.source` — xem `docs/wordbank.md` |
| `00053_wordbank_audio` | Giọng đọc câu ví dụ: `clips.kind` (`library`/`wordbank`; clip `wordbank` không vào thư viện, tìm kiếm, studio), `wordbank_audio` (câu nào do clip nào đọc, md5 của câu), `daily_word_days.dictated_at` — xem `docs/wordbank.md` |
| `00054_arena_daily` | Ngày ở Đấu trường: `duels.specials`/`fast` (đếm cho nhiệm vụ), `arena_quest_claims` (phần thưởng nhiệm vụ và rương đã nhận theo ngày), `arena_checkins` (điểm danh, số ngày liên tiếp) |
| `00055_duel_ultimate` | Tuyệt chiêu cuối: `duels.ultimate_used` (mỗi trận một lần, dùng là mất dù trúng hay trượt) |
| `00056_tower_chapter2` | Tháp lên 30 tầng (chương 2: tầng 16–30); ai đã qua tầng 15 được mở tầng 16 |
| `00057_world_boss` | Trùm tuần cả server: `duels.kind` thêm `boss`; `world_bosses` (trùm mỗi tuần, máu chung, sát thương đã gây, lúc gục, lúc trả thưởng), `world_boss_hits` (sát thương và số trận của mỗi người), `world_boss_awards` (xu đã trả, hạng) |
| `00058_blog_indexing` | Lập chỉ mục blog: `indexing_settings` (khoá IndexNow), `indexed_urls` (mỗi địa chỉ blog: còn hay đã gỡ, lúc đổi, lúc đã báo, trạng thái trên Google), `indexing_runs` (mỗi lần gửi sitemap, IndexNow, hỏi Google) |
| `00059_path` | Lộ trình Zero → Hero: `path_stages`, `path_lessons` (nạp từ `data/path.json`), `path_learners` (chặng bắt đầu), `path_done` (bài đã qua, sao, điểm cao nhất), `path_exams` (bài thi cuối chặng) — xem `docs/path.md` |
| `00060_path_roleplay` | Nhập vai với gia sư theo hội thoại của một bài lộ trình: scenario `lesson`, cột `roleplays.path_lesson` |
| `00061_path_placement` | Bài kiểm tra xếp trình độ: `path_placements` (điểm từng chặng, chặng gợi ý) — xem `docs/path.md` |
| `00062_mistakes` | Ôn lỗi sai: `mistakes` (lỗi từ bài học, bài thi, từ mới, đấu trường, chính tả, shadowing; lịch ôn 1/3/7 ngày) — xem `docs/review.md` |
| `00063_source_script` | Kịch bản của video (`clip_sources.script`): video kèm file `.txt` cùng tên được cắt mỗi câu một clip theo kịch bản, phụ đề kèm nghĩa tiếng Việt — xem `docs/remote-import.md` |
| `00064_video_dialogues` | Hội thoại có video: `clips.kind` thêm `dialogue` (không vào Thư viện), `dialogues.source_id`; video kèm kịch bản thành bài hội thoại, mỗi câu một clip — xem `docs/remote-import.md` |
| `00065_bank` | Ngân hàng đề: `bank_items`, `bank_tests`, `bank_audio`, `bank_attempts`; `clips.kind` thêm `bank`, `mistakes` thêm kind `bank` và nguồn `test` — xem `docs/bank.md` |
| `00066_bank_toeic` | Luyện đề TOEIC: `bank_items`/`bank_tests` thêm level `TOEIC` và loại `p1`, `p2`, `p6` — xem `docs/bank.md` |
| `00067_daily_question` | Câu hỏi hôm nay: `daily_questions` (user, ngày, câu của ngân hàng đề, lựa chọn) — xem `docs/bank.md` |
| `00068_tutor_speech` | Giọng đọc cloud của gia sư: `tutor_speech` (user, số ký tự, model) — để đếm hạn mức ký tự mỗi ngày |
| `00051_wordbank` | Bộ từ vựng chuẩn: `wordbank` (~3.000 từ A1–B2, chủ đề, nghĩa tiếng Việt, câu ví dụ và bản dịch), nạp từ `server/internal/db/data/wordbank.tsv` mỗi khi file đổi — xem `docs/wordbank.md` |
| `00050_writer` | Agent viết bài: `writer_settings` (bật/tắt, số bài mỗi tuần, ngày và giờ đăng, tự đăng), `writer_runs` (mỗi lượt viết: đề tài, kết quả, lỗi cần sửa, token); mỗi khung giờ chỉ viết một lần — xem `docs/blog.md` |
| `00049_questions` | Câu hỏi của người học cho blog: `question_topics` (đề tài đã gom và xếp hạng), `questions` (chỉ chữ và số liệu, không lưu người hỏi), `question_runs`; dịch vụ `writer` thu thập mỗi ngày — xem `docs/blog.md` |
| `00048_articles` | Blog: `articles` (một bài, mỗi ngôn ngữ một hàng, `pair_id` nối bản Việt với bản Anh); trang công khai `/blog/` do API dựng HTML — xem `docs/blog.md` |
| `00046_characters` | `fighters.character`, `fighter_characters`; hoàn xu đồ đã mua (`coin_events.kind = 'refund'`); bỏ `fighter_gear`, `fighter_equipped`, `body/skin/hair`; `duels.skill`, `tier`, `shield`, `focus` |
| `00045_scoring_version` | `takes.scoring_version`: quy tắc chấm nào đã cho điểm lần ghi này; worker chấm lại lần ghi cũ từ dữ liệu đã lưu khi hàng đợi trống |
| `00043_duels` | `duels`, `duel_clears`; `fighters.energy`, `energy_at`, `floor` |
| `00042_arena` | Arena mới: `wallets`, `coin_events`, `fighters`, `fighter_gear`, `fighter_equipped`; vàng cũ thành xu; xoá mọi bảng `game_*` (giữ `word_ranks`) |

Số `00008` bị bỏ trống, không phải thiếu file. Việc giữ lại job cắt / chép lời
thất bại (`state='failed'`) nằm trong code worker và API, không cần migration vì
cột `state` vốn là `text`.

## 8. Hàng đợi công việc

### 8.1 Vì sao dùng bảng Postgres

Mỗi bản ghi của người học sinh ra đúng một job. Giới hạn thật nằm ở CPU Python
(chấm một bản ghi mất khoảng một giây), không ở thông lượng tin nhắn, nên Kafka
hay Redis không giúp gì. Bảng còn cho hai thứ mà message broker không cho:

1. Job được ghi **trong cùng transaction** với dữ liệu sinh ra nó. Không có lúc
   nào một bản ghi tồn tại mà không có job chấm nó.
2. Không thêm hạ tầng phải vận hành.

### 8.2 Cách một job chạy (chung cho 5 hàng đợi)

```mermaid
stateDiagram-v2
  [*] --> queued: API insert<br/>(cùng transaction)
  queued --> running: worker claim<br/>for update skip locked<br/>attempts += 1
  running --> [*]: xong → ghi kết quả<br/>và xoá job (1 transaction)
  running --> queued: lỗi, attempts < 3
  running --> running: worker chết → locked_at quá hạn,<br/>worker khác nhận lại
  running --> gave_up: lỗi lần thứ 3
  gave_up --> [*]: scoring / dub / gloss:<br/>xoá job
  gave_up --> failed: cut / transcribe:<br/>giữ job, state='failed', kèm error
  failed --> queued: quản trị bấm "Thử lại"<br/>(attempts = 0)
```

- Mọi bảng job có cùng cột: `id`, khoá của việc cần làm (unique),
  `state`, `attempts`, `locked_at`, `error`, `created_at`, và chỉ mục một phần
  `WHERE state = 'queued'`.
- Worker nhận job bằng `select … for update skip locked`, nên nhiều bản sao có
  thể cùng đọc một bảng mà không chặn nhau hay nhận trùng job.
- Job `running` có `locked_at` quá hạn được coi như của một worker đã chết, và
  worker khác được nhận lại.
- Mỗi job được thử tối đa **3 lần**.

| Bảng | Khoá unique | Ai tạo | Worker | Coi là chết sau | Khi bỏ cuộc |
| --- | --- | --- | --- | --- | --- |
| `scoring_jobs` | `take_id` | `POST /api/takes` | `scoring` | 5 phút | Xoá job; take `status='failed'` kèm `error` |
| `cut_jobs` | `clip_id` | `POST /api/admin/clips` (xuất bản) | `cutting` | 20 phút | **Giữ** job `state='failed'`; quản trị viên bấm thử lại được |
| `transcribe_jobs` | `source_id` | `PUT /api/admin/uploads/{id}/file` (khi file đã lưu) | `transcribing` | 90 phút | **Giữ** job `state='failed'`; thử lại được |
| `dub_jobs` | `take_id` | `POST /api/takes/{id}/dub` | `dubbing` | 5 phút | Xoá job |
| `gloss_jobs` | `word` | `POST /api/words/{word}` khi từ chưa có trong `glosses` | `glossing` | 1 phút | Xoá job; từ giữ nghĩa rỗng |

Mọi truy vấn kiểu "còn việc đang chờ không" đều loại job `failed` ra
(`state <> 'failed'`). Nếu không, một job đã bỏ cuộc sẽ khiến màn hình chờ mãi.

Để theo dõi tải: `select count(*) from scoring_jobs where state = 'queued'`. Nếu
con số này cứ tăng thì thêm bản sao worker.

## 9. Các worker (Python)

Tất cả nằm trong `scoring/shadowline/`, dùng chung `storage.py` (MinIO hoặc thư
mục đĩa), `telemetry.py` và `heartbeat.py`. Một vòng lặp mẫu: kết nối DB → claim
→ làm việc → complete/fail. Khi mất DB, worker chờ rồi kết nối lại chứ không
thoát.

| Worker | Đọc | Ghi | Công cụ |
| --- | --- | --- | --- |
| `worker.py` (scoring) | Audio clip (`clips`), bản ghi (`takes`) | `takes.score/scores/analysis/status` | Theo dõi cao độ, DTW; Whisper kiểm tra người học có nói đúng từ (`WORD_CHECK`) |
| `cutter.py` | File tập (`source/…`) | `clip/…wav`, `clip/…mp4`, `clip/…jpg` → `clips.audio_key/video_key/poster_key` | ffmpeg |
| `transcriber.py` | File tập | `transcripts.words` (có thời gian và IPA) | faster-whisper (`WHISPER_MODEL`), CMUdict cho IPA |
| `dubber.py` | Video clip + bản ghi | `dub/…mp4` → `takes.dub_key` | ffmpeg |
| `glosser.py` | — | `glosses` | CMUdict (phát âm), Merriam-Webster (`DICTIONARY_API_KEY`), Claude (`ANTHROPIC_API_KEY`) |

Bốn điểm thành phần (chi tiết ở `scoring/README.md`):

- **Intonation:** khoảng cách trung bình tính bằng bán cung giữa hai đường cao độ.
- **Rhythm:** đường căn chỉnh lệch khỏi đường chéo bao nhiêu, và độ dài hai câu
  giống nhau tới đâu.
- **Stress:** tương quan giữa hai đường độ lớn.
- **Variation:** tỉ lệ giữa hai biên độ cao độ.

Cao độ được tính quanh trung vị giọng của chính mỗi người, nên giọng trầm nhại
giọng cao vẫn được chấm công bằng.

## 10. Lưu trữ file

Hai bucket (tên đặt bằng `S3_CLIPS_BUCKET`, `S3_TAKES_BUCKET`):

| Bucket | Tiền tố khoá | Nội dung | Ai ghi |
| --- | --- | --- | --- |
| `clips` | `source/<uuid>.<ext>` | Bản ghi dài quản trị viên tải lên | API |
| `clips` | `clip/<clip_id>/<uuid>.wav` / `.mp4` / `.jpg` | Âm thanh, video, ảnh bìa của clip | Worker cắt (hoặc API khi tải audio tay) |
| `clips` | `avatar/<user_id>…` | Ảnh đại diện | API |
| `clips` | `banner/<banner_id>/<uuid>.<ext>` | Ảnh banner | API |
| `takes` | `take/<user_id>…` | Bản ghi của người học | API |
| `takes` | `dub/<take_id>/<uuid>.mp4` | Video lồng tiếng | Worker lồng tiếng |

Khoá luôn chứa một uuid mới, nên file không bao giờ bị ghi đè tại chỗ và cache
không bao giờ trả bản cũ.

Hai chế độ lưu trữ:

- **`S3_ENDPOINT` được đặt (MinIO/S3):** API trả về URL ký sẵn, trình duyệt tải
  thẳng từ MinIO. `S3_PUBLIC_ENDPOINT` là địa chỉ mà trình duyệt nhìn thấy.
  MinIO phải cho phép CORS từ `APP_ORIGIN`.
- **`DISK_ROOT` được đặt** (cách production chạy): file nằm trên đĩa, mỗi bucket một thư mục, và API tự
  phục vụ qua `GET /files/{bucket}/*` với chữ ký HMAC (`internal/auth/sign.go`).
  Route này trả đúng `Content-Type` theo đuôi file và hỗ trợ range request, để
  trình duyệt tua được audio/video.

## 11. Xác thực và phân quyền

```mermaid
sequenceDiagram
  participant B as Trình duyệt
  participant A as API
  participant G as Google / Keycloak
  participant D as Postgres
  B->>A: GET /auth/google/start (?from=admin)
  A-->>B: 302 tới Google + cookie PKCE, cookie "from"
  B->>G: Đăng nhập
  G-->>B: 302 /auth/google/callback?code=…
  B->>A: callback + cookie PKCE
  A->>G: Đổi code lấy thông tin email
  A->>D: upsert users (is_admin = ADMIN_EMAILS ∪ admin_granted), chặn nếu suspended
  A->>D: insert sessions (30 ngày)
  A-->>B: Set-Cookie shadowline_session, 302 về /dashboard hoặc /admin/
```

- **Ba cách đăng nhập:** Google (OAuth + PKCE), Keycloak (email + mật khẩu, quên
  mật khẩu gửi thư qua SMTP), và nhà cung cấp giả khi `AUTH_FAKE=1` (chỉ cho
  test, chọn người dùng bằng `?email=`). Mọi cách đều dẫn tới cùng một dòng
  `users` theo email.
- **Phiên:** phiên lưu phía server trong bảng `sessions`. Cookie
  `shadowline_session` là HttpOnly, SameSite=Lax, Secure khi chạy https, và sống 30 ngày. Đăng xuất thì xoá dòng.
- **Quyền admin:** `requireAdmin` kiểm tra `users.is_admin`. Admin là người có
  email trong `ADMIN_EMAILS` **và đã chứng minh sở hữu email đó**, hoặc được cấp
  quyền trong trang quản trị. Tài khoản bị khoá (`suspended_at`) không đăng
  nhập được.
- **Email đã xác minh:** tài khoản được gộp theo email, mà ai cũng đăng ký được
  bất kỳ email nào. Vì vậy:
  - đăng ký một email đã có tài khoản sẽ bị từ chối;
  - tài khoản tự đăng ký bị đánh dấu chưa xác minh;
  - đăng nhập chưa xác minh chỉ vào được tài khoản mà chưa lần đăng nhập đã
    xác minh nào dùng (`users.email_verified_at`).

  `REQUIRE_VERIFIED_EMAIL=1` bắt buộc xác minh qua thư; cần SMTP thật.
- **Giới hạn lượt** (trong bộ nhớ API):
  - 10 lần sai mật khẩu mỗi email trong 15 phút;
  - 30 yêu cầu đăng nhập/đăng ký/quên mật khẩu mỗi client trong 15 phút;
  - 5 tài khoản mới mỗi client mỗi giờ;
  - 3 thư mỗi email mỗi giờ;
  - 60 từ mới mỗi người học mỗi giờ.

  Client được xác định bằng `X-Real-IP` từ nginx, và chỉ tin header này khi
  kết nối đến từ địa chỉ nội bộ.
- **Đăng nhập từ trang quản trị:** cookie `shadowline_login_from` nhớ lần đăng
  nhập bắt đầu từ `/admin`, để sau đăng nhập (thành công hay lỗi) quay về đúng chỗ.

## 12. Các luồng chính

### 12.1 Từ bản ghi dài tới clip trong thư viện

```mermaid
sequenceDiagram
  actor Q as Quản trị viên
  participant A as API
  participant D as Postgres
  participant S as MinIO
  participant T as transcribing
  participant C as cutting
  Q->>A: POST /api/admin/uploads (tên, kích thước)
  A->>D: clip_sources upload_state='uploading'
  Q->>A: PUT /api/admin/uploads/{id}/file (cả file)
  A->>S: source/<uuid>
  A->>D: upload_state='stored' + insert transcribe_jobs (1 transaction)
  T->>D: claim job
  T->>S: tải file tập
  T->>D: transcripts.words (thời gian + IPA), xoá job
  Q->>A: GET …/transcript (studio tự điền lời)
  Q->>A: POST /api/admin/clips (các đoạn start/end, series, xuất bản)
  A->>D: insert clips + cut_jobs
  C->>D: claim job
  C->>S: cắt → clip/…wav, …mp4, …jpg
  C->>D: clips.audio_key/video_key/poster_key, xoá job
```

### 12.2 Người học luyện một câu

```mermaid
sequenceDiagram
  actor L as Người học
  participant A as API
  participant D as Postgres
  participant S as MinIO
  participant W as scoring
  L->>A: GET /api/clips/{id}, /audio, /video
  A-->>L: dữ liệu clip + URL ký sẵn
  L->>S: tải audio/video trực tiếp
  L->>A: POST /api/takes (file ghi âm)
  A->>S: take/<user>/…
  A->>D: takes status='pending' + scoring_jobs (1 transaction)
  A-->>L: take (pending)
  W->>D: claim (chờ tới khi clip có âm thanh)
  W->>S: tải audio clip + bản ghi
  W->>D: score, scores, analysis, status='scored', rồi xoá job
  loop mỗi ~1 giây
    L->>A: GET /api/takes/{id}
  end
  A-->>L: điểm
```

Nếu clip không có âm thanh gốc, bản ghi vẫn được lưu nhưng kết thúc ở trạng
thái không có điểm. Sau 3 lần lỗi, take chuyển `failed` kèm lý do, để màn hình
không quay mãi ở "Đang đo…".

### 12.3 Tra từ

1. Chạm một từ gọi `POST /api/words/{word}`.
2. Nếu `glosses` đã có từ đó, API trả lời ngay. Nếu chưa, API xếp `gloss_jobs`,
   rồi app poll `GET /api/words/{word}`.
3. Worker lấy phát âm từ CMUdict, lấy nghĩa từ Merriam-Webster, và nếu từ điển
   không có thì hỏi Claude, dựa vào câu chứa từ đó để chọn đúng nghĩa.
4. Kết quả được lưu dùng chung cho mọi người, nên mỗi từ chỉ tra một lần.

### 12.4 Lồng tiếng

`POST /api/takes/{id}/dub` xếp một `dub_jobs`. Worker ghép bản ghi của người học
lên video clip thành `dub/…mp4`, rồi ghi `takes.dub_key`. Trong lúc đó app poll
`GET /api/takes/{id}/dub`. Màn hình Xem lồng tiếng tự phát video tắt tiếng cùng
giọng người học ngay trong trình duyệt; file mp4 chỉ để tải về.

### 12.5 Gia sư

1. `POST /api/tutor/chat` kiểm tra giới hạn lượt, đếm trong `tutor_questions`:
   - 30 câu mỗi 10 phút;
   - `TUTOR_DAILY_PER_LEARNER` câu mỗi người mỗi ngày;
   - `TUTOR_DAILY_TOTAL` câu cho cả hệ thống mỗi ngày.
2. API ghi một dòng `asked`, rồi gọi endpoint tương thích OpenAI (`TUTOR_API_URL`,
   mặc định là 9router, model `TUTOR_MODEL`). Prompt kèm lời thoại thật của clip
   đang luyện.
3. Câu trả lời được stream về trình duyệt.
4. Khi xong, dòng được cập nhật `answered` / `stopped` / `failed` kèm số token.
   Trang quản trị đọc các dòng này ở `GET /api/admin/tutor/usage`.
5. Trình duyệt chỉ gửi câu hỏi mới kèm `conversationId`. Server tự đọc lịch sử
   từ `tutor_messages`, tối đa 20 lượt và 12.000 ký tự, nên trình duyệt không
   bịa được "tutor đã nói gì". Mảnh trả lời đầu tiên kèm id cuộc trò chuyện.
   Câu hỏi và câu trả lời được lưu khi trả lời xong (hoặc dừng giữa chừng mà đã
   có chữ); hỏi lỗi thì không lưu gì.
6. Thanh chat có danh sách lịch sử:
   - `GET /api/tutor/conversations`, `GET /api/tutor/conversations/{id}`,
     `DELETE …/{id}`;
   - chỉ chủ sở hữu thấy, người khác nhận 404;
   - có trong "Tải dữ liệu của tôi", và bị xoá theo khi xoá tài khoản.

7. Nói chuyện bằng giọng, hoàn toàn trong trình duyệt (Web Speech API, không
   tốn gì thêm và không gửi âm thanh lên server):
   - nút micro nghe một câu hỏi (`useListener`, `en-US` hoặc `vi-VN` theo nút
     chọn "Tiếng Anh / Tiếng Việt", lưu ở `localStorage`
     `shadowline.tutorVoiceLang`), rồi gửi chữ nghe được kèm `voice: true`;
   - với `voice: true`, server thêm `tutor.Spoken` vào cuối system prompt: trả
     lời 1–3 câu ngắn như nói chuyện, không Markdown hay IPA, tiếng Anh thì hỏi
     lại một câu để cuộc trò chuyện tiếp tục, tiếng Việt thì để tiếng Anh trong
     ngoặc kép;
   - app đọc câu trả lời theo từng câu ngay khi đang stream (`ReplySpeaker` trong
     `lib/speak.ts`): câu có tiếng Việt đọc bằng giọng `vi-VN`, phần trong ngoặc
     kép và câu tiếng Anh đọc bằng giọng `en-US`;
   - "Trò chuyện bằng giọng nói" nghe lại sau mỗi câu trả lời, như một cuộc gọi;
     im lặng một lượt thì kết thúc;
   - câu trả lời nào cũng có nút "Nghe câu trả lời". Firefox không có nhận dạng
     giọng nói nên không hiện micro, nhưng vẫn đọc được câu trả lời.
8. Giọng đọc tự nhiên trên cloud (tuỳ chọn, `TUTOR_VOICE_API_KEY`):
   - `POST /api/tutor/speech {text}` gửi một đoạn (≤ 800 ký tự) tới endpoint
     `/audio/speech` kiểu OpenAI (`internal/tutor/voice.go`, mặc định OpenAI
     `gpt-4o-mini-tts`, giọng `coral`, kèm hướng dẫn "gia sư thân thiện, tiếng
     Việt giọng Việt, tiếng Anh giọng Mỹ") và trả về MP3. Key chỉ nằm ở server;
   - tính tiền theo ký tự nên mỗi đoạn được đếm trước khi gửi
     (`store.SpeakTutor`, bảng `tutor_speech`, khoá dòng user như `AskTutor`):
     `TUTOR_VOICE_DAILY_CHARS_PER_LEARNER` (30 000) và
     `TUTOR_VOICE_DAILY_CHARS_TOTAL` (1 000 000) trong 24 giờ; đoạn nào đọc lỗi
     thì được trả lại hạn mức;
   - `GET /api/tutor` có `voice: true` khi bật. `ReplySpeaker` lúc đó gửi câu
     trả lời theo từng nhóm câu (đoạn đầu ngay khi stream được câu đầu), tải
     trước và phát lần lượt qua một `<audio>` duy nhất (được "mở khoá" từ cú
     chạm, cho iPhone), nhớ âm thanh đã đọc để "Nghe câu trả lời" không trả tiền
     hai lần;
   - server từ chối (hết hạn mức, nhà cung cấp lỗi, không bật) thì đoạn đó và
     phần còn lại đọc bằng giọng của trình duyệt như mục 7 — người học không mất
     gì ngoài giọng hay hơn;
   - trang Gia sư trong console có cột "Ký tự đọc bằng giọng" theo ngày.

Nếu `TUTOR_API_KEY` rỗng, `GET /api/tutor` báo tắt và app ẩn khung chat.

### 12.6 Phiên bản và heartbeat

1. Mỗi worker ghi `worker_heartbeats` 10 giây một lần, kèm phiên bản code.
2. API trả phiên bản của chính nó cùng tình trạng các worker qua
   `GET /api/admin/services`.
3. Trang quản trị so phiên bản của mình, của API và của từng worker. Thành phần
   nào khác API hoặc không chạy thì được đánh dấu. Đây là cách phát hiện một
   phần còn chạy code cũ sau khi `git pull`.

Phiên bản lấy theo thứ tự:
1. `SHADOWLINE_VERSION`;
2. commit git (7 ký tự, thêm `-dirty` nếu có sửa đổi chưa commit);
3. `unknown`.

### 12.7 Arena (đấu chữ)

Server giữ toàn bộ trạng thái và quyết định mọi kết quả; trình duyệt chỉ vẽ.

1. **Xu** là đồng tiền duy nhất (`wallets`, sổ `coin_events`). Mỗi điểm luyện
   tập trả 1 xu, cộng trong cùng transaction với `LogActivity`; đạt mục tiêu
   ngày (+20), huy hiệu tuần (100/60/40) và thành tích (20/50/100/200) cũng trả
   xu, cho mọi người học, không cần đã mở Arena.
2. **Võ sĩ** (`fighters`) tạo một lần, với tên và một trong hai nhân vật miễn
   phí (`beggar`, `street_kid`); cả hai được tặng sẵn. Đổi tên miễn phí.
3. **Nhân vật**: 24 người, danh mục nằm trong code
   (`internal/arena/characters.go`, luật ở `catalog.go`): 4 bậc × 6, mỗi người
   một vũ khí, một tuyệt chiêu và giá. Mỗi bậc có đủ 6 loại tuyệt chiêu (chí
   mạng, liên hoàn, hút máu, hồi máu, choáng, tập trung). Mua là một
   transaction: khoá theo người học, thêm `fighter_characters` rồi trừ xu;
   nhân vật đã mua giữ mãi và đổi qua lại tự do. Chỉ số võ sĩ = chỉ số theo cấp
   + phần cộng của bậc nhân vật đang dùng.
4. **Hình**: mỗi nhân vật là một hình vẽ nguyên con
   (`/arena/characters/{id}.sheet.png`, 7 hàng, hàng cuối là tuyệt chiêu), khai
   báo trong `/arena/manifest.json` (xem `docs/arena-sprites.md`); chưa có hình
   thì `FighterSprite` vẽ tạm bằng SVG theo màu và kiểu vũ khí của nhân vật.
5. **Đấu chữ (PvE)**: tháp 15 tầng (`internal/arena/tower.go`), mỗi tầng một võ
   trong 24 nhân vật, cứ 5 tầng một trùm. Luật nằm trong
   `internal/arena/duel.go` (thuần, có test):
   - thời gian trả lời = `time` của võ sĩ (10 + bậc nhân vật) trừ của đối thủ, tối thiểu 5 giây;
   - đúng trong 40% thời gian đầu là đòn nặng, đúng sau đó là đòn nhẹ; sai hoặc
     trễ (quá hạn + 1,5 giây) thì bị đánh;
   - đúng tăng nộ, đủ 100 thì tung tuyệt chiêu của nhân vật; bậc càng cao tuyệt
     chiêu càng mạnh (+10% mỗi bậc). Choáng làm đòn kế tiếp của đối thủ vô hại,
     tập trung thêm 4 giây cho 3 câu kế tiếp (`duels.shield`, `focus`);
   - cứ vài lượt đối thủ báo đòn mạnh: một câu nghe nhanh, đúng thì đỡ được;
   - năng lượng: tối đa 5, hồi 1 mỗi giờ, cứ 10 điểm luyện tập trong ngày được 1;
     mỗi trận tốn 1;
   - thắng: xu của tầng (gấp đôi lần đầu, mở tầng tiếp), EXP;
     thua: không mất gì thêm.
6. **Đấu với bóng (PvP bất đồng bộ)**: "bóng" là võ sĩ của người học khác, mạnh
   đúng theo cấp và nhân vật của họ (`arena.Shadow`), do máy điều khiển, nên không cần
   hai người cùng online. Mỗi lần mời ba đối thủ có điểm xếp hạng gần nhất (bỏ qua
   người đã đấu trong 24 giờ), thiếu thì bù bằng bot luyện tập lấy từ tháp. Kết
   quả đổi điểm của người tấn công theo Elo (K = 32, thấp nhất 100); người bị
   đấu không bị trừ vì họ không chơi. Thắng được xu, EXP và điểm tuần; bảng Đấu
   trường tuần chốt như bảng luyện tập tuần (khi đọc bảng và trong mỗi vòng
   notifier), top 3 nhận 150/90/60 xu. Mỗi trận giữ bản chụp đối thủ lúc vào
   trận (`duels.opponent`), nên họ đổi nhân vật giữa trận cũng không ảnh hưởng.
7. **Câu hỏi** (`internal/arena/questions.go`: nghĩa, nghe, xếp chữ, IPA, điền
   từ vào câu) chỉ lấy từ **bộ từ chuẩn** (`wordbank`, ~3.000 từ, xem
   `docs/wordbank.md`): nghĩa là nghĩa tiếng Việt ngắn của bộ từ, câu điền từ là
   câu ví dụ kèm bản dịch làm gợi ý. Từ của chính người học có trong bộ từ được
   hỏi trước (đến hạn ôn trước), thiếu thì lấy ngẫu nhiên theo trình độ của tầng:
   tầng 1–5 A1, 6–10 A2–B1, 11–15 B1–B2, 16–25 B2, 26–30 B1–B2; đấu với bóng theo điểm: dưới 1100 A1–A2,
   dưới 1300 A2–B1, còn lại B1–B2. Mỗi câu cập nhật lịch ôn của từ như khi ôn
   thẻ. Mỗi câu trả lời kèm số lượt, nên bấm hai lần chỉ tính một.

## 13. Cấu hình

Mẫu đầy đủ, có chú thích: [`server/.env.example`](../server/.env.example).
File `.env` không nằm trong git.

**API** (`internal/config`, kiểm tra ngay khi khởi động)

| Biến | Ý nghĩa |
| --- | --- |
| `ADDR` | Địa chỉ lắng nghe (`:8080`) |
| `DATABASE_URL` | Chuỗi kết nối Postgres |
| `SESSION_SECRET` | Khoá ký phiên / HMAC, ít nhất 32 byte ngẫu nhiên |
| `APP_ORIGIN` | Origin của web app: CORS và chuyển hướng sau đăng nhập |
| `ADMIN_EMAILS` | Danh sách email admin, cách nhau bằng dấu phẩy |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `OAUTH_REDIRECT_URL` | Google OAuth |
| `KEYCLOAK_URL`, `KEYCLOAK_PUBLIC_URL`, `KEYCLOAK_REALM`, `KEYCLOAK_CLIENT_ID`, `KEYCLOAK_CLIENT_SECRET`, `KEYCLOAK_REDIRECT_URL`, `KEYCLOAK_ADMIN`, `KEYCLOAK_ADMIN_PASSWORD` | Keycloak. Để trống thì tắt đăng nhập bằng mật khẩu |
| `S3_ENDPOINT`, `S3_PUBLIC_ENDPOINT`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_REGION`, `S3_USE_SSL`, `S3_CLIPS_BUCKET`, `S3_TAKES_BUCKET` | MinIO/S3 |
| `DISK_ROOT` | Thay cho S3: lưu file trên đĩa |
| `TUTOR_API_URL`, `TUTOR_API_KEY`, `TUTOR_MODEL` | Gia sư. Để trống khoá thì tắt |
| `AUTH_FAKE` | `1` = nhà cung cấp đăng nhập giả + route `/test/*`. **Chỉ dùng cho test** |
| `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_SERVICE_NAME` | OpenTelemetry |
| `SHADOWLINE_VERSION` | Phiên bản gắn khi build image |

**Worker**

| Biến | Ý nghĩa |
| --- | --- |
| `DATABASE_URL`, `DISK_ROOT` / các biến `S3_*` | Như API |
| `WHISPER_MODEL`, `WHISPER_COMPUTE_TYPE` | Model Whisper cho chép lời và kiểm tra từ |
| `WORD_CHECK` | Bật/tắt kiểm tra "có nói đúng từ" khi chấm |
| `DICTIONARY_API_KEY` | Merriam-Webster Learner's |
| `ANTHROPIC_API_KEY`, `GLOSS_MODEL` | Claude cho những từ từ điển không có |
| `LOG_LEVEL`, `OTEL_*`, `SHADOWLINE_VERSION` | Log, telemetry, phiên bản |

**Frontend:** `VITE_API_URL` (để trống khi app và API chung host). Khi chạy dev:
`ADMIN_API_URL`, `APP_URL`, `ADMIN_PORT`.

## 14. Triển khai, vận hành, kiểm thử

### Triển khai trên VPS

```mermaid
flowchart LR
  GH["GitHub push / PR merge"] -- webhook --> J["Jenkins<br/>(ops/jenkins)"]
  J --> T1["Test app<br/>app: lint · vitest · build<br/>app-admin: lint · typecheck · vitest · build"]
  J --> T2["Test server and workers<br/>go vet · go test (Postgres tạm) · pytest"]
  T1 & T2 --> DEP["Deploy (main / tag v*)<br/>rsync → build 3 image → push OCIR<br/>tag = commit"]
  DEP --> REG[("Oracle Container Registry<br/>api · workers · web")]
  REG --> VPS["VPS: IMAGE_TAG trong .env<br/>compose pull → up -d"]
```

1. **Pipeline** ([`Jenkinsfile`](../Jenkinsfile)) gồm Checkout, Test app, Test
   server and workers (mọi test Go và `pytest`, với một Postgres tạm), rồi
   Deploy. CI **chưa** chạy e2e Playwright; e2e chạy khi phát triển (xem bảng
   Kiểm thử bên dưới).
2. Bước Deploy chỉ chạy trên `main`/`master` hoặc tag `v*`. Nó rsync workspace vào
   thư mục triển khai, giữ nguyên `server/.env`, build 3 image (`api`, `workers`,
   `web`) gắn tag là commit, push lên Oracle Container Registry (`REGISTRY`), ghi
   `IMAGE_TAG` vào `.env`, rồi `docker compose pull` và `up -d --no-build`.
   Rollback là đặt lại `IMAGE_TAG` cũ rồi `up -d`. Trên server, `.env` đặt `COMPOSE_FILE=docker-compose.yml:docker-compose.prod.yml`:
   file prod chỉ mở cổng trên 127.0.0.1, đưa API sang 8090, lưu file trên volume
   `blobs` (`DISK_ROOT`) thay cho MinIO, chạy Keycloak ở chế độ production và bỏ
   Mailhog. Chi tiết: [`docs/deploy-prod.md`](deploy-prod.md) và
   [`docs/ops-jenkins.md`](ops-jenkins.md).
3. **nginx trên host** lo TLS (file mẫu: `ops/nginx/vhost.example.conf`). Nó
   chuyển `/api/`, `/auth/`, `/files/`, `/healthz` sang API (8090 ở prod, 8080
   khi chạy local), còn lại sang container `web` (8088). Trong container, nginx
   phục vụ `index.html` của từng SPA (`ops/nginx/app.conf`). File mẫu còn có
   vhost cho Keycloak (`auth.`, trang `/admin/` bị chặn), Jenkins và Grafana.
4. **Quan sát:** các service gửi trace, log và metric qua OpenTelemetry tới
   Grafana Alloy, rồi tới Tempo, Loki, Prometheus và Grafana. Chi tiết:
   [`docs/ops-observability.md`](ops-observability.md).
5. **Sao lưu:** volume `pgdata` (Postgres, gồm cả dữ liệu Keycloak) và volume
   chứa file (`blobs` ở prod, `miniodata` khi dùng MinIO). Hai volume này là toàn
   bộ trạng thái của hệ thống. `ops/backup/backup.sh` chạy mỗi đêm (cron): dump cả hai database, giữ 2 bản nén
   toàn bộ file trên máy, và đẩy ra object storage (OCI, qua rclone) bản dump
   database cùng một bản mirror file — mỗi đêm chỉ tải file mới; file bị xoá trên
   app nằm trong `deleted/` 7 ngày rồi mất hẳn. Chi tiết:
   [`docs/deploy-prod.md`](deploy-prod.md#5-backups).

### Chạy local

```bash
cd server && cp .env.example .env    # điền SESSION_SECRET, Google OAuth…
docker compose up                    # postgres, minio, keycloak, api, 5 worker
cd ../app && yarn && yarn dev        # :5173
cd ../app-admin && npm i && npm run dev   # :5174, vào qua :5173/admin/
```

### Kiểm thử

| Tầng | Công cụ | Ở đâu |
| --- | --- | --- |
| API | `go test ./...` (dùng Postgres thật qua `TEST_DATABASE_URL`) | `server/internal/**/*_test.go` |
| Worker | `pytest` (lưu trữ bằng thư mục, fixture âm thanh) | `scoring/tests/` |
| Frontend | vitest + oxlint + `tsc` | `app/test/`, `app-admin/test/` |
| Đầu-cuối | Playwright chạy cả hệ thống thật, với đăng nhập giả và micro giả; hai project `app` và `console` | `app/e2e/` |

Mọi test e2e mặc định đăng nhập như một trình duyệt đã xem hướng dẫn tương tác.
Riêng `tour.spec.ts` mở tour.

## 15. Đọc thêm

| Tài liệu | Nội dung |
| --- | --- |
| [`server/README.md`](../server/README.md) | Google OAuth, Keycloak, thư viện dạng cây, tải lên, gia sư, bản chép lời, tra từ, lý do hàng đợi là bảng, phục vụ audio, hạn giờ |
| [`scoring/README.md`](../scoring/README.md) | Cách chấm, khớp kết quả với bản chạy trên trình duyệt, giới hạn khi có tiếng ồn, mở rộng quy mô |
| [`app/README.md`](../app/README.md) | Màn hình, menu, ôn thẻ, gia sư, ngôn ngữ, test |
| [`app-admin/README.md`](../app-admin/README.md) | Vì sao là app riêng dưới `/admin/`, studio cắt, lịch sử tải lên |
| [`docs/ops-jenkins.md`](ops-jenkins.md) | Dựng Jenkins và CI/CD trên VPS |
| [`docs/ops-observability.md`](ops-observability.md) | Dựng Grafana LGTM |
