# Luyện từng Part

`/toeic/practice`, trong tab Luyện TOEIC: chọn một trong bảy Part, làm một loạt câu
ngắn, và xem đáp án kèm giải thích ngay sau mỗi câu. Khác với làm đề: không bấm
giờ, được nghe lại thoải mái, không ra điểm ước tính.

## Câu lấy từ đâu

Chỉ từ 12 **đề mini** trong ngân hàng (`docs/bank.md`). Câu của ba đề đầy đủ không
bao giờ xuất hiện ở đây, để điểm đề đầy đủ vẫn đo đúng sức. Đổi lại, người đã luyện
nhiều sẽ gặp lại câu quen khi làm đề mini, và điểm đề mini khi đó có thể cao hơn sức
thật.

| Part | Mỗi loạt | Tất cả |
| --- | --- | --- |
| 1 | 6 ảnh | 36 |
| 2 | 10 câu | 84 |
| 3 | 3 đoạn, 9 câu hỏi | 36 đoạn |
| 4 | 3 bài, 9 câu hỏi | 24 bài |
| 5 | 10 câu | 144 |
| 6 | 2 văn bản, 8 chỗ trống | 12 văn bản |
| 7 | 3 văn bản | 36 văn bản |

Số lượng mỗi loạt là `toeicPartSet` (`server/internal/store/toeicpractice.go`). Thứ
tự: câu chưa luyện trước, chọn ngẫu nhiên; rồi câu lần gần nhất làm sai; rồi câu đã
luyện lâu nhất.

## Chấm

Mỗi câu (hoặc cả nhóm câu của một đoạn) được chấm khi bấm Kiểm tra và lưu ngay vào
bảng `toeic_practice` (migration `00074`), nên bỏ dở một loạt không mất gì. Bảng chỉ
giữ kết quả lần gần nhất của mỗi câu. Câu Part 5 làm sai được đưa vào Ôn lỗi sai.

Mỗi ngày, khi đã trả lời đủ 5 câu hỏi, người học được **5 điểm** (`toeic_part`), một
lần. Kết quả luyện không tính vào Tiến bộ TOEIC, nơi chỉ xem các bài làm trọn đề;
nhưng nút "Luyện ngay" ở đó dẫn tới đúng Part đang yếu.

## API

- `GET /api/toeic/practice`: `{parts}`, mỗi Part có số câu, đã luyện bao nhiêu, đúng bao nhiêu.
- `GET /api/toeic/practice/{part}`: loạt tiếp theo, không kèm đáp án.
- `POST /api/toeic/practice {item, answers}`: chấm một câu, trả về câu đầy đủ với đáp
  án, giải thích và lời thoại. Câu bỏ trống tính là sai. 404 nếu câu không thuộc đề mini.
