# Blog Shadowline

Blog là các bài học tiếng Anh đặt trên trang công khai, nhằm đưa người đọc từ Google
về Shadowline:

- Bản tiếng Việt: `https://shadowline-english.com/blog/`.
- Bản tiếng Anh: `https://shadowline-english.com/blog/en/`.

Bài được viết trong Console, ở mục **Bài viết**. Đây là PR 1: viết tay. Agent tự
viết bài (thu thập câu hỏi từ Reddit, Stack Exchange, Search Console rồi đăng theo
lịch) sẽ dùng chính các bảng và trang này.

## Vì sao trang do API dựng, không phải app

- App (`app.…`) là ứng dụng một trang và phải đăng nhập, nên Google gần như
  không đọc được nội dung.
- Trang chủ là HTML tĩnh trong `landing/`, nhưng bài viết thì có thể được thêm
  bất cứ lúc nào.
- Vì vậy Go API dựng từng trang thành **HTML thuần** bằng `html/template`, không
  cần JavaScript. nginx của tên miền chính chuyển `/blog` sang API.

Mã nằm ở:

| Phần | File |
| --- | --- |
| Hiển thị | `server/internal/blog` (`templates/*.html`) |
| Lưu trữ | `server/internal/store/articles.go` |
| Đường dẫn | `server/internal/api/blog.go` |

## Các địa chỉ

| Địa chỉ | Nội dung |
| --- | --- |
| `/blog/` và `/blog/en/` | Danh sách bài, mới nhất trước, 20 bài một trang (`?page=2`) |
| `/blog/<slug>` và `/blog/en/<slug>` | Một bài. Bản Việt và bản Anh liên kết với nhau. |
| `/blog/sitemap.xml` | Mọi bài đã đăng, có `lastmod` và cặp ngôn ngữ (`hreflang`) |
| `/blog/rss.xml` và `/blog/en/rss.xml` | RSS cho từng ngôn ngữ |

Một bài **đã gỡ** trả về **410**, để Google xóa nó khỏi kết quả. Địa chỉ không có
bài trả về **404**. Bản nháp không bao giờ hiện ra ngoài.

## Mỗi bài có gì cho Google

- **Thẻ trong `<head>`:** `<title>`, mô tả, liên kết gốc (canonical), `hreflang`
  vi/en/x-default khi bài có bản dịch đã đăng, và Open Graph.
- **JSON-LD:** `Article`, `BreadcrumbList`, thêm `FAQPage` khi bài có phần câu hỏi.
- **Nội dung trang:** tác giả "Đội ngũ Shadowline", ngày đăng, và khung mời
  luyện trong app.
- **Phát âm:** câu tiếng Anh viết trong `dấu backtick` có nút 🔊 đọc bằng giọng
  của trình duyệt.

## Viết bài trong Console

- **Markdown:**
  - Dùng `##` cho đề mục. Tiêu đề bài là `h1` duy nhất; lỡ viết `#` trong
    nội dung thì nó tự thành `##`.
  - Có bảng, danh sách và trích dẫn.
  - HTML viết tay bị bỏ qua, vì lý do an toàn.
- **Liên kết:**
  - Liên kết ra trang khác tự có `rel="nofollow noopener noreferrer"` và mở tab mới.
  - Liên kết trong trang (`/blog/...`) và tới app thì để nguyên.
- **Đường dẫn:**
  - Để trống thì tự tạo từ tiêu đề, bỏ dấu tiếng Việt:
    "Phân biệt since và for" thành `phan-biet-since-va-for`.
  - Hai bài cùng ngôn ngữ không được trùng đường dẫn.
- **Mô tả:** khoảng 120–160 ký tự, tối đa 200. Đây là dòng Google hiện dưới
  tiêu đề. Bài chưa có mô tả thì không đăng được.
- **Bản dịch:** "Thêm bản tiếng Anh" (hoặc bản tiếng Việt) tạo bài cùng cặp. Mỗi
  ngôn ngữ chỉ có một bản.
- **Đăng lại:** bài đăng lại sau khi gỡ giữ nguyên ngày đăng đầu tiên. Ngày
  "cập nhật" lấy theo lần sửa gần nhất.

## Việc làm một lần trên máy chủ

Bài viết do API dựng, nhưng người đọc và Google mở nó qua tên miền chính. Tới khi
nginx của tên miền chính chuyển `/blog` sang API, `https://shadowline-english.com/blog/`
trả về 404 và bài đăng trong Console không ai thấy. Trang **Bài viết** trong
Console tự kiểm tra việc này: nó báo "Blog công khai đang chạy" khi đã được, và
"Chưa mở được" kèm mã lỗi khi chưa.

### 1. Thêm `location /blog` vào nginx

1. Mở file cấu hình của tên miền chính, thường là
   `/etc/nginx/sites-available/shadowline-english.com` (hoặc
   `/etc/nginx/conf.d/…`). Tìm khối `server` có `server_name shadowline-english.com`
   và `listen 443 ssl`, là khối phục vụ thư mục `landing/`.
2. Dán khối này vào trong khối `server` đó, **trước** dấu `}` đóng, cạnh các
   `location` đã có (bản đầy đủ ở `ops/nginx/vhost.example.conf`):

   ```nginx
   location /blog {
       proxy_pass         http://127.0.0.1:8090;
       proxy_http_version 1.1;
       proxy_set_header   Host              $host;
       proxy_set_header   X-Real-IP         $remote_addr;
       proxy_set_header   X-Forwarded-For   $proxy_add_x_forwarded_for;
       proxy_set_header   X-Forwarded-Proto $scheme;
       proxy_intercept_errors off;
   }
   ```

   `8090` là cổng API mà khối của `app.shadowline-english.com` đang
   `proxy_pass` tới; dùng đúng cổng đó nếu máy chủ của bạn khác.
3. Kiểm tra cú pháp rồi tải lại:

   ```sh
   sudo nginx -t && sudo systemctl reload nginx
   ```

### 2. Kiểm tra

```sh
curl -sI https://shadowline-english.com/blog/ | head -1
curl -s https://shadowline-english.com/blog/sitemap.xml | head -3
```

- `HTTP/2 200` và sitemap bắt đầu bằng `<?xml … <urlset`: xong.
- `404`: nginx chưa có khối trên, hoặc dán nhầm vào khối `server` khác (ví dụ
  khối cổng 80 chỉ chuyển hướng sang https). Xem lại bước 1.
- `502 Bad Gateway`: nginx đã chuyển nhưng API không trả lời ở cổng đó. Kiểm
  tra `docker compose ps` và cổng trong `proxy_pass`.

Sau đó mở Console → Bài viết: dòng trên cùng phải là "Blog công khai đang chạy".

### 3. Còn lại

1. **`server/.env`:** `SITE_ORIGIN=https://shadowline-english.com`. Đây là giá trị
   mặc định, chỉ cần đặt khi tên miền khác.
2. **`robots.txt`:** file trong `landing/` đã có dòng
   `Sitemap: https://shadowline-english.com/blog/sitemap.xml`.
3. **Google Search Console:** gửi `https://shadowline-english.com/blog/sitemap.xml`
   một lần rồi theo dõi số lần hiển thị và lượt nhấp. Từ đó máy chủ tự gửi lại mỗi
   khi blog đổi (xem mục Lập chỉ mục).

## Lập chỉ mục (mục Lập chỉ mục trong Console)

Mỗi khi một bài được **đăng, sửa hay gỡ** (trong Console hay do agent viết), dịch vụ
`writer` báo cho công cụ tìm kiếm trong vòng **5 phút**:

| Kênh | Làm gì | Cần gì |
| --- | --- | --- |
| **Google Search Console** | Gửi lại `/blog/sitemap.xml` cho property, để Google đọc sớm | `GSC_CREDENTIALS_FILE`, `GSC_SITE` (như mục Nguồn câu hỏi), và service account là **Chủ sở hữu (Owner)** của property |
| **IndexNow** (Bing, Yandex, Naver, Seznam…) | Báo ngay từng địa chỉ thêm, sửa hay gỡ | Không cần tài khoản. Bật sẵn; tắt bằng `INDEXNOW=off` |
| **Trạng thái trên Google** | Hỏi URL Inspection API từng bài đã được lập chỉ mục chưa, mỗi bài 3 ngày một lần, tối đa 20 bài mỗi lượt | Như Google Search Console (Owner hoặc Full user); hạn mức 2.000 lượt/ngày |

Google **không có API "Yêu cầu lập chỉ mục"** cho bài blog (Indexing API chỉ dành
cho tin tuyển dụng và livestream), nên máy chủ không dùng nó. Với một bài mãi chưa
được lập chỉ mục, trang Lập chỉ mục có nút **Mở trong Search Console**: bấm
"Yêu cầu lập chỉ mục" ở đó bằng tay.

### Việc làm một lần

1. **File khoá IndexNow:** sau khi deploy, mở
   `https://shadowline-english.com/blog/indexnow.txt`: phải thấy một dãy 32 ký tự.
   Khoá được tạo một lần và lưu trong cơ sở dữ liệu; nginx đã chuyển `/blog/` về
   API nên không cần sửa gì thêm.
2. **Quyền Owner cho service account:** Search Console → Cài đặt → Người dùng và
   quyền → Thêm người dùng: email `…@….iam.gserviceaccount.com` trong file khoá,
   quyền **Chủ sở hữu**. Chỉ quyền Full user thì gửi sitemap sẽ bị từ chối (trang
   Lập chỉ mục hiện lỗi 403), nhưng vẫn xem được trạng thái.
3. **Không bắt buộc:** thêm site vào **Bing Webmaster Tools** (có thể nhập từ Google
   Search Console) để xem số liệu của Bing. IndexNow chạy được mà không cần bước này.

### Trang Lập chỉ mục trong Console

- Ba thẻ kênh: đã bật chưa, lần chạy gần nhất, lỗi nếu có (kèm cách cấu hình).
- **Báo thay đổi ngay** (không chờ 5 phút) và **Gửi lại tất cả**.
- Danh sách địa chỉ blog: đã báo lúc nào, Google nói gì (Đã lập chỉ mục / Google
  biết, chưa lập chỉ mục / Chưa kiểm tra / Đã gỡ), lần Google ghé gần nhất, nút
  **Kiểm tra lại** và **Mở trong Search Console**.

Một kênh lỗi thì các địa chỉ vẫn ở trạng thái chờ và được gửi lại ở lượt sau.
Bài đổi tiêu đề thì đổi địa chỉ: địa chỉ cũ được báo là đã gỡ.

## Người đọc tìm thấy blog ở đâu

- **Trang chủ:** link "Blog" trên thanh menu (mở blog theo ngôn ngữ đang xem), và
  hai link "Blog tiếng Việt" / "Blog tiếng Anh" ở chân trang.
- **Trong app:** mục **Blog** ở menu bên trái (trên điện thoại: Hồ sơ → Đọc blog).
  App đọc bài qua `GET /api/blog` và `GET /api/blog/{lang}/{slug}`, cùng nội dung
  và cùng cách dựng Markdown với trang công khai, nên không phụ thuộc vào nginx.
  Mỗi ví dụ tiếng Anh viết trong dấu `` ` `` có nút 🔊 để nghe.

## Nguồn câu hỏi (mục Câu hỏi trong Console)

Agent viết bài, và cả bạn, chọn đề tài từ những câu người học **thật sự hỏi**:

- Dịch vụ `writer` thu thập mỗi ngày một lần.
- Câu hỏi được lọc bỏ loại "xin tài liệu", "tìm bạn học", quảng cáo, nội dung thô tục.
- Các câu hỏi cùng ý được **gom thành một đề tài**. Ví dụ "since vs for",
  "difference between since and for" và "phân biệt since và for" là một đề tài.
- Đề tài được **xếp hạng** theo lượt vote, bình luận và lượt tìm kiếm. Điểm giảm
  một nửa sau mỗi 30 ngày, và đề tài được hỏi nhiều lần thì được cộng thêm.

Hệ thống chỉ lưu **nội dung câu hỏi và các con số**, không lưu tên người hỏi.
Nội dung câu hỏi cũng **không bao giờ được đăng**: bài viết là câu trả lời tự viết.

| Nguồn | Cách lấy | Cần đặt trong `server/.env` |
| --- | --- | --- |
| **Stack Exchange** (English Language Learners) | API công khai | Không cần gì. `STACKEXCHANGE_KEY` chỉ để tăng hạn mức. |
| **Reddit** (r/EnglishLearning, r/grammar, r/ENGLISH) | API chính thức, đăng nhập bằng app, chỉ đọc tiêu đề và số liệu | `REDDIT_CLIENT_ID`, `REDDIT_CLIENT_SECRET`, `REDDIT_USERNAME` (tùy chọn: `REDDIT_SUBREDDITS`) |
| **Google Search Console** | API chính thức: những từ khóa người ta gõ rồi thấy trang của bạn | `GSC_CREDENTIALS_FILE=/run/secrets/gsc.json`, `GSC_SITE` |
| **Facebook** | Không có API đọc group, và tự cào vi phạm điều khoản | Dán tay trong Console (mỗi dòng một câu) |

**Tạo app Reddit:**
1. Vào https://www.reddit.com/prefs/apps, chọn "create another app…", loại **script**.
2. Ô redirect uri điền tùy ý, ví dụ `http://localhost`.
3. Client id là chuỗi ngay dưới tên app; secret là dòng "secret".

Lưu ý điều khoản API của Reddit: lượng gọi ở đây rất nhỏ (vài lần mỗi ngày). Tuy
vậy, dùng cho mục đích thương mại có thể cần thỏa thuận riêng với Reddit. Thấy
không chắc thì để trống, các nguồn khác vẫn chạy.

**Nối Google Search Console:**
1. Trên Google Cloud, tạo **service account** và một khóa JSON cho nó.
2. Bật **Search Console API** cho project đó.
3. Trong Search Console, vào Cài đặt → Người dùng và quyền, thêm email của service
   account với quyền **Bị hạn chế** (chỉ đọc).
4. Trên máy chủ, lưu khóa vào `server/secrets/gsc.json`. Thư mục này được gắn vào
   `/run/secrets`, chỉ đọc, và đã nằm trong `.gitignore`.
5. Đặt hai biến:
   - `GSC_CREDENTIALS_FILE=/run/secrets/gsc.json`;
   - `GSC_SITE=sc-domain:shadowline-english.com`. Nếu property là dạng tiền tố
     URL thì dùng `https://shadowline-english.com/`.
6. Chạy `docker compose up -d api writer`.

Đừng gửi các khóa này vào chat hay commit vào repo.

**Trong Console:**
- Mỗi nguồn hiện trạng thái: chưa cấu hình, lần chạy gần nhất, hoặc lỗi.
- **Thu thập ngay** chạy một lượt ngay lập tức.
- Ô **Dán câu hỏi** để thêm câu hỏi bằng tay.
- Mỗi đề tài có các nút **Ghim** (lên đầu), **Bỏ**, và **Viết bài**. "Viết bài" mở
  bài mới với từ khóa điền sẵn; khi bài được lưu, đề tài chuyển sang "Đã viết".
- Đề tài đã có bài đăng gần giống thì hiện nhãn "Đã có bài".

## Agent viết bài (mục Agent viết bài trong Console)

Agent chạy trong dịch vụ `writer` và dùng kết nối AI của gia sư (`TUTOR_API_KEY`,
`TUTOR_MODEL`). Có thể đặt `WRITER_MODEL` để agent dùng một model khác.

**Mặc định tắt.** Khi bật, agent viết theo lịch: số bài mỗi tuần (1–3), ngày nào,
mấy giờ (giờ Việt Nam). Mặc định là 2 bài mỗi tuần, thứ Ba và thứ Sáu, lúc 8:00.

**Mỗi lượt viết:**
1. **Chọn đề tài.**
   - Lấy đề tài **đã ghim** trước, sau đó đến đề tài **mới** có điểm cao nhất ở
     mục Câu hỏi.
   - Bỏ qua đề tài đã có bài đăng gần giống, và đề tài viết hỏng trong 30 ngày qua.
   - Không còn đề tài nào thì agent lấy trong danh sách chủ đề luôn có người hỏi
     (`server/internal/writer/topics.go`). Mỗi chủ đề chỉ viết một lần.
2. **Viết bài tiếng Việt.**
   - Bài trả lời đúng điều người học thắc mắc, không trích nguyên văn câu hỏi.
   - Có câu ví dụ tiếng Anh kèm IPA, phần lỗi hay gặp, bài tập kèm đáp án, và
     phần câu hỏi thường gặp.
3. **Kiểm tra theo quy tắc.**
   - Độ dài 500–3000 chữ, ít nhất 3 đề mục, ít nhất 3 câu ví dụ, có mô tả và câu
     hỏi thường gặp.
   - Không hứa hẹn kiểu "giỏi trong N ngày", không nhắc tới sản phẩm khác, không mã
     giảm giá hay liên kết tiếp thị, không HTML, không để lộ là AI viết.
   - Liên kết chỉ được trỏ tới bài đã đăng hoặc từ điển (Cambridge, Oxford…).
4. **Đọc lại lần hai.** Model đóng vai giáo viên soát lỗi: ví dụ và IPA có đúng
   không, có bịa số liệu không, ngôn ngữ có nhất quán không.
   - Có lỗi thì agent **viết lại một lần**.
5. **Viết bản tiếng Anh** cho người đọc tiếng Anh. Bản này cũng qua đủ bước 3 và 4.
6. **Đăng.**
   - Hai bản chỉ được đăng cùng lúc khi **cả hai qua mọi bước kiểm tra** và
     "Tự đăng" đang bật.
   - Nếu không, cả hai được **giữ làm nháp** kèm danh sách lỗi cần sửa, để bạn
     xem trong Bài viết.
   - Đề tài chuyển sang "Đã viết".

**Giới hạn:**
- Mỗi khung giờ chỉ viết một lần; khung nào hỏng thì thử lại tối đa 3 lần.
- Không đăng quá số bài mỗi tuần.
- Token mỗi ngày bị chặn ở `WRITER_DAILY_TOKENS` (mặc định 150.000, khoảng 5–10 bài).

**Viết ngay một bài:** chạy một lượt ngay lập tức để thử. Lượt này vẫn qua đủ các
bước kiểm tra, vẫn tính vào giới hạn token, và không đăng quá số bài của tuần.

## Nguyên tắc nội dung

Áp dụng cho cả bài viết tay lẫn bài do agent viết sau này:

- **Giá trị thật cho người đọc:** ví dụ đúng, có IPA, nghĩa, lỗi hay gặp và
  bài tập. Không viết bài chỉ để nhồi từ khóa.
- **Đăng đều, không đăng ồ ạt:** khoảng 2–3 bài mỗi tuần. Google phạt việc sản
  xuất hàng loạt trang kém giá trị ("scaled content abuse").
- **Không đưa vào bài:**
  - lời hứa kiểu "giỏi tiếng Anh trong N ngày";
  - tên hay quảng cáo sản phẩm khác;
  - mã giảm giá, liên kết tiếp thị.
- **Không sao chép:** câu hỏi lấy từ diễn đàn chỉ dùng làm đề bài. Câu trả lời
  là bài tự viết, không chép nội dung hay tên người dùng.
