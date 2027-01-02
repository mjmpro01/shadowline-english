# Bộ từ vựng chuẩn

Khoảng 3.600 từ tiếng Anh thông dụng, chia theo trình độ A1 → B2 và theo chủ đề.
Mỗi từ có nghĩa tiếng Việt, một câu ví dụ tự nhiên và bản dịch câu ví dụ đó.
Đây là nền cho "Từ mới hôm nay", và sau đó là chép chính tả và shadowing với
câu của từ mới.

Toàn bộ nằm trong một file dễ đọc:
[`server/internal/db/data/wordbank.tsv`](../server/internal/db/data/wordbank.tsv).
GitHub hiển thị file này thành bảng, nên có thể duyệt ngay trên trình duyệt.

## Nguồn

- **Danh sách từ:** lấy từ danh sách 12.000 từ phổ biến nhất có sẵn trong repo
  (`server/internal/db/data/common_words.txt`). Danh sách đó được tạo từ
  [wordfreq](https://github.com/rspeer/wordfreq) giao với CMUdict, theo
  `scoring/tools/build_wordlist.py`. Từ đó đã chọn ra khoảng 3.000 từ và bỏ đi:
  - tên riêng, chữ viết tắt;
  - dạng chia (`went`, `children`, `bigger` → chỉ giữ `go`, `child`, `big`);
  - từ tục, từ xúc phạm;
  - từ ngữ pháp không có gì để học (`the`, `of`). Vài từ người học hay dùng sai
    vẫn được giữ, như `since`, `although`, `whether`.
- **Bổ sung:** những từ đời thường mà danh sách tần suất xếp thấp hơn thực tế
  (`banana`, `toothbrush`, `pyjamas`), cùng khoảng 100 cụm động từ và cụm từ hay
  gặp (`look after`, `give up`, `by the way`).
- **Nghĩa, câu ví dụ, bản dịch:** viết riêng cho Shadowline, không chép từ từ
  điển hay sách nào.
- **Phiên âm IPA:** không lưu trong file. Khi đọc, IPA được lấy từ bảng
  `glosses` (CMUdict), nên không có hai bản IPA lệch nhau.

## Các cột

| Cột | Ví dụ | Quy tắc |
| --- | --- | --- |
| `word` | `borrow` | chữ thường, không trùng; tháng và thứ viết hoa (`Monday`) |
| `pos` | `verb` | `noun`, `verb`, `adj`, `adv`, `prep`, `pron`, `conj`, `det`, `num`, `interj`, `phrase` |
| `level` | `A2` | `A1`, `A2`, `B1`, `B2` |
| `topic` | `money` | một trong các chủ đề bên dưới |
| `meaning_vi` | `mượn, vay` | ngắn, 1–2 nghĩa hay dùng nhất |
| `example` | `Can I borrow your pen for a minute?` | 4–16 từ, có từ đó (hoặc dạng chia của nó), kết thúc bằng `.`, `!` hoặc `?`, không có tên người thật, thương hiệu |
| `example_vi` | `Mình mượn bút của bạn một chút được không?` | tiếng Việt tự nhiên, có dấu |

**Chủ đề:** people, family, body, health, food, home, clothes, school, work,
money, shopping, travel, places, nature, time, feelings, communication,
everyday, leisure, technology. Từ ngữ pháp và từ dùng chung dùng `general`.

**Trình độ:** lấy thứ hạng tần suất làm gốc, rồi chỉnh theo cảm nhận người dạy.
Ví dụ `banana` xếp hạng thấp nhưng vẫn là A1.

Số lượng lúc tạo, sau khi thêm 260 từ công việc cho Từ vựng TOEIC, và sau khi thêm
375 từ hay gặp trong phần nghe TOEIC:

| | A1 | A2 | B1 | B2 | Tổng |
| --- | --- | --- | --- | --- | --- |
| Lúc tạo | 602 | 652 | 1.015 | 756 | 3.025 |
| Thêm từ công việc | 602 | 654 | 1.067 | 962 | 3.285 |
| Hiện nay | 602 | 655 | 1.117 | 1.286 | 3.660 |

## Sửa một từ

1. Sửa dòng đó trong `wordbank.tsv`, bằng trình sửa văn bản bất kỳ hoặc ngay
   trên GitHub. Các cột cách nhau bằng **một dấu Tab**.
2. Chạy kiểm tra:
   ```sh
   cd server && go test ./internal/db -run WordBankFile
   ```
   Test báo dòng nào sai: thiếu cột, trùng từ, sai trình độ hoặc chủ đề, câu ví
   dụ không chứa từ, bản dịch không có dấu tiếng Việt.
3. Commit và deploy. Lần khởi động tiếp theo, API tự nạp lại bảng `wordbank`:
   - thêm từ mới;
   - sửa từ đã đổi;
   - xóa từ không còn trong file.

   API nhận ra file đã đổi nhờ mã băm SHA-256 của file. Mã này được ghi trong
   `schema_migrations` dưới tên `00051_wordbank:<8 ký tự đầu>`. File không đổi
   thì không nạp lại.

## Đọc từ API

- `GET /api/wordbank/summary`: số từ theo trình độ và theo chủ đề.
- `GET /api/daily-words`, `PUT /api/daily-words/prefs`, `POST /api/daily-words/finish`:
  "Từ mới hôm nay", bên dưới.

## Từ mới hôm nay

Mỗi ngày học viên nhận 5, 10 hoặc 20 từ (tự chọn), bắt đầu từ trình độ đã chọn.

1. **Chọn lần đầu:** mở **Từ vựng → Từ mới hôm nay** (hoặc mục "Học N từ mới
   hôm nay" trên thẻ Hôm nay ở Tổng quan). Lần đầu app hỏi số từ mỗi ngày và
   trình độ. Đổi lại được ở nút Cài đặt trong màn hình đó, hoặc ở Hồ sơ → "Từ mới
   mỗi ngày". Thay đổi áp dụng từ bộ từ ngày hôm sau.
2. **Cách chọn từ:** lấy những từ thông dụng nhất (theo `rank`) từ trình độ đã
   chọn trở lên, bỏ qua từ học viên đã có trong sổ từ vựng và từ đã được giao các
   ngày trước. Bộ từ của một ngày (giờ Việt Nam) được chọn một lần, lần đầu mở,
   và giữ nguyên cả ngày.
3. **Học:** mỗi từ một thẻ: từ, IPA, loại từ, nút 🔊, nghĩa tiếng Việt, câu ví
   dụ có 🔊 và bản dịch. Nút "Mình biết từ này rồi" bỏ từ đó khỏi bài kiểm tra.
4. **Kiểm tra:** mỗi từ một câu, lần lượt ba kiểu: chọn nghĩa, nghe chọn từ,
   điền từ vào câu ví dụ. Đáp án sai lấy từ các từ khác cùng trình độ.
5. **Xong:** các từ vào sổ từ vựng với nghĩa tiếng Việt:
   - từ đã biết được đánh dấu "đã thuộc";
   - từ làm đúng hẹn ôn ngày mai;
   - từ làm sai cần ôn ngay hôm nay.

   Mỗi ngày làm xong được **+5 điểm** (và 5 xu), chỉ một lần.

Bảng dữ liệu: `daily_word_prefs`, `daily_words`, `daily_word_days` (migration
`00052`). Thẻ từ vựng có thêm cột `source`: thẻ lấy từ bộ từ (`wordbank`) giữ
nghĩa tiếng Việt thay vì nghĩa tiếng Anh tra từ điển.

## Giọng đọc và luyện câu

Câu ví dụ của mọi từ trong bộ từ được **đọc sẵn trên máy chủ**, nên câu nghe giống
nhau trên mọi điện thoại, không phụ thuộc giọng đọc của trình duyệt.

- **Giọng:** [Piper](https://github.com/OHF-Voice/piper1-gpl) với giọng
  `en_US-kristin-medium` (nữ, giọng Mỹ).
  - Giọng Kristin được huấn luyện từ bản ghi LibriVox, là **public domain**
    (xem MODEL_CARD của giọng trên Hugging Face `rhasspy/piper-voices`).
  - Thư viện `piper-tts` theo giấy phép **GPL-3.0**. Nó chỉ chạy trong worker
    trên máy chủ của mình và không được gửi tới học viên, nên không phát sinh nghĩa
    vụ công bố mã của app.
  - Tránh các giọng có giấy phép phi thương mại hoặc hạn chế (ví dụ `lessac`,
    `ryan`, `hfc_*`) nếu muốn đổi giọng.
- **Ai đọc, khi nào:** worker chấm điểm (`scoring`) đọc khi rảnh, mỗi lần 10 câu,
  nên bài ghi âm của học viên không bao giờ phải chờ.
  - Từ đã giao cho học viên nào đó được đọc trước, rồi đến phần còn lại theo trình
    độ và độ thông dụng.
  - Khoảng 0,15–0,5 giây một câu trên CPU, nên cả ~3.000 câu xong trong khoảng
    10–25 phút sau lần triển khai đầu. Mỗi câu là một file MP3 mono 64 kbps,
    khoảng 15 KB, tổng cộng khoảng 50 MB trong bucket `clips` (`wordbank/…`).
  - Sửa câu ví dụ trong `wordbank.tsv`: câu mới được đọc lại tự động (so bằng
    md5 của câu). Clip của câu cũ được giữ, vì bài ghi âm cũ trỏ vào nó.
- **Cấu hình (`scoring/Dockerfile`, biến môi trường của worker):**

  | Biến | Ý nghĩa |
  | --- | --- |
  | `TTS_VOICE` | Đường dẫn file `.onnx` của giọng. Image tự tải Kristin (~60 MB) lúc build. |
  | `TTS_ENGINE` | `off` tắt việc đọc; `tone` là giọng giả (tiếng ngân có cao độ) chỉ dùng cho test. |
  | `TTS_SCOPE` | `given`: chỉ đọc câu của từ đã giao cho học viên (dùng trong e2e). |

  Không có giọng thì worker ghi một dòng log và bỏ qua; app dùng giọng trình
  duyệt cho câu chưa có bản đọc.
- **Dữ liệu (migration `00053`):**
  - `clips.kind`: `library` cho clip thường, `wordbank` cho câu ví dụ. Clip
    `wordbank` không xuất hiện trong thư viện, tìm kiếm, "Học tiếp theo" hay
    studio, nhưng ghi âm trên chúng được chấm và tính điểm như mọi bài khác.
  - `wordbank_audio(word, clip_id, example_hash, voice)`: câu nào do clip nào
    đọc.
  - `daily_word_days.dictated_at`: ngày đó đã chép chính tả chưa.

### Sau khi học xong từ mới hôm nay

Màn hình "Từ mới hôm nay" (lúc xong bài và khi mở lại trong ngày) có thẻ
**Luyện câu ví dụ** với hai nút:

1. **Chép chính tả câu ví dụ** (`/vocabulary/today/dictation`): nghe từng câu
   (có nút "Nghe chậm" 0,75×), gõ lại, bấm Kiểm tra để xem từ đúng, sai, thiếu và
   bản dịch. Xong cả ngày được **+3 điểm**, một lần mỗi ngày
   (`POST /api/daily-words/dictation`).
2. **Shadowing câu ví dụ**: mở màn Luyện nói với câu đầu tiên
   (`/library/<clip>/practice?daily=1`). Ghi âm, được chấm điểm như clip thường;
   "Câu tiếp theo" sang câu kế của ngày, câu cuối thì về "Từ mới hôm nay".

Khi giọng đọc của câu chưa có, nút Shadowing chờ và hiện "Đang tạo giọng đọc…";
app hỏi lại mỗi 5 giây trong một phút.

## Từ vựng TOEIC

1.100 từ hay gặp trong đề TOEIC, chia thành **12 chủ đề công việc, thêm Tả tranh
(Part 1) và Hay gặp ở mọi phần**. Mỗi chủ đề có ít nhất 50 từ. Mở ở **Từ vựng → Từ vựng TOEIC** (`/vocabulary/toeic`) hoặc từ tab
Luyện TOEIC (`/toeic`).

- **Danh sách:** [`server/internal/db/data/toeic_words.tsv`](../server/internal/db/data/toeic_words.tsv),
  hai cột `word` và `topic`. Mỗi từ phải có trong `wordbank.tsv`, nên nghĩa, câu ví
  dụ, IPA và giọng đọc là của bộ từ. 260 từ chưa có trong bộ từ (`invoice`,
  `itinerary`, `warranty`, `shipment`…) đã được viết thêm vào `wordbank.tsv`,
  theo đúng quy tắc của bộ từ và chính tả Anh–Anh như phần còn lại.
  500 từ thêm vào sau (375 từ mới trong bộ từ, 125 từ đã có sẵn) được chọn bằng cách đối
  chiếu với các bảng từ vựng nghe TOEIC người học hay dùng, để tìm từ còn thiếu. Nghĩa,
  câu ví dụ và cách chia chủ đề là của Shadowline, không chép từ các bảng đó.
- **Chủ đề:** `office` (Văn phòng), `meetings` (Họp và hội nghị), `hiring`
  (Tuyển dụng, nhân sự), `finance` (Tài chính, kế toán), `marketing` (Tiếp thị, bán
  hàng), `shopping` (Mua sắm, chăm sóc khách hàng), `shipping` (Vận chuyển, kho
  hàng), `manufacturing` (Sản xuất, nhà máy), `travel` (Đi công tác), `dining` (Ăn
  uống, sự kiện), `property` (Nhà cửa, tòa nhà), `technology` (Công nghệ, máy tính), `photos` (Tả tranh,
  Part 1), `general` (Hay gặp ở mọi phần). Trong một chủ đề, từ dễ đứng trước; từ thêm
  sau nằm ở cuối chủ đề để người đang học dở không bị đảo thứ tự.
- **Học:** mỗi lượt là **10 từ** chưa có trong sổ từ vựng, theo thứ tự danh sách.
  Thẻ từ và bài kiểm tra giống "Từ mới hôm nay" (dùng chung `WordStudy`). Xong lượt:
  - các từ vào sổ từ vựng với nghĩa tiếng Việt và lịch ôn như Từ mới hôm nay;
  - từ làm sai vào Ôn lỗi sai, nguồn "Từ vựng TOEIC" (`toeic`);
  - lượt đầu tiên mỗi ngày được **+5 điểm**.
- **Trạng thái mỗi từ:** "Chưa học" (chưa có trong sổ), "Đang học", "Đã thuộc"
  (đánh dấu đã biết, hoặc đã lên tới lịch ôn 30 ngày).
- **Sửa danh sách:** sửa `toeic_words.tsv`, rồi chạy
  `cd server && go test ./internal/db -run TOEICWord`. Test báo chủ đề nào có dưới
  50 từ, từ nào trùng hoặc không có trong bộ từ. Lần khởi động sau, API tự nạp lại
  bảng `toeic_words` (migration `00069`, `00087`) khi danh sách hoặc bộ từ đổi.
- **API:** `GET /api/toeic-words` (các chủ đề và tiến độ),
  `GET /api/toeic-words/{topic}` (các từ, trạng thái, 10 từ tiếp theo),
  `POST /api/toeic-words/{topic}/finish` (`{results: [{word, known, right}]}`).
- **Giọng đọc:** worker đọc câu ví dụ của từ TOEIC ngay sau các từ đã giao trong
  Từ mới hôm nay, trước phần còn lại của bộ từ.

## Đấu trường

Câu hỏi trong Đấu trường (đấu tháp và đấu với bóng) chỉ lấy từ bộ từ này:

- **Từ được hỏi:** từ trong sổ từ vựng của học viên mà có trong bộ từ được hỏi
  trước, đến hạn ôn trước (mỗi câu trả lời cập nhật lịch ôn); còn lại lấy ngẫu
  nhiên theo trình độ:

  | Ở đâu | Trình độ |
  | --- | --- |
  | Tầng 1–5 | A1 |
  | Tầng 6–10 | A2, B1 |
  | Tầng 11–15 | B1, B2 |
  | Tầng 16–25 (chương 2) | B2 |
  | Tầng 26–30 (chương 2) | B1, B2 |
  | Đấu với bóng, điểm dưới 1100 | A1, A2 |
  | Đấu với bóng, điểm 1100–1299 | A2, B1 |
  | Đấu với bóng, từ 1300 | B1, B2 |

- **Kiểu câu:** chọn nghĩa tiếng Việt, nghe chọn từ, đọc IPA chọn từ, xếp chữ (gợi
  ý bằng nghĩa tiếng Việt), và **điền từ vào câu ví dụ** (gợi ý bằng bản dịch, thêm
  3 giây). Đáp án sai lấy từ các từ cùng trình độ.
