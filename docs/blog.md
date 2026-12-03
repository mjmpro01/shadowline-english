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

1. **nginx:** thêm khối `location /blog` vào server của tên miền chính, xem
   `ops/nginx/vhost.example.conf`. Sau đó chạy
   `sudo nginx -t && sudo systemctl reload nginx`.
2. **`server/.env`:** `SITE_ORIGIN=https://shadowline-english.com`. Đây là giá trị
   mặc định, chỉ cần đặt khi tên miền khác.
3. **`robots.txt`:** file trong `landing/` đã có dòng
   `Sitemap: https://shadowline-english.com/blog/sitemap.xml`.
4. **Google Search Console:** gửi `https://shadowline-english.com/blog/sitemap.xml`
   rồi theo dõi số lần hiển thị và lượt nhấp.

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
