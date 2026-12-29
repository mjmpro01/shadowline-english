# Trò chơi

`/games`: ba trò ngắn dùng kho từ (`docs/wordbank.md`), ở trình độ A1–B2 do người học
chọn. Mặc định là trình độ đã chọn cho Từ mới hôm nay. Trên điện thoại, vào từ tab Luyện.

| Trò | Thời gian | Cách chơi | Luyện |
| --- | --- | --- | --- |
| Nghe và bắt từ (`catch`) | 60 giây | Nghe một từ, bắt đúng nó trong bốn từ đang rơi. Càng đúng liên tiếp, từ rơi càng nhanh | Nghe |
| Xếp câu (`build`) | 90 giây | Nhìn nghĩa, chạm các từ của câu ví dụ theo thứ tự. Sai lần hai là mất câu | Trật tự từ |
| Nối nghĩa (`match`) | 60 giây | Ghép năm từ với năm nghĩa, hết bảng này đến bảng khác | Từ vựng |

- Đồng hồ dừng khi đang hiện đáp án, và khi tab bị ẩn.
- Từ rơi cùng nhau là những từ dễ nghe lẫn, nhưng không bao giờ đồng âm hay trùng nghĩa
  với đáp án (`clash` trong `app/src/lib/games.ts`).
- "Nghe và bắt từ" dùng giọng đọc của trình duyệt. Không có giọng hoặc không tiện nghe thì
  chuyển sang hiện nghĩa.
- Máy bật giảm chuyển động: từ đứng yên, một thanh cho biết thời gian còn lại.

## Điểm và xu

Mỗi câu đúng 10 điểm, nhân hệ số: từ câu thứ 4 liên tiếp ×2, thứ 7 ×3, tối đa ×5; sai là
về ×1. App hiện điểm ngay, máy chủ tính lại từ danh sách câu trả lời (`store.ScoreGame`)
và giữ kỷ lục theo từng trò, từng trình độ. Máy chủ tin đúng/sai do app báo, nên điểm này
không dùng để xếp hạng với người khác.

Mỗi trò, ván đầu tiên trong ngày có từ 5 câu đúng được **5 điểm** (`game`), kèm 5 xu tiêu
trong Đấu trường. Chơi thêm không được thêm.

Từ hay câu làm sai vào Ôn lỗi sai (`game`). Mỗi ván mới lấy lại tối đa 6 mục đang sai của
người học, từ bất kỳ phần nào của app và bất kỳ trình độ nào.

## API

- `GET /api/games`: trình độ, kỷ lục, trò đã nhận xu hôm nay.
- `GET /api/games/{game}/round?level=`: các từ của một ván.
- `POST /api/games/{game}` với `{key, level, answers}`: lưu ván, trả điểm, kỷ lục, xu. Gửi
  lại cùng `key` không tính hai lần.

Bảng `game_plays` (migration `00075`).
