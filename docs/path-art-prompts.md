# Prompt tạo hình cho Lộ trình

Bộ prompt để tự tạo hình minh hoạ cho Lộ trình (chặng, bài, linh vật) bằng một công cụ tạo ảnh AI
(ví dụ ChatGPT). Hướng dẫn viết bằng tiếng Việt; prompt để nguyên tiếng Anh vì công cụ hiểu tốt hơn.

## Cách làm

1. **Mở một cuộc trò chuyện mới** cho mỗi nhóm hình (A, B, C, D bên dưới), để phong cách trong nhóm
   giống nhau.
2. **Dán khối "Phong cách chung"** vào đầu cuộc trò chuyện, rồi dán từng prompt của nhóm.
3. **Nhóm C (linh vật):** tải ảnh `hiep-si-tham-chieu.png` lên cùng prompt, để hiệp sĩ giống hệt
   linh vật đang có trong app.
4. Mỗi hình tạo 2–3 lần và giữ lại bản đẹp nhất. Tải về **PNG nền trong suốt**, đặt tên đúng như ghi
   bên dưới.
5. Gửi tất cả cho mình **trong một file zip** (hoặc từng ảnh, mỗi ảnh một tin nhắn, sau khi mình trả
   lời xong). Mình sẽ cắt nền, thu nhỏ, nén WebP và gắn vào app.

**Lưu ý:**
- Hình phải là thiết kế riêng: không giống Duolingo (không cú, không con đường xanh kiểu Duolingo)
  hay bất kỳ app hoặc game nào đã có.
- **Không có chữ** trong hình. Chữ do app hiển thị, để đổi được Việt/Anh.
- Kiểm tra điều khoản của công cụ cho phép dùng hình trong sản phẩm của bạn.

## Phong cách chung (dán vào mọi prompt)

```
Style: cute, warm storybook cartoon in the same style as the attached knight mascot (when attached):
thick dark-brown outlines, soft cel shading, rounded shapes, slightly chibi proportions.
Warm earthy palette on a cream world: cream #f7f0e1, deep teal-green #2a7353, leaf green #3f9d6f,
amber gold #e0a526, burnt orange #d9772b, dark brown #2b2119.
Original design, not resembling Duolingo or any existing app or game. No text, no letters,
no numbers, no watermark. Transparent background unless the prompt says otherwise.
```

## Câu chuyện của Lộ trình

Sáu chặng là hành trình của chú hiệp sĩ nhỏ (linh vật Shadowline), từ ngôi làng dưới chân đồi đến
toà tháp trên đỉnh núi. Mỗi chặng có một màu riêng, trùng với màu huy hiệu đang dùng trong app.

| Chặng | Màu | Nơi chốn |
| --- | --- | --- |
| Zero (A0) | xanh lá non #8bc34a | cổng làng lúc bình minh |
| A1 | xanh ngọc #4fb6c9 | cây cầu gỗ qua suối |
| A2 | xanh dương #5b8def | đường rừng có đèn lồng |
| B1 | tím #9b6bea | phố chợ ven sông lúc hoàng hôn |
| B2 | cam đất #ea7b4b | đèo núi và pháo đài đá |
| Hero | vàng kim #f5c542 | toà tháp trên đỉnh núi, mặt trời mọc |

---

## A. Huy hiệu chặng (6 hình, 1024×1024, nền trong suốt)

Dùng ở thẻ chọn trình độ, giữa vòng tiến độ và đầu mỗi chặng. Sáu huy hiệu cùng một khung tròn, chỉ
khác cảnh bên trong và màu viền.

**Prompt khung chung (dán trước mỗi prompt A1–A6):**
```
A round badge emblem, centered, filling 90% of a square canvas, transparent background.
A thick rounded medallion frame in {COLOR} with a thin gold inner ring and a soft drop shadow
under it. Inside the medallion, a tiny storybook scene, simple and readable at 64 px.
Same frame shape, thickness and lighting as the other badges in this set.
```

| File | {COLOR} | Cảnh bên trong (dán sau khung) |
| --- | --- | --- |
| `stage-zero.png` | fresh leaf green #8bc34a | `Scene: a small wooden village gate with a lantern, a dirt path starting through it, a green sprout beside the path, sunrise sky.` |
| `stage-a1.png` | turquoise #4fb6c9 | `Scene: a little arched wooden bridge over a sparkling stream, round stones, a few reeds.` |
| `stage-a2.png` | soft blue #5b8def | `Scene: a forest trail between rounded trees, small paper lanterns hanging along the path, fireflies.` |
| `stage-b1.png` | violet #9b6bea | `Scene: a riverside market street at dusk, two tiny stalls with awnings, a boat on the river, warm windows.` |
| `stage-b2.png` | burnt orange #ea7b4b | `Scene: a winding mountain pass up to a small stone fortress gate, a banner on top, clouds below.` |
| `stage-hero.png` | gold #f5c542 | `Scene: a tall tower on a mountain peak with a waving pennant, a big rising sun with rays behind it, sparkles. The most ornate of the set.` |

## B. Tranh chặng (6 hình, 1536×512, có nền)

Dải tranh ngang ở đầu mỗi chặng trên trang chính và trên bản đồ. Cảnh giống huy hiệu nhưng rộng hơn.

**Prompt khung chung:**
```
A wide 3:1 landscape illustration, 1536x512, full-bleed background (not transparent).
Soft, calm and slightly muted so white and dark text can sit on top of the LEFT third:
keep the left third simple (sky or soft ground), put the main subject in the right two thirds.
Gentle depth: foreground, middle ground, distant background. No characters, no text.
Main colour accent: {COLOR}.
```

| File | {COLOR} | Cảnh |
| --- | --- | --- |
| `banner-zero.png` | #8bc34a | `A quiet village at sunrise: thatched cottages, a wooden gate, a dirt path leading right toward green hills, a sprout field.` |
| `banner-a1.png` | #4fb6c9 | `A sparkling stream crossed by an arched wooden bridge, meadow flowers, the path continuing into the distance.` |
| `banner-a2.png` | #5b8def | `A forest trail in early evening, paper lanterns on ropes between trees, fireflies, blue shadows.` |
| `banner-b1.png` | #9b6bea | `A riverside market town at dusk, stalls with awnings, lanterns, boats, a stone bridge, violet sky.` |
| `banner-b2.png` | #ea7b4b | `A mountain pass with a winding road up to a stone fortress, autumn trees, clouds in the valley.` |
| `banner-hero.png` | #f5c542 | `A great tower on a mountain summit at sunrise, golden light, banners, a sea of clouds below, triumphant mood.` |

## C. Hiệp sĩ theo từng bước (8 hình, 1024×1024, nền trong suốt)

Hiện ở mỗi bước của bài học và màn kết quả. **Tải lên `hiep-si-tham-chieu.png` kèm mỗi prompt.**

**Prompt khung chung:**
```
The exact same character as the attached knight mascot: chibi knight in teal-green rounded armour
with gold trim and rivets, a big curly golden-orange plume on top, big round visor showing two big brown eyes, burnt-orange scarf and cape,
small wooden sword. Same proportions, colours, outline thickness and sticker-style white border.
Full body, centered, feet near the bottom, transparent background. Pose: {POSE}.
```

| File | Dùng ở | {POSE} |
| --- | --- | --- |
| `knight-hello.png` | chọn trình độ, chào mừng | `waving hello with one hand, the other hand on the sword hilt, cheerful` |
| `knight-words.png` | bước Từ mới | `holding an open book with both hands, looking at it curiously` |
| `knight-tip.png` | bước Mẹo | `one finger raised as if explaining, a small glowing lightbulb above the helmet` |
| `knight-listen.png` | bước Nghe & nói | `wearing big round headphones over the helmet, one hand cupped near the visor, small sound waves` |
| `knight-write.png` | bước Chép chính tả | `writing with a large feather quill on a small scroll, focused` |
| `knight-cheer.png` | qua bài | `jumping with both arms raised, little gold stars bursting around` |
| `knight-trophy.png` | qua thi chặng | `holding a golden trophy cup high over the head, cape flowing, proud` |
| `knight-retry.png` | chưa qua | `sitting on the ground, a small bandage on the helmet, smiling bravely and giving a thumbs up` |

## D. Rương thi chặng (2 hình, 1024×1024, nền trong suốt)

Biểu tượng của bài thi cuối mỗi chặng trên con đường.

```
A single treasure chest icon, centered, filling 80% of the canvas, transparent background.
Wooden chest with teal-green metal bands and gold corners and a gold lock, soft drop shadow.
Readable at 48 px.
```

| File | Thêm vào prompt |
| --- | --- |
| `chest-closed.png` | `Closed and locked.` |
| `chest-open.png` | `Lid open, golden light and a few gold stars and coins spilling out.` |

---

## Khi nhận được hình (phần của mình)

- **Xử lý hình:**
  - Cắt nền, thu về kích thước dùng thực tế: huy hiệu 256 px, tranh chặng 1200×400, hiệp sĩ 512 px,
    rương 192 px.
  - Nén WebP và đặt vào `app/public/path/`.
- **Gắn vào app:**
  - huy hiệu thay vòng tròn màu ở thẻ chọn trình độ, vòng tiến độ và đầu chặng;
  - tranh chặng làm dải đầu chặng;
  - hiệp sĩ đứng cạnh từng bước của bài và ở màn kết quả;
  - rương thay nút thi trên con đường.
- **Thiếu hình nào thì app vẫn hiện như bây giờ.**
- Kiểm tra trên máy tính và điện thoại, chụp ảnh gửi bạn xem, rồi mới mở PR.
