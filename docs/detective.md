# Thám tử

`/games/detective`: mười lăm vụ án ngắn bằng tiếng Anh (A2 bốn vụ, B1 sáu, B2 năm), viết riêng
cho Shadowline. Luyện đọc hiểu và suy luận, không giới hạn thời gian, mở hết từ đầu.

## Cách chơi

- Mỗi vụ có chuyện đã xảy ra, bốn chứng cứ và lời khai ba câu của 3–4 nghi phạm. Nghi phạm
  là nhân vật của Đấu trường; nút loa đọc lời khai bằng giọng của trình duyệt.
- Đúng một nghi phạm nói một câu không khớp với một chứng cứ, hoặc biết điều chưa ai nói cho
  họ. Người chơi chọn cả **câu đó** và **chứng cứ đó**.
- Có 3 lượt: đúng ngay được 3 sao, mỗi lần sai bớt một. Sai thì được báo có đúng người hay
  không; trước lượt cuối được gợi ý tên. Sai cả ba thì vụ khép lại với 0 sao.
- Khi vụ còn mở chỉ có nghĩa của vài từ khó. Khép lại rồi mới hiện lời giải thích và bản
  dịch từng câu.
- Vụ đầu tiên phá được trong ngày cho 5 điểm (`game`) và 5 xu. Không tính vào bảng xếp hạng.

Đáp án và bản dịch chỉ nằm ở máy chủ cho đến khi vụ khép lại.

## Thêm một vụ

Thêm vào `server/internal/cases/cases.json`, xếp theo trình độ, đáp án đếm từ 0. Ba điều
phải tự đọc lại vì test không kiểm được:

1. Chỉ một câu mâu thuẫn, và chỉ với một chứng cứ.
2. Mọi câu của người vô can đều khớp với mọi chứng cứ.
3. Lời giải nói rõ vì sao, và các chi tiết khác không chỉ sang người khác.

`cases_test.go` kiểm phần còn lại: đủ hai thứ tiếng, nhân vật có thật và không trùng, đáp án
không dồn vào một vị trí. Đừng đổi `id` của vụ đã phát hành: kết quả của người học lưu theo nó.

## API

- `GET /api/cases`: danh sách, số sao, hôm nay đã nhận xu chưa.
- `GET /api/cases/{id}`: một vụ.
- `POST /api/cases/{id}/accuse` với `{suspect, line, clue, misses}`: kết luận. `misses` là số
  lần sai app đang biết, để gửi trùng không mất hai lượt (409).

Bảng `case_files` (migration `00078`).
