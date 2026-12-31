# Kế hoạch ôn TOEIC

`/toeic/plan`, mở từ thẻ đầu tab Luyện TOEIC: vài việc cho hôm nay, tuần này đã làm
được bao nhiêu, và dự kiến sáu ngày tới. Không gọi AI: mọi thứ tính từ dữ liệu có sẵn.

## Một ngày có gì

`server/internal/toeicplan` là một hàm thuần: cùng đầu vào thì cùng kế hoạch.

1. **Đề thi**, nếu tới lượt. Lần đầu là một đề mini để biết đang ở đâu, sau đó:

   | Còn tới ngày thi | Đề Nghe & Đọc |
   | --- | --- |
   | trên 28 ngày, hoặc chưa đặt | đề mini, 7 ngày một đề |
   | 15–28 ngày | đề đầy đủ, 7 ngày một đề |
   | 3–14 ngày | đề đầy đủ, 5 ngày một đề |
   | 2 ngày cuối | không có đề |

   Có mục tiêu Nói hoặc Viết và có gia sư thì thêm một bài thi thử mỗi 14 ngày. Hôm qua có đề
   (dù làm hay bỏ) thì hôm nay không có, để bỏ một đề không làm kẹt kế hoạch.
2. **Ôn lỗi sai**, nếu có câu tới hạn (5 phút, không tính vào thời gian).
3. **Luyện tập** cho tới khi đủ 15, 30 hoặc 60 phút: một Part trong ba Part yếu nhất
   (mỗi ngày một Part khác), nói hoặc viết, 10 từ mới, rồi một Part của nửa còn lại.
   Ngày 15 phút chỉ đủ một việc nên các việc thay phiên nhau.

Ngày trước khi thi chỉ ôn lỗi và từ vựng; đúng ngày thi thì không có việc nào. Độ yếu của một Part
cộng 5 đề gần nhất với [Luyện từng Part](toeic-practice.md); Part chưa làm coi như đúng 50%.
Chưa đặt mục tiêu thì ôn Nghe & Đọc.

## Khi nào một việc được tính là xong

Khi hôm nay (giờ Việt Nam) người học đã làm việc đó, dù vào từ đâu: `toeicDone` trong
`store/toeicplan.go`. Một Part xong khi luyện đủ một loạt; đề nào cũng tính là đề hôm nay.

Kế hoạch của ngày được lưu ở `toeic_plans` khi mở lần đầu, nên không đổi giữa chừng. Đổi mục
tiêu hoặc thời gian thì tính lại phần chưa làm, giữ phần đã xong.

## API

- `GET /api/toeic/plan`: `{day, goal, daysLeft, minutes, tasks, week, ahead}`.
- Thời gian mỗi ngày là trường `minutes` của `PUT /api/toeic/goal` (15, 30 hoặc 60; thiếu là 30),
  xem [Tiến bộ TOEIC](toeic-progress.md).
