# Lộ trình Zero → Hero

Màn hình chính của app (`/dashboard`, mục **Lộ trình** trên menu) là lộ trình học từ
con số 0 đến tự tin nói tiếng Anh, chia thành 6 chặng:

| Chặng | Trình độ | Nội dung |
| --- | --- | --- |
| Zero | A0 | Chào hỏi, đánh vần tên, số đếm, màu sắc, gia đình, đồ ăn, giờ giấc, hỏi đường |
| A1 | A1 | *to be*, hiện tại đơn, *can*, *there is/are*, sở thích, giới từ, *some/any*, hiện tại tiếp diễn, *was/were*, *going to* |
| A2 | A2 | (đang soạn) quá khứ đơn, *will*, so sánh, lời khuyên, câu điều kiện loại 1, hiện tại hoàn thành |
| B1 | B1 | (đang soạn) bị động, câu tường thuật, mệnh đề quan hệ, điều kiện loại 2 |
| B2 | B2 | (đang soạn) điều kiện hỗn hợp, *wish*, cụm động từ, từ nối, nhấn mạnh |
| Hero | B2+ | (đang soạn) thành ngữ, kể chuyện, thuyết trình, phỏng vấn |

## Một bài học

Mỗi bài 10–15 phút, gồm 5 bước:

1. **Từ mới**: 6–8 từ. Từ có trong bộ từ vựng chuẩn (`wordbank.tsv`) lấy IPA, nghĩa,
   câu ví dụ và giọng đọc từ đó; vài từ cơ bản bộ từ không có được ghi thẳng trong bài.
2. **Mẹo**: một đoạn ngắn tiếng Việt về ngữ pháp hay cách phát âm, mỗi ví dụ tiếng Anh
   có nút 🔊.
3. **Nghe & nói**: hội thoại 4–8 câu. Nghe từng câu (hoặc cả đoạn), bấm 🎙 nói lại;
   trình duyệt nghe và đánh dấu. Không có micro thì đọc to theo, vẫn đi tiếp được.
4. **Chép chính tả**: 3 câu của hội thoại, chấm từng từ.
5. **Kiểm tra**: một câu cho mỗi từ (nghĩa, nghe, điền vào chỗ trống) và hai câu về
   nghĩa của câu hội thoại. **Đạt 70% là qua bài**: 1 sao từ 70%, 2 sao từ 85%, 3 sao từ
   95%. Lần qua đầu tiên được **10 điểm** (và xu), và các từ của bài vào mục Từ vựng để ôn.

Bài trong một chặng mở lần lượt. Hết bài thì đến **bài thi cuối chặng**: 20 câu về toàn
bộ từ và hội thoại của chặng, **đạt 80%** thì mở chặng sau và được **20 điểm**.

## Điểm xuất phát

Lần đầu vào, người học **tự chọn chặng bắt đầu**. Các chặng trước đó hiện là "Bỏ qua"
nhưng vẫn mở để ôn. Đổi lại được bất cứ lúc nào (Lộ trình → Đổi điểm xuất phát).
Biết rồi thì có thể **thi vượt chặng**: bài thi của chặng ngay sau chặng đang học luôn mở,
qua là chặng đó tính như đã qua.

## Nội dung: `server/internal/db/data/path.json`

File này là toàn bộ lộ trình, đọc được trên GitHub:

```json
{ "stages": [ { "id": "zero", "level": "A0", "title": {"vi": "…", "en": "…"},
    "about": {"vi": "…", "en": "…"},
    "lessons": [ { "id": "zero-01", "title": {"vi": "Chào hỏi", "en": "Hello and goodbye"},
        "topic": "people",
        "words": ["hello", "hi", {"word": "never", "meaningVi": "…", "example": "…", "exampleVi": "…"}],
        "tip": "Markdown tiếng Việt: **đậm**, *nghiêng*, `câu tiếng Anh`, - danh sách",
        "dialogue": { "title": "First meeting", "lines": [ {"speaker": "A", "en": "…", "vi": "…"} ] },
        "dictation": [0, 2, 4] } ] } ] }
```

- Mã bài bắt đầu bằng mã chặng (`a1-03`). Đổi mã bài là bài mới: tiến độ của bài cũ mất.
- Từ ghi bằng chữ phải có trong `wordbank.tsv`; từ ghi đầy đủ (`meaningVi`, ví dụ) chỉ
  dùng cho từ bộ từ không có.
- `dictation` là số thứ tự (từ 0) của 3 câu hội thoại để chép.

Khi API khởi động, file được nạp vào `path_stages` và `path_lessons` nếu nội dung đổi
(so bằng mã băm). Test `internal/db/path_test.go` kiểm tra các quy tắc trên.
