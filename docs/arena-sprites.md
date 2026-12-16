# Hình cho Đấu trường: nhân vật vẽ nguyên con

Tài liệu này dành cho người vẽ (hoặc tạo) hình nhân vật cho Đấu trường. App vẫn
chạy khi chưa có hình nào, vì nhân vật được vẽ tạm bằng SVG theo màu và kiểu vũ
khí của họ. Khi có file của nhân vật nào, app tự dùng hình thật cho nhân vật đó.

Nhân vật, trang phục và phong cách phải là **của riêng Shadowline**: không lấy
nhân vật, hình, tên hay logo của game khác.

Tạo hình bằng AI? Xem [`arena-character-prompts-v2.md`](arena-character-prompts-v2.md):
prompt cho 24 nhân vật ở khung 128 px và hai khung mẫu
[`arena/character-template-128-a.png`](arena/character-template-128-a.png),
[`arena/character-template-128-b.png`](arena/character-template-128-b.png).
Sơ đồ khung của bộ hình hiện tại (vị trí từng frame) ở
`app/art/arena-sprite-layout.json`.

## 1. Mỗi nhân vật là một hình nguyên con

Có 24 nhân vật, 4 bậc × 6 (xem `server/internal/arena/characters.go`). Mỗi
người được vẽ **nguyên con, cầm sẵn vũ khí**, trong một sheet. Không có lớp tóc,
áo hay đồ chồng lên nhau.

- Khung **128 × 128 px, pixel art**, PNG nền trong suốt. App phóng to bằng pixel
  vuông sắc nét. (Khung 64 × 64 hoặc 256 × 256 vẫn được nhận, nhưng mọi file
  phải cùng một cỡ.)
- **Chân chạm đất ở y = 120** (±1), giữa người ở **x = 64**.
- Nhân vật **quay mặt sang phải**. App tự lật khi cần quay trái.
- Đứng thẳng, nhân vật cao khoảng 96–104 px, để chừa chỗ cho vũ khí và hiệu ứng.
  Không có gì được ra ngoài khung.

## 2. Sheet: 9 hàng động tác, mỗi hàng tối đa 6 frame

Mỗi hàng là một động tác, mỗi cột là một frame, theo đúng thứ tự dưới đây. Một
sheet khung 128 rộng **768 px** và cao **1152 px**. Ô thừa ở các hàng ngắn
**phải để trống**.

| Hàng | Động tác | Tên frame | Frame | fps | Chạy | Ghi chú |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | `idle` | `idle-1..4` | 4 | 6 | lặp | Đứng thủ, thở |
| 1 | `dash` | `dash-1..4` | 4 | 14 | lặp | Lao tới; được rời đất |
| 2 | `light` | `light-1..4` | 4 | 14 | một lần | Đòn nhanh áp sát |
| 3 | `heavy` | `heavy-1..6` | 6 | 14 | một lần | Combo 3 đòn, cú cuối hất tung |
| 4 | `hit` | `hit-1..2` | 2 | 10 | một lần | Trúng đòn, giật lùi |
| 5 | `air` | `air-1..3` | 3 | 9 | một lần | Bị hất lên không, xoay, rơi xuống |
| 6 | `ko` | `ko-1..4` | 4 | 8 | một lần, giữ frame cuối | Gục, nằm xuống; đang ngã thì chân được rời đất |
| 7 | `win` | `win-1..4` | 4 | 8 | lặp | Ăn mừng, được nhảy lên |
| 8 | `special` | `skill-1..6` | 6 | 12 | một lần | **Tuyệt chiêu riêng** của nhân vật; được rời đất |

Tổng cộng **37 frame mỗi nhân vật**. `walk` (di chuyển trong trận) dùng hàng
`dash`; `block` (đỡ đòn) mượn `idle`. Trận đấu đánh áp sát
(`app/src/lib/choreo.ts`): lao tới bằng `dash`, combo bằng `light`/`heavy`,
người bị hất tung vẽ bằng `air`. Lúc tung tuyệt chiêu, app còn thêm một quầng
sáng theo màu của loại tuyệt chiêu (chí mạng cam, hồi máu xanh lá, hút máu đỏ,
choáng vàng, tập trung xanh dương).

### Một tư thế, sheet, hay cả hai

Mỗi nhân vật có thể có:
- **một tư thế**: `characters/{mã}.png`, một khung đứng thủ. App dùng khung ấy
  cho mọi động tác và tự làm chuyển động bằng CSS;
- **một sheet**: `characters/{mã}.sheet.png`, đủ 37 frame, hoạt hình từng frame;
- **hoặc cả hai, đặt cạnh nhau**: sheet được ưu tiên.

## 3. Làm sheet từ từng frame

Cắt (hoặc vẽ) từng frame thành một PNG riêng, đặt theo nhân vật và tên frame:

```
app/art/arena-frames/characters/beggar/idle-1.png … dash-4.png … air-3.png … win-4.png, skill-1.png … skill-6.png
```

rồi ghép:

```sh
cd app && npm run arena:sheet                          # mọi nhân vật
cd app && npm run arena:sheet -- characters/beggar     # một nhân vật
```

Lệnh này ghi `app/public/arena/characters/{mã}.sheet.png`. Frame thiếu được để
trống và có cảnh báo; frame ngoài bảng ở mục 2 bị từ chối. Thư mục
`app/art/arena-frames/` được giữ trong repo làm bản gốc để sửa về sau.

Ảnh do AI tạo trên khung mẫu thì gửi cho Claude: Claude cắt nền, đưa về
cùng tỉ lệ, căn chân lên vạch đất, ghép sheet và kiểm tra.

## 4. Khai báo và kiểm tra

```sh
cd app && npm run arena:manifest
```

Script đọc từng PNG trong `public/arena/characters/`, kiểm tra rồi ghi
`app/public/arena/manifest.json`. Không cần viết tay. Các kiểm tra:

- **Cỡ:** một tư thế phải là 128 × 128 (hoặc 64 × 64, 256 × 256), sheet phải là
  768 × 1152 (hoặc 384 × 576, 1536 × 2304), và mọi file cùng một cỡ khung.
- **Từng frame:** đủ frame mỗi hàng, không có hình ở ô thừa, và **chân trên vạch
  đất** (±1 px; `dash`, `ko`, `win` và `special` được rời mặt đất nhưng không
  được lún xuống; `air` ở hẳn trên không).
- **Trong suốt:** báo nếu file không có kênh alpha.
- **Còn thiếu:** liệt kê nhân vật chưa có hình, và nhân vật chưa có sheet.

Lỗi được ghi kèm tên file, động tác và số frame, ví dụ
`characters/beggar.sheet.png: heavy frame 3 chân ở y=112, phải ở y=120 (±1)`. Khi
còn lỗi, manifest không được ghi.

## 5. Đối thủ

Mười lăm đối thủ của tháp là **chính các nhân vật này** (xem
`server/internal/arena/tower.go`), nên khi một nhân vật có hình thì đối thủ ấy
cũng có. Tầng 13 ("Bóng gương") luôn vẽ giống nhân vật người chơi đang dùng.
Bóng của người học khác vẽ theo nhân vật của họ.

## 5b. Nền trận đấu

Mỗi chặng tháp có một nền riêng, và đấu với người có sàn đấu riêng:

| Nền | File | Dùng cho |
| --- | --- | --- |
| Chợ ven sông | `public/arena/stages/market.png` | tầng 1–5 |
| Đền trên núi | `public/arena/stages/temple.png` | tầng 6–10 |
| Đỉnh tháp | `public/arena/stages/tower.png` | tầng 11–15 |
| Sàn đấu | `public/arena/stages/arena.png` | đấu với bóng người khác |

- Ảnh rộng gấp **3 lần** cao, ít nhất **384×128** (ảnh tạo ra ~2000×667 được
  thu về 384×128, 32 màu, để hợp với nhân vật pixel). Ảnh gốc để ở
  `art/arena-stages/`.
- Dải đất phẳng ở ~20% dưới cùng: chân võ sĩ đứng trên đó. Không người, không chữ.
- Trang tự phủ một lớp mờ nhẹ để võ sĩ nổi lên; tầng trùm (5, 10, 15) tối hơn.
  Điện thoại cắt bớt hai bên.
- Chạy `npm run arena:manifest`: nền sai tỉ lệ là lỗi; nền chưa có chỉ được liệt
  kê, trận đó dùng nền mặc định.

## 6. Gợi ý khi vẽ

- Giữ nhân vật cùng cỡ ở mọi frame, chân trên vạch đất. Đòn đánh có thể vươn ra
  trước, KO nằm xuống đất, nhưng không được ra ngoài khung.
- Bậc càng cao càng nổi bật về màu và hiệu ứng: Thường giản dị, Huyền thoại rực rỡ.
- Tối ưu PNG (pngquant/oxipng) trước khi nộp. Script đọc được PNG 8-bit kiểu
  bảng màu của pngquant.
