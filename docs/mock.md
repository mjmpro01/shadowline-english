# Thi thử Nói & Viết

Làm trọn một đề TOEIC Speaking (11 câu) hoặc Writing (8 câu), thời gian như thi
thật, rồi được chấm cả bài một lần. Lối vào: Luyện TOEIC → Thi thử Nói & Viết
(`/mocks`). Cần có gia sư.

Hiện có 3 đề Nói và 3 đề Viết, nằm trong `tutor.MockPapers`
(`server/internal/tutor/mock.go`). Đề Nói lấy các bài của Luyện nói, đề Viết lấy
email và bài luận của Luyện viết, nên người học có thể đã gặp một số câu. Phần
"viết một câu theo ảnh" chỉ có trong đề thi thử.

| Đề Nói | Câu | | Đề Viết | Câu | Thời gian |
| --- | --- | --- | --- | --- | --- |
| Đọc to | 1–2 | | Một câu theo ảnh, dùng hai từ cho sẵn | 1–5 | 8 phút |
| Tả ảnh | 3–4 | | Trả lời email | 6, 7 | 10 phút mỗi câu |
| Trả lời câu hỏi | 5–7 | | Nêu quan điểm | 8 | 30 phút |
| Trả lời theo bảng thông tin | 8–10 | | | | |
| Nêu quan điểm | 11 | | | | |

**Đừng xoá hay đổi `id` của một đề đã phát hành**: bài đã thi chỉ giữ `id`, và lấy
câu hỏi từ code để hiện bên cạnh phần chấm. Test kiểm tra mỗi đề đủ câu, đúng
thứ tự, và không câu nào nằm ở hai đề.

## Làm bài

- **Nói**: `POST /api/mocks` tạo bài ngay khi bắt đầu. Mỗi bản ghi được gửi lên
  trong lúc câu sau đang chạy, và là một dòng của bảng `speakings` có `mock_id`.
  Rời trang rồi quay lại thì làm tiếp từ sau câu cuối đã gửi. Bản ghi gửi lỗi
  được giữ trên trang để gửi lại ở cuối bài.
- **Viết**: đồng hồ và bài viết giữ trong `localStorage`
  (`shadowline.mock.<đề>`), đóng trang thì đồng hồ vẫn chạy. Nộp bài mới gửi lên
  máy chủ, và chỉ xoá trên máy khi máy chủ đã nhận.

## Chấm

Bài được lưu trước rồi mới chấm (`POST /api/mocks/{id}/mark`), nên gia sư lỗi thì
bấm chấm lại, không mất bài. Cả bài là **một** câu hỏi vào hạn mức gia sư.

- Đọc to do máy chấm theo tỉ lệ từ nghe ra: từ 95% được 3, 80% được 2, 50% được 1.
- Còn lại gia sư chấm, theo thang của từng dạng: 0–3, email 0–4, quan điểm 0–5.
- Câu bỏ trống hoặc im lặng được 0. Câu mà máy không xử lý được bản ghi thì
  không tính vào điểm.

Điểm trên thang 200 là **ước tính của Shadowline**. ETS không công bố cách quy
đổi, nên tỉ trọng từng dạng (`mockWeight`) là do dự án chọn: Nói 15/15/20/20/30,
Viết 25/35/40. Phần Nói cũng không đo phát âm và ngữ điệu, là thứ thi thật có
chấm. Trang kết quả nói rõ cả hai điều này.

Bài đầu tiên được chấm mỗi ngày được **20 điểm** (`mock`). Tối đa 6 câu đã sửa và
các từ không nghe ra khi đọc to được đưa vào Ôn lỗi sai.

## API

- `GET /api/mocks`: `{papers, mocks}`.
- `POST /api/mocks {paper, texts}`: `texts` là bài viết theo số câu, chỉ cho đề Viết.
- `POST /api/mocks/{id}/answers?number=<câu>`: thân là file ghi âm. Gửi lại một câu
  đã có thì giữ bản đầu. Tính vào giới hạn 60 bản ghi mỗi giờ của Luyện nói.
- `POST /api/mocks/{id}/mark {locale}`: báo `mock.busy` (409) khi còn bản ghi chưa
  nghe xong, đang chấm, hoặc đã chấm.
- `GET /api/mocks/{id}`, `DELETE /api/mocks/{id}` (xoá luôn bản ghi âm).

Bảng `mocks` được tạo ở migration `00072`. File tải dữ liệu về có bài thi thử
(`mockTests`).
