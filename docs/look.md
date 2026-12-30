# Nhìn là hiểu

`/games/look`: mười bảy bài học (A1 bảy bài, A2 bảy bài, B1 ba bài), mỗi bài năm hành động,
theo phương pháp Comprehensible Input: người học nghe tiếng Anh mà hiểu được ngay nhờ hình,
gặp lại cùng một từ nhiều lần trong câu khác nhau, và không phải tự đặt câu. Không giới hạn
thời gian, mở hết từ đầu.

## Một bài học

1. **Nhìn và nghe**: mỗi hành động hiện hai lần, với người khác và đồ vật khác, kèm câu nói.
2. **Chọn hình**: nghe một câu rồi chọn hình. Lúc đầu là hai hình, sau đó bốn hình: có hình
   cùng hành động khác đồ vật hoặc khác người, nên phải hiểu cả câu.
3. **Trả lời**: nhìn hình, trả lời có/không, chọn một trong hai, rồi trả lời câu hỏi What.
4. **Câu chuyện**: sáu cảnh kể bằng chính năm từ đó, có hai câu hỏi.

- Câu chữ ẩn khi chọn hình; bấm "Hiện chữ" để đọc. Máy không có giọng đọc thì hiện chữ sẵn.
- Không có bản dịch. Riêng từ mới có nút xem nghĩa tiếng Việt cho ai chưa chắc.
- Chọn sai thì nghe lại câu đúng, thấy câu của hình vừa chọn, và câu đó quay lại một lần nữa.
- Hành động của các bài trước đã học xong được trộn vào các hình.
- Sao tính theo số câu sai ở lần đầu: tối đa 1 được 3 sao, tối đa 4 được 2 sao. Giữ lần tốt nhất.
- Từ trả lời sai vào Ôn lỗi sai. Bài đầu tiên trong ngày cho 5 điểm (`game`) và 5 xu.
  Không tính vào bảng xếp hạng. Có trong nhiệm vụ mỗi ngày.

## Luyện thêm câu hỏi

`/games/look/practice`, mở khi đã học xong một bài: mỗi lượt 15 câu ghép mới từ hành động của
mọi bài đã xong (một nửa là nghe rồi chọn một trong bốn hình), nên không lượt nào giống lượt nào. Câu sai quay lại
ở cuối lượt. Lưu ở `look_units` với mã `practice`, không tính vào số bài đã học.

Hai hành động có thể cùng đúng với một hình (đang đọc sách cũng là đang ngồi) nằm trong `BOTH`
ở `app/src/lib/look.ts` và không bao giờ được đặt cạnh nhau. Thêm hành động mới thì xem lại
danh sách này.

## Hình

Không phải ảnh: nhân vật là một bộ xương vẽ bằng SVG (`app/src/components/LookScene.tsx`),
mỗi hành động là góc khớp ở hai đầu chuyển động (`app/src/lib/lookActions.tsx`), đồ vật ở
`LookProps.tsx`. Bốn nhân vật dùng chung mọi hành động nên câu nào ghép ra cũng có hình.
Hành động dễ lẫn khi đứng yên (đẩy/kéo, mở/đóng, đội/bỏ mũ) có mũi tên. Khi máy bật giảm
chuyển động, hình đứng yên ở giữa động tác.

## Thêm một bài

1. Thêm vào `server/internal/look/units.json`: năm `verbs` (`objects` là phần nói sau động
   từ; `{poss}` thành his/her, `{to}` thành người còn lại) và `story` sáu dòng, hai câu `ask`.
2. Vẽ từng hành động trong `lookActions.tsx`, cho mọi đồ vật của nó. Xem cả bốn nhân vật và
   cả hai đầu chuyển động.
3. Tự đọc lại: chỉ nhìn hình, không đọc chữ, có đoán được câu không?

`look_test.go` và `app/test/look.test.ts` kiểm phần còn lại: câu chuyện dùng đủ năm từ,
hình nào cũng vẽ được, câu hỏi nào cũng chỉ có một đáp án.

## API

- `GET /api/look`, `GET /api/look/{id}` (kèm `known`: hành động của các bài trước đã xong)
- `POST /api/look/{id}/finish` với `{slips, missed}`; lưu ở `look_units` (migration `00084`).
  Các câu hỏi được dựng và chấm trên trình duyệt.
