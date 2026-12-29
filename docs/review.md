# Ôn lỗi sai

Mỗi câu người học làm sai mà đáng ôn lại được ghi vào một chỗ (bảng `mistakes`,
migration `00062`). Mỗi ngày có một bài ôn ngắn chỉ gồm những lỗi đến hạn, cho
đến khi thuộc.

## Lỗi đến từ đâu

| Nguồn | Loại | Ghi khi nào |
| --- | --- | --- |
| Bài học lộ trình (`path`) | `meaning` (nghĩa từ), `line` (câu) | App gửi kèm điểm danh sách câu sai (`wrong`); máy chủ chỉ giữ từ và câu có trong bài, dù đậu hay rớt |
| Bài thi chặng (`exam`) | `meaning`, `line` | Như bài học, chỉ giữ từ và câu của chặng |
| Từ mới hôm nay (`daily`) | `meaning` | Câu trả lời sai (không tính từ "đã biết") |
| Đấu trường (`duel`) | `meaning`, `say` | Từ hỏi trong trận mà trả lời sai hoặc hết giờ; `say` khi đó là câu phải đọc to |
| Chép chính tả (`dictation`) | `spell` | Từ viết sai hoặc bỏ sót, của tập phim hoặc câu ví dụ từ mới; chỉ từ thật, từ 3 chữ cái trở lên, tối đa 30 |
| Shadowing (`take`) | `say` | Worker ghi các từ không nghe thấy, chỉ khi bản ghi nói được ít nhất nửa câu; tối đa 3 từ, bỏ các từ ngắn thông dụng |
| Luyện nói (`speaking`) | `line` (câu), `say` (từ) | Câu gia sư sửa trong bài nói, như Luyện viết; và tối đa 3 từ máy không nghe ra trong bài đọc to |
| Luyện viết (`writing`) | `line` (câu) | Câu gia sư sửa trong bài viết, dài 3–20 từ, kèm bản dịch; tối đa 6 câu mỗi bài |
| Trò chơi (`game`) | `meaning`, `line` | Từ bắt hoặc nối sai; câu xếp sai hai lần |

Một lỗi đã có mà sai lại thì tăng số lần sai, quay về đầu lịch và đến hạn ngay.

## Lịch ôn

- Đúng: quay lại sau **1, 3, rồi 7 ngày**. Đúng **3 lần liên tiếp** là thuộc
  (`resolved_at`).
- Sai: về đầu, ôn lại **ngày mai** (theo giờ Việt Nam).
- Mỗi bài ôn tối đa 12 câu, lỗi sai nhiều lần nhất hỏi trước.
- Bài ôn đầu tiên trong ngày được **5 điểm** (`mistake_review`).

## Cách hỏi

| Loại | Câu hỏi |
| --- | --- |
| `meaning` | Lần lượt: chọn nghĩa tiếng Việt, hoặc nghe rồi chọn từ |
| `line` | Xếp các từ thành câu, có nghĩa tiếng Việt làm gợi ý |
| `spell` | Nghe (có nút đánh vần chậm) rồi gõ từ |
| `say` | Đọc to từ (nhận giọng nói của trình duyệt); máy không có micro thì nghe rồi chọn |

## API

- `GET /api/mistakes/review`: lỗi đến hạn, từ trong kho để làm đáp án nhiễu, và các con số.
- `POST /api/mistakes/review {results: [{id, right}]}`: chấm bài ôn; lỗi không phải của mình hoặc chưa đến hạn bị từ chối (`review.notYours`).
- `GET /api/mistakes?page=`: Sổ lỗi sai.
- `DELETE /api/mistakes/{id}`: bỏ qua một lỗi (đánh dấu đã thuộc).
- `GET /api/today` có `mistakesDue`; thẻ Hôm nay hiện "Ôn N lỗi sai".

## Trong app

- `/review`: tab "Ôn hôm nay" và "Sổ lỗi sai".
- Lối vào: thẻ Hôm nay, ô "Ôn lỗi sai" trong trang Luyện, và dòng nhắc ở cuối bài học hoặc bài thi có câu sai.
