# Đấu bằng giọng nói

Một lựa chọn trong Tháp võ sĩ của Đấu trường: thay vì chọn đáp án, người học đọc to một
từ hoặc một câu để ra đòn. Lựa chọn lưu trên từng máy và chỉ hiện khi trình duyệt nhận
được giọng nói. PvP và boss tuần không có chế độ này, để xếp hạng công bằng.

## Một lượt

- Câu cần đọc là từ của lượt đó (từ 4 chữ cái trở lên), hoặc câu ví dụ của nó trong kho
  từ (3–9 từ, không có chữ số). Có nghĩa tiếng Việt và nút nghe mẫu.
- Trình duyệt nghe và ghi lại thành chữ. Nghe đủ mọi từ thì ra đòn ngay; chưa đủ thì ra
  đòn luôn hoặc nói lại khi còn giờ, lần tốt hơn được tính. Hết giờ thì gửi lần tốt nhất.
- Đòn lớn của đối thủ vẫn đỡ bằng một câu nghe rồi chọn nhanh.
- Không nói được, micro bị chặn hoặc trình duyệt không nghe: chuyển trận đó sang chọn đáp
  án (`POST /api/arena/duel/quiet`). Không chuyển ngược lại trong cùng trận.

## Tính sát thương

Máy chủ so chữ nghe được với câu (`arena.Heard`), theo thứ tự, bỏ qua dấu câu, dạng rút
gọn ("can't" = "cannot"), số viết bằng chữ, và từ đồng âm (cùng phiên âm trong `glosses`).

| Phần câu nghe rõ | Kết quả |
| --- | --- |
| 100% | Đòn mạnh nhất, ×1,6, không bị phản đòn |
| 80% | ×1,1, có thể bị phản đòn |
| 60% (`SayPass`) | Đòn nhẹ nhất, ×0,6 |
| dưới 60% | Hụt, bị đánh trả; từ của lượt vào Ôn lỗi sai để nói lại (`say`) |

Tốc độ không tính, vì mỗi trình duyệt nhận giọng nhanh chậm khác nhau; mỗi lượt được thêm
10 giây (`SayExtra`). Đọc to không đổi lịch ôn thẻ từ, và không tính vào nhiệm vụ "trả lời
nhanh".

## Giới hạn

- Đây là nhận dạng từ, không phải chấm phát âm: trình duyệt có thể đoán đúng một từ đọc
  chưa chuẩn, hoặc nghe sai một từ đọc đúng. Chấm phát âm thật vẫn ở Shadowing.
- Tùy trình duyệt, giọng nói có thể được gửi tới dịch vụ nhận dạng của hãng làm trình
  duyệt. Máy chủ của app chỉ nhận chữ, không nhận âm thanh, và không lưu chữ đó.

Cột `duels.voice` (migration `00077`).
