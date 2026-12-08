# Bộ từ vựng chuẩn

Khoảng 3.000 từ tiếng Anh thông dụng, chia theo trình độ A1 → B2 và theo chủ đề.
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

Số lượng lúc tạo:

| A1 | A2 | B1 | B2 | Tổng |
| --- | --- | --- | --- | --- |
| 602 | 652 | 1.015 | 756 | 3.025 |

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
