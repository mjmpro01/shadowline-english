# Thoát khỏi phòng

`/games/escape`: mười hai căn phòng bị khóa (A2 bốn phòng, B1 bốn, B2 bốn), viết riêng cho
Shadowline. Luyện đọc hiểu, suy luận và từ vựng theo ngữ cảnh. Không giới hạn thời gian,
mở hết từ đầu, đang chơi dở thì lần sau tiếp tục.

## Cách chơi

- Trong phòng có các món đồ để đọc bằng tiếng Anh. Một số có khóa: số, chữ, hoặc chọn một
  trong vài thứ. Mở một khóa thì hiện thêm đồ, cho đến khi mở được cửa ra (`door`).
- Những gì đã đọc nằm trong sổ tay cuối trang để đối chiếu.
- Mỗi khóa có hai gợi ý: chỗ cần đọc lại, rồi lời giải. Vì vậy không ai kẹt hẳn.
- Mỗi lần mở sai hoặc xem gợi ý là một lần vấp: tối đa 1 được 3 sao, tối đa 4 được 2 sao,
  hơn nữa 1 sao.
- Khi còn ở trong phòng chỉ có nghĩa của vài từ khó và bản dịch của gợi ý. Ra rồi mới có
  bản dịch từng câu.
- Phòng đầu tiên thoát được trong ngày cho 5 điểm (`game`) và 5 xu. Không tính vào bảng xếp hạng.

Đáp án, những thứ còn bị khóa và bản dịch chỉ nằm ở máy chủ cho đến khi mở được.

## Thêm một phòng

Thêm vào `server/internal/escape/rooms.json`, xếp theo trình độ. `after` là khóa phải mở
trước khi thấy món đồ; phòng nào cũng kết thúc ở khóa `door`. Ba điều phải tự đọc lại:

1. Mỗi khóa chỉ có một đáp án hợp lý từ những gì đọc được lúc đó.
2. Gợi ý (`hint`) chỉ chỗ cần đọc; lời giải (`why`) có đáp án và lý do.
3. Không đánh đố bằng kiến thức ngoài phòng.

`escape_test.go` kiểm phần còn lại: đủ hai thứ tiếng, mở lần lượt thì ra được cửa, không
chỗ nào ghi thẳng đáp án. Đừng đổi `id` của phòng, đồ vật đã phát hành: kết quả lưu theo nó.

## API

- `GET /api/escape`: danh sách phòng, số khóa đã mở, số sao, hôm nay đã nhận xu chưa.
- `GET /api/escape/{id}`: phòng, đến chỗ người học đã mở.
- `POST /api/escape/{id}/open` với `{lock, answer}`: thử mở. Khóa đã mở thì không mất gì.
- `POST /api/escape/{id}/hint` với `{lock, have}`: gợi ý tiếp theo. `have` là số gợi ý app
  đang hiện, để gửi trùng không mất hai lần.

Bảng `escapes` (migration `00081`).
