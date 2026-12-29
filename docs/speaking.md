# Luyện nói

Người học trả lời thành tiếng theo đề, có bấm giờ. Đề có dạng giống TOEIC
Speaking:

| Loại | Giống câu | Chuẩn bị / nói | Ai chấm |
| --- | --- | --- | --- |
| `read` (đọc to) | 1–2 | 45 / 45 giây | Máy, theo số từ nghe ra được |
| `photo` (tả ảnh) | 3–4 | 45 / 30 giây | Gia sư AI |
| `answer` (trả lời câu hỏi) | 5–7 | 3 / 15, 15, 30 giây | Gia sư AI |
| `info` (trả lời theo bảng thông tin) | 8–10 | đọc bảng 45 giây, rồi 3 / 15, 15, 30 giây | Gia sư AI |
| `opinion` (nêu quan điểm) | 11 | 45 / 60 giây | Gia sư AI |

Đề nằm trong code server (`tutor.SpeakingTasks` trong
`server/internal/tutor/speaking.go`), do dự án tự viết, không chép từ đề thi.
Hiện có 6 đoạn đọc, 8 ảnh, 4 bộ câu hỏi và 3 bảng thông tin (mỗi bộ 3 câu), 3 câu
nêu quan điểm. Đề thi thử lấy đề từ đây, xem [mock.md](mock.md).

Muốn thêm đề: thêm vào `SpeakingTasks`, với `id` không trùng.

- Ảnh lấy lại từ TOEIC Part 1 (`app/public/toeic/p1`). Mỗi ảnh cần `Shows`: mô
  tả bằng tiếng Anh những gì có trong ảnh. Gia sư không nhìn thấy ảnh, chỉ đọc
  mô tả này, nên phải viết đúng với ảnh thật. App không nhận được `Shows`.
- Đoạn đọc tránh số trên 20, phần trăm, và danh xưng như "Doctor". Whisper viết
  chúng thành "40%", "Dr.", nên đọc đúng vẫn bị tính là sai. Test trong
  `speaking_test.go` chặn các từ này.

## Một bài nói đi qua những bước nào

1. App ghi âm và gửi lên. Server lưu file vào bucket `takes` và tạo một dòng
   trong bảng `speakings`, trạng thái `pending`.
2. Worker `scoring` nghe bản ghi bằng Whisper
   (`scoring/shadowline/speaking.py`), ghi lại lời nói, chuyển sang `heard`.
   Worker chấm các lượt nhại (take) trước, rồi mới tới bài nói. Model là model
   worker đang dùng để kiểm tra từ, không tải thêm gì.
3. App hỏi lại mỗi 1,5 giây. Thấy `heard` thì gọi chấm, và bài chuyển sang
   `marked`.

Bản ghi âm không rời máy chủ. Gia sư chỉ nhận phần chữ Whisper nghe được.

Bài không chấm được có trạng thái `failed` và một lý do: `silent` (không nghe
thấy tiếng nói), `unreadable` (file hỏng hoặc mất), `noTranscriber` (worker
không có model, ví dụ `WORD_CHECK=0`), `error` (hỏng 3 lần).

Lối vào: ô "Luyện nói" trong tab Luyện TOEIC (`/toeic`).

## Chấm điểm

- **Đọc to**: điểm là phần trăm số từ của đoạn văn mà Whisper nghe ra, dùng
  cùng cách so khớp với phần nhại (`words.py`). Không cần gia sư, nên chạy được
  cả khi máy chủ chưa bật gia sư. Tối đa 3 từ không nghe ra được đưa vào Ôn lỗi
  sai (loại `say`), nếu đã đọc được ít nhất nửa đoạn.
- **Tả ảnh, trả lời câu hỏi**: gia sư chấm bốn tiêu chí như Luyện viết (xem
  [writing.md](writing.md)): đúng đề, ngữ pháp, từ vựng, bố cục. Mỗi lần chấm
  tính một câu hỏi vào hạn mức của gia sư. Câu đã sửa dài 3–20 từ được đưa vào
  Ôn lỗi sai (loại `line`).
- Gia sư lỗi hoặc hết hạn mức thì bài vẫn ở trạng thái `heard`. Người học bấm
  "Chấm lại", không phải ghi âm lại.
- Bài đầu tiên được chấm mỗi ngày được **10 điểm** (`speaking`).

### Phần này không đo gì

Không chấm phát âm, trọng âm hay ngữ điệu. Phần nhại so được cao độ vì có bản
gốc để so; ở đây không có. Prompt cấm gia sư nhận xét về giọng, và app nói rõ
điều này ở trang kết quả. Whisper cũng hay tự sửa lỗi nhỏ ("two woman" thành
"two women"), nên gia sư có thể bỏ sót một số lỗi ngữ pháp.

## API

- `GET /api/speaking`: `{tasks, speakings}`, tối đa 50 bài, mới nhất trước.
- `POST /api/speaking?task=<id>`: thân là file ghi âm. Trả `201` với bài
  `pending`. Tối đa 60 bản ghi mỗi giờ (`limit.speaking`). Tả ảnh và trả lời câu
  hỏi cần có gia sư (`tutor.unavailable`).
- `POST /api/speaking/{id}/mark {locale}`: chấm bài đã `heard`. Bài chưa nghe
  xong, đang chấm hoặc đã chấm thì báo `speaking.busy` (409).
- `GET /api/speaking/{id}`, `GET /api/speaking/{id}/audio`,
  `DELETE /api/speaking/{id}`: chỉ thao tác được trên bài của chính người học.
  Xoá bài thì xoá luôn bản ghi âm.

Xoá tài khoản thì xoá cả bản ghi âm bài nói. File tải dữ liệu về có bài nói
(`spokenAnswers`) và bài viết (`writings`).

Bảng `speakings` được tạo ở migration `00071`.

## Test

- `SPEAKING_HEARD="..."` bắt worker nghe mọi bản ghi thành câu này. Chỉ dùng cho
  e2e, vì micro giả phát một giai điệu chứ không phải tiếng nói.
