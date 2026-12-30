# Trò chơi

`/games`: sáu trò ngắn, ba trò dùng kho từ (`docs/wordbank.md`), ở trình độ A1–B2 do người học
chọn. Mặc định là trình độ đã chọn cho Từ mới hôm nay. Trên điện thoại, vào từ tab Luyện.

| Trò | Thời gian | Cách chơi | Luyện |
| --- | --- | --- | --- |
| Nghe và bắt từ (`catch`) | 60 giây | Nghe một từ, bắt đúng nó trong bốn từ đang rơi. Càng đúng liên tiếp, từ rơi càng nhanh | Nghe |
| Xếp câu (`build`) | 90 giây | Nhìn nghĩa, chạm các từ của câu ví dụ theo thứ tự. Sai lần hai là mất câu | Trật tự từ |
| Nối nghĩa (`match`) | 60 giây | Ghép năm từ với năm nghĩa, hết bảng này đến bảng khác | Từ vựng |
| Săn lỗi sai (`hunt`) | 90 giây | Câu rơi xuống có đúng một từ sai ngữ pháp, chạm vào từ đó. Sau mỗi câu hiện cách sửa và lý do | Ngữ pháp, TOEIC Part 5 |
| Quán cà phê (`cafe`) | 120 giây | Nghe khách gọi món, chọn đủ các dòng trên phiếu, bấm Phục vụ trước khi khách đi | Nghe chi tiết, con số |
| Tai thính (`ear`) | 60 giây | Nghe một từ, chọn nó giữa hai từ (A1, A2) hoặc ba từ (B1, B2) nghe gần giống. Chọn sai thì nghe lại cả hai và đọc mẹo phân biệt | Phân biệt âm |

- Đồng hồ dừng khi đang hiện đáp án, và khi tab bị ẩn.
- Từ rơi cùng nhau là những từ dễ nghe lẫn, nhưng không bao giờ đồng âm hay trùng nghĩa
  với đáp án (`clash` trong `app/src/lib/games.ts`).
- "Nghe và bắt từ" dùng giọng đọc của trình duyệt. Không có giọng hoặc không tiện nghe thì
  chuyển sang hiện nghĩa.
- Máy bật giảm chuyển động: từ đứng yên, một thanh cho biết thời gian còn lại.

Ngoài ra có **Nhìn là hiểu** (`docs/look.md`), học hành động qua hình cử động, **Thoát khỏi phòng** (`docs/escape.md`) và **Thám tử**, là các vụ án để đọc, không tính giờ: xem `docs/detective.md`.

### Câu của Săn lỗi sai

240 câu viết riêng, 60 câu mỗi trình độ, trong `server/internal/hunt/lines.tsv`: trình độ,
câu với từ sai ghi `[sai|đúng|một dạng sai khác]`, và lý do. Không lấy từ ngân hàng câu hỏi
vì ghép một đáp án sai vào nhiều khi vẫn ra câu đúng. Câu mới phải chỉ có một chỗ sai và
chỉ sửa được ở chỗ đó. Thêm vào cuối trình độ và không đổi thứ tự: mã câu là vị trí của nó.

Câu bỏ lỡ vào Ôn lỗi sai như một câu trắc nghiệm (`bank`, mã `hunt:…`) với ba lựa chọn đó.

### Khách của Quán cà phê

Lời gọi món được ghép ngẫu nhiên cho từng ván trong `server/internal/cafe`, cùng phiếu đúng
của nó. A1: số lượng, đồ uống, đồ ăn. A2 thêm cỡ. B1: đồ uống, cỡ, sữa, đường, uống tại
chỗ hay mang đi. B2 như B1 nhưng khách đổi ý hoặc nhắc món thường uống, lời cuối mới tính.
Máy không có giọng đọc thì hiện chữ; người học cũng có thể tự chọn đọc thay vì nghe.
Món làm sai được xem lại ở cuối ván, không vào Ôn lỗi sai vì câu chỉ có trong ván đó.

### Từ của Tai thính

113 bộ từ trong `server/internal/ear/sounds.tsv`: trình độ, tên các mẹo phân biệt, rồi
`từ=phiên âm=nghĩa`. Phiên âm theo giọng Mỹ và khớp với `glosses.tsv` (có test). Không dùng
từ có hai cách đọc (*live*, *read*) hay đồng âm trong cùng một bộ. Mã của bộ là các từ nối
bằng `-`, nên không đổi từ trong bộ đã có. Không có giọng đọc hoặc không tiện nghe thì hiện
phiên âm để đọc.

Từ nghe sai vào Ôn lỗi sai như một câu trắc nghiệm (`bank`, mã `ear:…`) hỏi bằng phiên âm.

## Nhiệm vụ mỗi ngày

Ba nhiệm vụ một ngày (giờ Việt Nam), hiện ở đầu trang Trò chơi và sau mỗi ván: một về từ
(bắt 10 từ, nối 10 cặp, phục vụ 4 khách, nghe đúng 12 từ), một về câu (xếp 4 câu, tìm 5 lỗi), một rộng hơn
(đúng 6 lần liên tiếp, chơi 3 trò khác nhau, khép một vụ án, thoát một phòng, học xong một bài Nhìn là hiểu). Mỗi người
một bộ, giữ nguyên cả ngày. Ai đã hết vụ án hay hết phòng thì không gặp nhiệm vụ đó.

Mỗi nhiệm vụ 10 xu, xong cả ba thêm rương 20 xu, bấm để nhận. Không nhận thì hết ngày mất.
Tiến độ đếm từ các ván đã lưu; phần đã nhận ở `game_quest_claims` (migration `00082`).
API: `GET /api/games/quests`, `POST /api/games/quests/claim` với `{quest}` (`chest` là rương).

## Điểm và xu

Mỗi câu đúng 10 điểm, nhân hệ số: từ câu thứ 4 liên tiếp ×2, thứ 7 ×3, tối đa ×5; sai là
về ×1. App hiện điểm ngay, máy chủ tính lại từ danh sách câu trả lời (`store.ScoreGame`)
và giữ kỷ lục theo từng trò, từng trình độ.

Mỗi trò, ván đầu tiên trong ngày có từ 5 câu đúng được **5 điểm** (`game`), kèm 5 xu tiêu
trong Đấu trường. Chơi thêm không được thêm.

Từ hay câu làm sai vào Ôn lỗi sai (`game`). Mỗi ván mới lấy lại tối đa 6 mục đang sai của
người học, từ bất kỳ phần nào của app và bất kỳ trình độ nào.

## Bảng xếp hạng tuần

Tuần tính từ thứ Hai đến Chủ nhật, giờ Việt Nam. Điểm của một người là tổng **ván tốt
nhất trong tuần của từng trò**, nên chơi thêm chỉ có ích khi chơi hay hơn hoặc thử trò
khác. Mỗi ván được nhân theo trình độ (`store.GameWeight`): A1 ×1, A2 ×1,2, B1 ×1,5,
B2 ×2. Bằng điểm thì ai đạt trước đứng trên. Bảng hiện 10 người đầu, hạng của bạn nếu
thấp hơn, và ba người đầu tuần trước. Bảng không trả thưởng.

Chống gian lận: máy chủ giữ các từ của mỗi ván đã phát (`game_rounds`). Kết quả chỉ được
nhận khi đúng ván đó, đúng người, đúng các từ đó, mỗi ván một lần, và không nhanh hơn mức
người chơi thật làm được (`gamePace`). Ván lưu trước khi có bước này không tính vào bảng.
**Giới hạn:** đúng hay sai vẫn do app báo. Người biết lập trình có thể tự gửi một kết quả
giả trông hợp lý, nên đừng gắn phần thưởng lớn vào bảng này.

## API

- `GET /api/games`: trình độ, kỷ lục, trò đã nhận xu hôm nay.
- `GET /api/games/board`: bảng xếp hạng tuần.
- `GET /api/games/{game}/round?level=`: `{id, words}`, một ván mới; Săn lỗi sai có `lines`, Quán cà phê có `orders` và `menu`, Tai thính có `sounds`.
- `POST /api/games/{game}` với `{round, answers}`: lưu ván, trả điểm, kỷ lục, xu, điểm xếp
  hạng. Gửi lại cùng `round` không tính hai lần.

Bảng `game_plays` (migration `00075`) và `game_rounds` (migration `00076`, thêm `hunt` ở `00079`, `cafe` ở `00080`, `ear` ở `00083`).
