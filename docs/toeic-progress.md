# Tiến bộ TOEIC

`/toeic/progress`, mở từ thẻ đầu tab Luyện TOEIC: mục tiêu và ngày thi, điểm ước
tính bốn kỹ năng qua từng bài, và dạng câu yếu nhất của mỗi kỹ năng. Không cần
gia sư để xem.

## Lấy điểm từ đâu

- **Nghe, Đọc**: các đề TOEIC trong `bank_attempts`, cả đề đầy đủ, đề mini và đề
  làm riêng một phần. Đề mini ít câu hơn nên ước tính thô hơn, và được ghi rõ.
- **Nói, Viết**: các bài thi thử đã chấm trong `mocks`. Bài luyện lẻ ở Luyện nói và
  Luyện viết không tính vào đây.

Đề theo trình độ A1–B2 không tính. Mỗi loại lấy 60 bài gần nhất; biểu đồ vẽ 12
điểm cuối. "Hiện tại" là bài gần nhất. Nghe & Đọc cộng điểm Nghe gần nhất với
điểm Đọc gần nhất, nên cần có cả hai.

## Dạng câu yếu nhất

Mỗi dạng cộng dồn 5 bài gần nhất có hỏi dạng đó: số câu đúng với Part 1–7, số
điểm với Nói và Viết. Dạng có tỉ lệ thấp nhất được gợi ý luyện, trừ khi mọi dạng
đều từ 85% hoặc mới có một dạng. Câu bỏ trống tính là sai; bản ghi âm lỗi máy thì
không tính. Nút gợi ý dẫn tới (`practiceFor` trong `app/src/lib/toeicProgress.ts`):

| Dạng | Chỗ luyện |
| --- | --- |
| Part 1–4 | Chép chính tả |
| Part 5, 6 | Từ vựng TOEIC |
| Part 7 | Đề thi theo trình độ, có bài đọc |
| Nói | Luyện nói |
| Viết câu theo ảnh | Thi thử (chỉ có ở đó) |
| Email, nêu quan điểm | Luyện viết |

## API

- `GET /api/toeic/progress`: `{goal, daysLeft, scores, parts}`. `scores` từ cũ đến mới.
- `PUT /api/toeic/goal {listeningReading, speaking, writing, examOn}`: thay cả mục
  tiêu, trường nào thiếu thì thành chưa đặt. Báo `toeic.goal` khi ngoài thang điểm
  hoặc ngày thi quá ba năm tới. Trả về như `GET`.

`daysLeft` tính theo ngày Việt Nam. Mục tiêu nằm trong bảng `toeic_goals`
(migration `00073`) và có trong file tải dữ liệu về (`toeicGoal`).
