# Luyện viết

Người học viết theo một đề, gia sư AI chấm bài. Đề có dạng giống TOEIC Writing:
trả lời một email (câu 6–7) hoặc nêu quan điểm (câu 8). Ngoài ra có thể viết về
một chủ đề tự chọn. Bài viết được lưu lại để đọc sau. Những câu gia sư sửa sẽ
quay lại trong [Ôn lỗi sai](review.md).

## Đề bài

Các đề nằm trong code server (`tutor.WritingTasks` trong
`server/internal/tutor/writing.go`), không nằm trong database. Đề do dự án tự
viết, có dạng của đề thi chứ không chép từ đề thật nào.

| Loại | Số đề | Độ dài |
| --- | --- | --- |
| `email`: một email đến, đề nói thư trả lời phải làm gì | 6 (A2–B2) | 50–180 từ |
| `opinion`: một câu hỏi, nêu ý kiến kèm lý do và ví dụ | 6 (B1–B2) | 120–350 từ |
| `free`: chủ đề người học tự ghi (tối đa 120 ký tự) | — | 30–400 từ |

Muốn thêm đề: thêm một phần tử vào `WritingTasks`, với `id` không trùng.

## Chấm bài

- Gia sư chấm bốn tiêu chí, mỗi tiêu chí 0–5 điểm: đúng đề (`task`), ngữ pháp,
  từ vựng, bố cục.
- Điểm tổng thang 100 là tổng bốn tiêu chí nhân 5. Server tự tính, không lấy
  con số của model.
- Model trả về thêm:
  - trình độ CEFR;
  - nhận xét chung và điểm tốt;
  - tối đa 6 câu cần sửa: câu gốc, câu đã sửa, lý do, bản dịch tiếng Việt;
  - một bài mẫu cao hơn trình độ người học một bậc;
  - vài gợi ý nên luyện tiếp.
- Lời nhận xét viết bằng ngôn ngữ của app (`locale`). Phần tiếng Anh giữ
  nguyên tiếng Anh.
- Mỗi lần chấm tính một câu hỏi vào hạn mức của gia sư (`TUTOR_*`), giống
  role-play.
- Model trả lời sai định dạng thì server báo `tutor.badFeedback` (502) và không
  lưu gì. Bài vẫn còn trong ô soạn thảo vì app lưu nháp trên máy, nên gửi lại
  được.
- Câu đã sửa dài 3–20 từ được ghi vào bảng `mistakes`: loại `line`, nguồn
  `writing`. Ở Ôn lỗi sai, người học xếp lại câu, có bản dịch làm gợi ý.
- Bài viết đầu tiên mỗi ngày được **10 điểm** (`writing`).

## API

- `GET /api/writing`: trả về `{tasks, writings}`, tức các đề và các bài đã viết
  (mới nhất trước, tối đa 50).
- `POST /api/writing {task, topic?, text, locale}`: chấm bài và lưu, trả về
  `201` kèm bài viết.
  - Bài phải dài 20 từ trở lên và tối đa 4.000 ký tự.
  - Lỗi do dữ liệu gửi lên: `writing.task`, `writing.topic`, `writing.tooShort`,
    `writing.tooLong`.
  - Các lỗi giống chat gia sư: `tutor.unavailable` và các mã hạn mức.
- `GET /api/writing/{id}`, `DELETE /api/writing/{id}`: chỉ thao tác được trên
  bài của chính người học. Xoá bài thì các câu đã đưa vào Ôn lỗi sai vẫn được
  giữ.

Bảng `writings` được tạo ở migration `00070`.

## Trong app

- `/writing`: danh sách đề theo loại và các bài đã viết, kèm điểm.
- `/writing/new/:task`: hiện đề (và email cần trả lời), ô viết bài và bộ đếm
  từ. Nháp được lưu trên máy (`shadowline.writing.draft.<task>`) cho đến khi
  chấm xong.
- `/writing/:id`:
  - điểm, thanh điểm từng tiêu chí, nhận xét;
  - các câu cần sửa, có nút nghe;
  - bài mẫu, gợi ý luyện tiếp;
  - bài gốc của người học (thu gọn).
- Lối vào: mục "Luyện viết" ở thanh bên, và ô "Luyện viết" trong trang Luyện
  (chỉ hiện khi máy chủ có gia sư).
