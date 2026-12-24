# Lộ trình Zero → Hero

Màn hình chính của app (`/dashboard`, mục **Lộ trình** trên menu) là lộ trình học từ
con số 0 đến tự tin nói tiếng Anh, chia thành 6 chặng:

| Chặng | Trình độ | Nội dung |
| --- | --- | --- |
| Zero | A0 | Chào hỏi, đánh vần tên, số đếm, màu sắc, gia đình, đồ ăn, giờ giấc, hỏi đường |
| A1 | A1 | *to be*, hiện tại đơn, *can*, *there is/are*, sở thích, giới từ, *some/any*, hiện tại tiếp diễn, *was/were*, *going to* |
| A2 | A2 | quá khứ đơn (có và bất quy tắc), so sánh hơn và nhất, trạng từ tần suất, *should / have to*, *will*, điều kiện loại 1, hiện tại hoàn thành, gọi món |
| B1 | B1 | hoàn thành và quá khứ, *used to*, bị động, điều kiện loại 2, câu tường thuật, mệnh đề quan hệ, phỏng đoán, V-ing / to V, nêu ý kiến, gọi điện đặt lịch |
| B2 | B2 | điều kiện loại 3 và hỗn hợp, *wish*, *have something done*, cụm động từ, từ nối, nhấn mạnh, nói giảm, *make/do/take*, thương lượng |
| Hero | B2+ | thành ngữ, kể chuyện, lập luận, thuyết trình, phỏng vấn, trò chuyện xã giao |

Tổng cộng 54 bài: Zero 8, A1 10, A2 10, B1 10, B2 10, Hero 6.

## Một bài học

Mỗi bài 10–15 phút, gồm 5 bước:

1. **Từ mới**: 6–8 từ. Từ có trong bộ từ vựng chuẩn (`wordbank.tsv`) lấy IPA, nghĩa,
   câu ví dụ và giọng đọc từ đó; vài từ cơ bản bộ từ không có được ghi thẳng trong bài.
2. **Mẹo**: một đoạn ngắn tiếng Việt về ngữ pháp hay cách phát âm, mỗi ví dụ tiếng Anh
   có nút 🔊.
3. **Nghe & nói**: hội thoại 4–8 câu. Nghe từng câu (hoặc cả đoạn), bấm 🎙 nói lại;
   trình duyệt nghe và đánh dấu. Không có micro thì đọc to theo, vẫn đi tiếp được.
4. **Chép chính tả**: 3 câu của hội thoại, chấm từng từ.
5. **Kiểm tra**: một câu cho mỗi từ (nghĩa, nghe, điền vào chỗ trống), hai câu về
   nghĩa của câu hội thoại, và từ A1 trở lên thêm **2 câu ngữ pháp** từ ngân hàng đề
   (`docs/bank.md`) đúng điểm ngữ pháp của bài. Sai câu ngữ pháp thì hiện lời giải thích
   tiếng Việt, và câu đó vào Ôn lỗi sai. **Đạt 70% là qua bài**: 1 sao từ 70%, 2 sao từ 85%, 3 sao từ
   95%. Lần qua đầu tiên được **10 điểm** (và xu), và các từ của bài vào mục Từ vựng để ôn.

Từ chặng A2, khi máy chủ có gia sư, bài đã qua có thêm **Nói với gia sư** (không bắt
buộc, không tính điểm): gia sư đóng một vai trong hội thoại của bài, người học đóng vai
kia, mỗi câu được sửa cho tự nhiên hơn, cuối buổi có nhận xét. Buổi này lưu như mọi buổi
nhập vai (scenario `lesson`, migration `00060`).

Bài trong một chặng mở lần lượt. Hết bài thì đến **bài thi cuối chặng**: 20 câu, trong đó
8 câu ngữ pháp từ ngân hàng đề (theo điểm ngữ pháp của các bài trong chặng; Zero không có)
và phần còn lại về từ và hội thoại của chặng, **đạt 80%** thì mở chặng sau và được **20 điểm**.

## Điểm xuất phát

### Bài kiểm tra xếp trình độ (`/path/placement`)

Chưa chắc mình ở đâu thì làm bài kiểm tra khoảng 5 phút (nút ở bộ chọn trình độ và trên trang
chính lần đầu vào):

- Mỗi chặng 4 câu, từ Zero lên Hero: 2 câu về từ của chặng (nghĩa, nghe, điền chỗ trống) và 2 câu
  ngữ pháp đúng trình độ từ ngân hàng đề (Hero dùng câu B2). Zero không có câu ngữ pháp: 3 câu về
  từ và 1 câu về nghĩa một câu hội thoại. Câu hỏi rút ngẫu nhiên mỗi lần làm.
- Trả lời đúng **từ 75%** (3/4) thì sang chặng sau; dưới mức đó thì **dừng** — chặng đó là chặng
  gợi ý bắt đầu. Qua hết thì gợi ý Hero. Tối đa 24 câu.
- Có nút "Mình không biết" (tính là sai) và "Tôi mới bắt đầu" (vào thẳng Zero).
- Không tính điểm, không mở khoá gì; người học bấm "Bắt đầu từ …" để chọn, hoặc chọn chặng khác.
- Mỗi lần làm được lưu ở `path_placements` (điểm từng chặng, chặng gợi ý) để sau này thống kê.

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
        "tags": ["to-be"],
        "words": ["hello", "hi", {"word": "never", "meaningVi": "…", "example": "…", "exampleVi": "…"}],
        "tip": "Markdown tiếng Việt: **đậm**, *nghiêng*, `câu tiếng Anh`, - danh sách",
        "dialogue": { "title": "First meeting", "lines": [ {"speaker": "A", "en": "…", "vi": "…"} ] },
        "dictation": [0, 2, 4] } ] } ] }
```

- Mã bài bắt đầu bằng mã chặng (`a1-03`). Đổi mã bài là bài mới: tiến độ của bài cũ mất.
- Từ ghi bằng chữ phải có trong `wordbank.tsv`; từ ghi đầy đủ (`meaningVi`, ví dụ) chỉ
  dùng cho từ bộ từ không có.
- `dictation` là số thứ tự (từ 0) của 3 câu hội thoại để chép.
- `tags` (không bắt buộc) là tag ngữ pháp của ngân hàng đề mà bài dạy. Câu ngữ pháp của bài
  và của bài thi chặng rút theo các tag này: trước hết là câu không nằm trong đề thi nào, rồi
  câu có trong đề, rồi các câu khác cùng trình độ nếu thiếu. Mỗi tag phải có ít nhất 3 câu `gv`
  ở trình độ của chặng (Hero là B2); Zero không có tag. Test
  `TestThePathTagsAreInTheBank` kiểm tra điều này.

Khi API khởi động, file được nạp vào `path_stages` và `path_lessons` nếu nội dung đổi
(so bằng mã băm). Test `internal/db/path_test.go` kiểm tra các quy tắc trên.

## Hình minh hoạ

`app/public/path/` (WebP, dùng trong app) và `app/art/path/` (bản gốc để cắt lại):
huy hiệu chặng `stage-*`, tranh chặng `banner-*`, hiệp sĩ theo từng bước `knight-*`,
rương thi chặng `chest-*`. Prompt tạo hình ở `docs/path-art-prompts.md`.
