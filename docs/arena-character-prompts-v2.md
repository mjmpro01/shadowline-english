# Prompt nhân vật Đấu trường, bản 2: 128 px, đánh áp sát

Bản 2 vẽ lại 24 nhân vật **nét gấp đôi** (khung 128 px thay vì 64 px) và thêm các
động tác cho lối đánh áp sát: **lao tới (dash)**, **combo 6 frame**, **bị hất
tung (air)** và **tuyệt chiêu 6 frame**. Thiết kế nhân vật giữ nguyên như bản 1
([`arena-character-prompts.md`](arena-character-prompts.md)). Khi chưa có hình
bản 2, app vẫn dùng hình 64 px hiện có, và trận đấu vẫn đánh áp sát.

Mỗi nhân vật cần **2 tờ**, vì một ảnh ChatGPT không đủ chỗ cho 37 frame ở cỡ lớn:

| Tờ | Khung mẫu | Hàng |
| --- | --- | --- |
| A | [`arena/character-template-128-a.png`](arena/character-template-128-a.png) | idle 4 · dash 4 · light 4 · heavy 6 · hit 2 |
| B | [`arena/character-template-128-b.png`](arena/character-template-128-b.png) | air 3 · ko 4 · win 4 · skill 6 |

## Cách làm

1. **Tờ A:** mở chat mới, tải lên sheet hiện tại của nhân vật (hoặc phần của họ
   trong ảnh lineup) và `character-template-128-a.png`, rồi dán **PROMPT A**.
2. **Tờ B:** mở chat mới, tải lên ảnh tờ A vừa tạo (để giữ đúng thiết kế) và
   `character-template-128-b.png`, rồi dán **PROMPT B**.
3. Gửi 2 ảnh cho Claude, mỗi ảnh một tin nhắn, đặt tên `<mã>-a.png` và
   `<mã>-b.png`. Claude cắt nền, căn chân, ghép sheet 128 px và kiểm tra.
4. Nên làm trước 2 nhân vật khởi đầu (`beggar`, `street_kid`), rồi các đối thủ
   ở tháp.

Nếu ảnh ra lệch (người to nhỏ khác nhau, tràn ô), nhắc lại: "same size in every
cell, feet on the dashed line, stay inside the cell".

**Luật chung:** chỉ học theo thể loại game đối kháng anime 2D. Không vẽ giống
nhân vật, trang phục hay chiêu thức của Naruto, Bleach hay bất kỳ game, anime
nào có sẵn.

## Từng nhân vật

### `beggar`

```
BEGGAR (Kẻ ăn mày) · Thường · tuyệt chiêu "Cú đấm liều mạng" (Đòn chí mạng)

TỜ A: tải lên (1) sheet hiện tại của nhân vật (characters/beggar) hoặc ảnh lineup, (2) character-template-128-a.png, dán PROMPT A.
TỜ B: mở chat mới, tải lên (1) ảnh tờ A vừa tạo, (2) character-template-128-b.png, dán PROMPT B.
Gửi cả 2 ảnh cho Claude, đặt tên beggar-a.png và beggar-b.png.

--- PROMPT A ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "Beggar", a man: a lean young man with messy dark hair, a torn and patched brown shirt, a rope belt, ragged dark shorts, barefoot. Weapon: bare fists wrapped in dirty cloth strips, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- idle-1..4: fighting-guard stance with the weapon ready, breathing (small up and down), loops.
- dash-1..4: a very fast dash forward: leans in low, legs stretched, cloth and hair streaming back; the 4 frames loop.
- light-1..4: a quick close-range strike with the weapon: wind-up, strike, follow-through, back to guard.
- heavy-1..6: a powerful 3-hit combo up close: strike, second strike, wind-up, a big launching uppercut or sweep, follow-through, recover.
- hit-1..2: struck hard: snaps backward, then staggers.

Plain pure-white background in every cell. No ground shadows.

--- PROMPT B ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "Beggar", a man: a lean young man with messy dark hair, a torn and patched brown shirt, a rope belt, ragged dark shorts, barefoot. Weapon: bare fists wrapped in dirty cloth strips, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- air-1..3: knocked into the air: thrown up and back, spinning mid-air, falling toward the ground.
- ko-1..4: knocked out: hits the ground, bounces, rolls, lies flat on the ground line with the weapon beside them.
- win-1..4: victory pose: raises the weapon in triumph, a small hop, a proud pose; loops.
- skill-1..6: the signature skill, big and cinematic: the signature skill "Desperate Fist": 1) crouches low and pulls one fist far back, dust swirling at his feet. 2) the fist glows a faint orange. 3) lunges forward with a huge straight punch. 4) an orange shockwave ring bursts from the fist. Glows, sparks and effects stay inside the cell. Spread these beats over 6 frames, with a held impact frame and a recovery frame at the end.

Plain pure-white background in every cell. No ground shadows.
```

### `street_kid`

```
STREET KID (Nhóc đường phố) · Thường · tuyệt chiêu "Ngắm chuẩn" (Tập trung)

TỜ A: tải lên (1) sheet hiện tại của nhân vật (characters/street_kid) hoặc ảnh lineup, (2) character-template-128-a.png, dán PROMPT A.
TỜ B: mở chat mới, tải lên (1) ảnh tờ A vừa tạo, (2) character-template-128-b.png, dán PROMPT B.
Gửi cả 2 ảnh cho Claude, đặt tên street_kid-a.png và street_kid-b.png.

--- PROMPT A ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "Street Kid", a woman: a teenage girl with a short messy bob, an oversized faded blue jacket, rolled-up brown trousers and sandals. Weapon: a wooden slingshot and a pouch of pebbles, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- idle-1..4: fighting-guard stance with the weapon ready, breathing (small up and down), loops.
- dash-1..4: a very fast dash forward: leans in low, legs stretched, cloth and hair streaming back; the 4 frames loop.
- light-1..4: a quick close-range strike with the weapon: wind-up, strike, follow-through, back to guard.
- heavy-1..6: a powerful 3-hit combo up close: strike, second strike, wind-up, a big launching uppercut or sweep, follow-through, recover.
- hit-1..2: struck hard: snaps backward, then staggers.

Plain pure-white background in every cell. No ground shadows.

--- PROMPT B ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "Street Kid", a woman: a teenage girl with a short messy bob, an oversized faded blue jacket, rolled-up brown trousers and sandals. Weapon: a wooden slingshot and a pouch of pebbles, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- air-1..3: knocked into the air: thrown up and back, spinning mid-air, falling toward the ground.
- ko-1..4: knocked out: hits the ground, bounces, rolls, lies flat on the ground line with the weapon beside them.
- win-1..4: victory pose: raises the weapon in triumph, a small hop, a proud pose; loops.
- skill-1..6: the signature skill, big and cinematic: the signature skill "Steady Aim": 1) kneels and pulls the slingshot band far back. 2) closes one eye, a small blue target ring appears in front of her. 3) releases: the pebble streaks forward with a blue trail. 4) stands up, a blue sparkle around her head. Glows, sparks and effects stay inside the cell. Spread these beats over 6 frames, with a held impact frame and a recovery frame at the end.

Plain pure-white background in every cell. No ground shadows.
```

### `fisherman`

```
FISHERMAN (Ngư phủ) · Thường · tuyệt chiêu "Mái chèo quật sóng" (Choáng)

TỜ A: tải lên (1) sheet hiện tại của nhân vật (characters/fisherman) hoặc ảnh lineup, (2) character-template-128-a.png, dán PROMPT A.
TỜ B: mở chat mới, tải lên (1) ảnh tờ A vừa tạo, (2) character-template-128-b.png, dán PROMPT B.
Gửi cả 2 ảnh cho Claude, đặt tên fisherman-a.png và fisherman-b.png.

--- PROMPT A ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "Fisherman", a man: a stocky middle-aged man with a short beard, an indigo work shirt, rolled-up trousers and a fishing net over one shoulder. Weapon: a long wooden oar, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- idle-1..4: fighting-guard stance with the weapon ready, breathing (small up and down), loops.
- dash-1..4: a very fast dash forward: leans in low, legs stretched, cloth and hair streaming back; the 4 frames loop.
- light-1..4: a quick close-range strike with the weapon: wind-up, strike, follow-through, back to guard.
- heavy-1..6: a powerful 3-hit combo up close: strike, second strike, wind-up, a big launching uppercut or sweep, follow-through, recover.
- hit-1..2: struck hard: snaps backward, then staggers.

Plain pure-white background in every cell. No ground shadows.

--- PROMPT B ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "Fisherman", a man: a stocky middle-aged man with a short beard, an indigo work shirt, rolled-up trousers and a fishing net over one shoulder. Weapon: a long wooden oar, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- air-1..3: knocked into the air: thrown up and back, spinning mid-air, falling toward the ground.
- ko-1..4: knocked out: hits the ground, bounces, rolls, lies flat on the ground line with the weapon beside them.
- win-1..4: victory pose: raises the weapon in triumph, a small hop, a proud pose; loops.
- skill-1..6: the signature skill, big and cinematic: the signature skill "Wave Slam": 1) raises the oar overhead with both hands. 2) water swirls around the oar blade. 3) slams the oar down: a splash wave rolls forward. 4) small yellow dizzy stars spark where the wave lands. Glows, sparks and effects stay inside the cell. Spread these beats over 6 frames, with a held impact frame and a recovery frame at the end.

Plain pure-white background in every cell. No ground shadows.
```

### `farmer`

```
FARMER (Nông dân) · Thường · tuyệt chiêu "Gặt lúa" (Liên hoàn)

TỜ A: tải lên (1) sheet hiện tại của nhân vật (characters/farmer) hoặc ảnh lineup, (2) character-template-128-a.png, dán PROMPT A.
TỜ B: mở chat mới, tải lên (1) ảnh tờ A vừa tạo, (2) character-template-128-b.png, dán PROMPT B.
Gửi cả 2 ảnh cho Claude, đặt tên farmer-a.png và farmer-b.png.

--- PROMPT A ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "Farmer", a woman: a sturdy young woman with a patterned headscarf, a brown work blouse, green trousers rolled to the knee and bare feet. Weapon: a curved sickle, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- idle-1..4: fighting-guard stance with the weapon ready, breathing (small up and down), loops.
- dash-1..4: a very fast dash forward: leans in low, legs stretched, cloth and hair streaming back; the 4 frames loop.
- light-1..4: a quick close-range strike with the weapon: wind-up, strike, follow-through, back to guard.
- heavy-1..6: a powerful 3-hit combo up close: strike, second strike, wind-up, a big launching uppercut or sweep, follow-through, recover.
- hit-1..2: struck hard: snaps backward, then staggers.

Plain pure-white background in every cell. No ground shadows.

--- PROMPT B ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "Farmer", a woman: a sturdy young woman with a patterned headscarf, a brown work blouse, green trousers rolled to the knee and bare feet. Weapon: a curved sickle, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- air-1..3: knocked into the air: thrown up and back, spinning mid-air, falling toward the ground.
- ko-1..4: knocked out: hits the ground, bounces, rolls, lies flat on the ground line with the weapon beside them.
- win-1..4: victory pose: raises the weapon in triumph, a small hop, a proud pose; loops.
- skill-1..6: the signature skill, big and cinematic: the signature skill "Harvest Sweep": 1) spins the sickle in a low arc. 2) first slash left to right with a green arc trail. 3) second rising slash with another green arc. 4) cut rice stalks scatter in the air around her. Glows, sparks and effects stay inside the cell. Spread these beats over 6 frames, with a held impact frame and a recovery frame at the end.

Plain pure-white background in every cell. No ground shadows.
```

### `porter`

```
PORTER (Phu khuân vác) · Thường · tuyệt chiêu "Gánh sức" (Hút máu)

TỜ A: tải lên (1) sheet hiện tại của nhân vật (characters/porter) hoặc ảnh lineup, (2) character-template-128-a.png, dán PROMPT A.
TỜ B: mở chat mới, tải lên (1) ảnh tờ A vừa tạo, (2) character-template-128-b.png, dán PROMPT B.
Gửi cả 2 ảnh cho Claude, đặt tên porter-a.png và porter-b.png.

--- PROMPT A ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "Porter", a man: a broad-shouldered man with a sleeveless grey vest, a towel around his neck, brown trousers and straw sandals. Weapon: a bamboo carrying pole, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- idle-1..4: fighting-guard stance with the weapon ready, breathing (small up and down), loops.
- dash-1..4: a very fast dash forward: leans in low, legs stretched, cloth and hair streaming back; the 4 frames loop.
- light-1..4: a quick close-range strike with the weapon: wind-up, strike, follow-through, back to guard.
- heavy-1..6: a powerful 3-hit combo up close: strike, second strike, wind-up, a big launching uppercut or sweep, follow-through, recover.
- hit-1..2: struck hard: snaps backward, then staggers.

Plain pure-white background in every cell. No ground shadows.

--- PROMPT B ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "Porter", a man: a broad-shouldered man with a sleeveless grey vest, a towel around his neck, brown trousers and straw sandals. Weapon: a bamboo carrying pole, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- air-1..3: knocked into the air: thrown up and back, spinning mid-air, falling toward the ground.
- ko-1..4: knocked out: hits the ground, bounces, rolls, lies flat on the ground line with the weapon beside them.
- win-1..4: victory pose: raises the weapon in triumph, a small hop, a proud pose; loops.
- skill-1..6: the signature skill, big and cinematic: the signature skill "Burden Shift": 1) spins the pole behind his back. 2) jabs the end of the pole forward. 3) red energy flows back along the pole into him. 4) flexes, small red sparks rising around him. Glows, sparks and effects stay inside the cell. Spread these beats over 6 frames, with a held impact frame and a recovery frame at the end.

Plain pure-white background in every cell. No ground shadows.
```

### `herb_girl`

```
HERB GATHERER (Cô hái thuốc) · Thường · tuyệt chiêu "Thuốc tiên" (Hồi máu)

TỜ A: tải lên (1) sheet hiện tại của nhân vật (characters/herb_girl) hoặc ảnh lineup, (2) character-template-128-a.png, dán PROMPT A.
TỜ B: mở chat mới, tải lên (1) ảnh tờ A vừa tạo, (2) character-template-128-b.png, dán PROMPT B.
Gửi cả 2 ảnh cho Claude, đặt tên herb_girl-a.png và herb_girl-b.png.

--- PROMPT A ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "Herb Gatherer", a woman: a slim girl with a long braid, a light green tunic, wide cream trousers and a small woven basket on her back. Weapon: a bottle gourd and a bundle of herbs, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- idle-1..4: fighting-guard stance with the weapon ready, breathing (small up and down), loops.
- dash-1..4: a very fast dash forward: leans in low, legs stretched, cloth and hair streaming back; the 4 frames loop.
- light-1..4: a quick close-range strike with the weapon: wind-up, strike, follow-through, back to guard.
- heavy-1..6: a powerful 3-hit combo up close: strike, second strike, wind-up, a big launching uppercut or sweep, follow-through, recover.
- hit-1..2: struck hard: snaps backward, then staggers.

Plain pure-white background in every cell. No ground shadows.

--- PROMPT B ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "Herb Gatherer", a woman: a slim girl with a long braid, a light green tunic, wide cream trousers and a small woven basket on her back. Weapon: a bottle gourd and a bundle of herbs, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- air-1..3: knocked into the air: thrown up and back, spinning mid-air, falling toward the ground.
- ko-1..4: knocked out: hits the ground, bounces, rolls, lies flat on the ground line with the weapon beside them.
- win-1..4: victory pose: raises the weapon in triumph, a small hop, a proud pose; loops.
- skill-1..6: the signature skill, big and cinematic: the signature skill "Healing Brew": 1) uncorks the gourd. 2) drinks from it while green leaves swirl around her. 3) a soft green glow spreads over her body. 4) flings the gourd forward: a green splash. Glows, sparks and effects stay inside the cell. Spread these beats over 6 frames, with a held impact frame and a recovery frame at the end.

Plain pure-white background in every cell. No ground shadows.
```

### `stick_fighter`

```
STICK FIGHTER (Võ sĩ gậy) · Hiếm · tuyệt chiêu "Gậy liên hoàn" (Liên hoàn)

TỜ A: tải lên (1) sheet hiện tại của nhân vật (characters/stick_fighter) hoặc ảnh lineup, (2) character-template-128-a.png, dán PROMPT A.
TỜ B: mở chat mới, tải lên (1) ảnh tờ A vừa tạo, (2) character-template-128-b.png, dán PROMPT B.
Gửi cả 2 ảnh cho Claude, đặt tên stick_fighter-a.png và stick_fighter-b.png.

--- PROMPT A ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "Stick Fighter", a man: a wiry man with short hair, a sleeveless black tunic, a red waist sash and wrapped shins. Weapon: a long wooden bo staff, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- idle-1..4: fighting-guard stance with the weapon ready, breathing (small up and down), loops.
- dash-1..4: a very fast dash forward: leans in low, legs stretched, cloth and hair streaming back; the 4 frames loop.
- light-1..4: a quick close-range strike with the weapon: wind-up, strike, follow-through, back to guard.
- heavy-1..6: a powerful 3-hit combo up close: strike, second strike, wind-up, a big launching uppercut or sweep, follow-through, recover.
- hit-1..2: struck hard: snaps backward, then staggers.

Plain pure-white background in every cell. No ground shadows.

--- PROMPT B ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "Stick Fighter", a man: a wiry man with short hair, a sleeveless black tunic, a red waist sash and wrapped shins. Weapon: a long wooden bo staff, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- air-1..3: knocked into the air: thrown up and back, spinning mid-air, falling toward the ground.
- ko-1..4: knocked out: hits the ground, bounces, rolls, lies flat on the ground line with the weapon beside them.
- win-1..4: victory pose: raises the weapon in triumph, a small hop, a proud pose; loops.
- skill-1..6: the signature skill, big and cinematic: the signature skill "Staff Flurry": 1) twirls the staff into a blurred circle. 2) thrusts it straight forward with a white impact flash. 3) sweeps it low with a second flash. 4) brings it down overhead with a third, bigger flash. Glows, sparks and effects stay inside the cell. Spread these beats over 6 frames, with a held impact frame and a recovery frame at the end.

Plain pure-white background in every cell. No ground shadows.
```

### `temple_monk`

```
TEMPLE MONK (Nhà sư) · Hiếm · tuyệt chiêu "Tâm an" (Hồi máu)

TỜ A: tải lên (1) sheet hiện tại của nhân vật (characters/temple_monk) hoặc ảnh lineup, (2) character-template-128-a.png, dán PROMPT A.
TỜ B: mở chat mới, tải lên (1) ảnh tờ A vừa tạo, (2) character-template-128-b.png, dán PROMPT B.
Gửi cả 2 ảnh cho Claude, đặt tên temple_monk-a.png và temple_monk-b.png.

--- PROMPT A ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "Temple Monk", a man: a calm shaved-head monk in an ochre robe draped over one shoulder, cloth leg wraps and sandals. Weapon: wooden prayer beads and open palms, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- idle-1..4: fighting-guard stance with the weapon ready, breathing (small up and down), loops.
- dash-1..4: a very fast dash forward: leans in low, legs stretched, cloth and hair streaming back; the 4 frames loop.
- light-1..4: a quick close-range strike with the weapon: wind-up, strike, follow-through, back to guard.
- heavy-1..6: a powerful 3-hit combo up close: strike, second strike, wind-up, a big launching uppercut or sweep, follow-through, recover.
- hit-1..2: struck hard: snaps backward, then staggers.

Plain pure-white background in every cell. No ground shadows.

--- PROMPT B ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "Temple Monk", a man: a calm shaved-head monk in an ochre robe draped over one shoulder, cloth leg wraps and sandals. Weapon: wooden prayer beads and open palms, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- air-1..3: knocked into the air: thrown up and back, spinning mid-air, falling toward the ground.
- ko-1..4: knocked out: hits the ground, bounces, rolls, lies flat on the ground line with the weapon beside them.
- win-1..4: victory pose: raises the weapon in triumph, a small hop, a proud pose; loops.
- skill-1..6: the signature skill, big and cinematic: the signature skill "Calm Mind": 1) presses his palms together, beads hanging from his hands. 2) a golden lotus circle appears under his feet. 3) golden light rises around his body. 4) pushes one palm forward: a golden wave. Glows, sparks and effects stay inside the cell. Spread these beats over 6 frames, with a held impact frame and a recovery frame at the end.

Plain pure-white background in every cell. No ground shadows.
```

### `fan_dancer`

```
IRON FAN DANCER (Vũ nữ quạt sắt) · Hiếm · tuyệt chiêu "Vũ điệu hoa" (Choáng)

TỜ A: tải lên (1) sheet hiện tại của nhân vật (characters/fan_dancer) hoặc ảnh lineup, (2) character-template-128-a.png, dán PROMPT A.
TỜ B: mở chat mới, tải lên (1) ảnh tờ A vừa tạo, (2) character-template-128-b.png, dán PROMPT B.
Gửi cả 2 ảnh cho Claude, đặt tên fan_dancer-a.png và fan_dancer-b.png.

--- PROMPT A ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "Iron Fan Dancer", a woman: an elegant woman with a hair bun held by a pin, a purple dress with side slits over black leggings and a pink sash. Weapon: a pair of folding steel war fans, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- idle-1..4: fighting-guard stance with the weapon ready, breathing (small up and down), loops.
- dash-1..4: a very fast dash forward: leans in low, legs stretched, cloth and hair streaming back; the 4 frames loop.
- light-1..4: a quick close-range strike with the weapon: wind-up, strike, follow-through, back to guard.
- heavy-1..6: a powerful 3-hit combo up close: strike, second strike, wind-up, a big launching uppercut or sweep, follow-through, recover.
- hit-1..2: struck hard: snaps backward, then staggers.

Plain pure-white background in every cell. No ground shadows.

--- PROMPT B ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "Iron Fan Dancer", a woman: an elegant woman with a hair bun held by a pin, a purple dress with side slits over black leggings and a pink sash. Weapon: a pair of folding steel war fans, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- air-1..3: knocked into the air: thrown up and back, spinning mid-air, falling toward the ground.
- ko-1..4: knocked out: hits the ground, bounces, rolls, lies flat on the ground line with the weapon beside them.
- win-1..4: victory pose: raises the weapon in triumph, a small hop, a proud pose; loops.
- skill-1..6: the signature skill, big and cinematic: the signature skill "Petal Dance": 1) spins with both fans open. 2) pink petals swirl around her. 3) flings both fans forward: a storm of petals. 4) yellow dizzy stars sparkle among the petals ahead of her. Glows, sparks and effects stay inside the cell. Spread these beats over 6 frames, with a held impact frame and a recovery frame at the end.

Plain pure-white background in every cell. No ground shadows.
```

### `forest_archer`

```
FOREST ARCHER (Cung thủ rừng) · Hiếm · tuyệt chiêu "Mắt diều hâu" (Tập trung)

TỜ A: tải lên (1) sheet hiện tại của nhân vật (characters/forest_archer) hoặc ảnh lineup, (2) character-template-128-a.png, dán PROMPT A.
TỜ B: mở chat mới, tải lên (1) ảnh tờ A vừa tạo, (2) character-template-128-b.png, dán PROMPT B.
Gửi cả 2 ảnh cho Claude, đặt tên forest_archer-a.png và forest_archer-b.png.

--- PROMPT A ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "Forest Archer", a woman: a lean woman in a hooded green cloak, a leather bracer, brown leggings and soft boots. Weapon: a wooden longbow and a quiver of arrows, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- idle-1..4: fighting-guard stance with the weapon ready, breathing (small up and down), loops.
- dash-1..4: a very fast dash forward: leans in low, legs stretched, cloth and hair streaming back; the 4 frames loop.
- light-1..4: a quick close-range strike with the weapon: wind-up, strike, follow-through, back to guard.
- heavy-1..6: a powerful 3-hit combo up close: strike, second strike, wind-up, a big launching uppercut or sweep, follow-through, recover.
- hit-1..2: struck hard: snaps backward, then staggers.

Plain pure-white background in every cell. No ground shadows.

--- PROMPT B ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "Forest Archer", a woman: a lean woman in a hooded green cloak, a leather bracer, brown leggings and soft boots. Weapon: a wooden longbow and a quiver of arrows, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- air-1..3: knocked into the air: thrown up and back, spinning mid-air, falling toward the ground.
- ko-1..4: knocked out: hits the ground, bounces, rolls, lies flat on the ground line with the weapon beside them.
- win-1..4: victory pose: raises the weapon in triumph, a small hop, a proud pose; loops.
- skill-1..6: the signature skill, big and cinematic: the signature skill "Hawk Eye": 1) draws the bow fully. 2) blue focus rings gather around the arrow tip. 3) releases a glowing blue arrow. 4) lowers the bow, a blue sparkle around her head. Glows, sparks and effects stay inside the cell. Spread these beats over 6 frames, with a held impact frame and a recovery frame at the end.

Plain pure-white background in every cell. No ground shadows.
```

### `blacksmith`

```
BLACKSMITH (Thợ rèn) · Hiếm · tuyệt chiêu "Búa nung đỏ" (Đòn chí mạng)

TỜ A: tải lên (1) sheet hiện tại của nhân vật (characters/blacksmith) hoặc ảnh lineup, (2) character-template-128-a.png, dán PROMPT A.
TỜ B: mở chat mới, tải lên (1) ảnh tờ A vừa tạo, (2) character-template-128-b.png, dán PROMPT B.
Gửi cả 2 ảnh cho Claude, đặt tên blacksmith-a.png và blacksmith-b.png.

--- PROMPT A ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "Blacksmith", a man: a broad man with a soot-smudged face, a headband, a leather apron over bare arms and thick gloves. Weapon: a heavy forge hammer, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- idle-1..4: fighting-guard stance with the weapon ready, breathing (small up and down), loops.
- dash-1..4: a very fast dash forward: leans in low, legs stretched, cloth and hair streaming back; the 4 frames loop.
- light-1..4: a quick close-range strike with the weapon: wind-up, strike, follow-through, back to guard.
- heavy-1..6: a powerful 3-hit combo up close: strike, second strike, wind-up, a big launching uppercut or sweep, follow-through, recover.
- hit-1..2: struck hard: snaps backward, then staggers.

Plain pure-white background in every cell. No ground shadows.

--- PROMPT B ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "Blacksmith", a man: a broad man with a soot-smudged face, a headband, a leather apron over bare arms and thick gloves. Weapon: a heavy forge hammer, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- air-1..3: knocked into the air: thrown up and back, spinning mid-air, falling toward the ground.
- ko-1..4: knocked out: hits the ground, bounces, rolls, lies flat on the ground line with the weapon beside them.
- win-1..4: victory pose: raises the weapon in triumph, a small hop, a proud pose; loops.
- skill-1..6: the signature skill, big and cinematic: the signature skill "Red-Hot Hammer": 1) hefts the hammer back, its head glowing red. 2) sparks fly from the hammer. 3) smashes it down. 4) a burst of embers and a big orange flash. Glows, sparks and effects stay inside the cell. Spread these beats over 6 frames, with a held impact frame and a recovery frame at the end.

Plain pure-white background in every cell. No ground shadows.
```

### `rope_dart`

```
ROPE DART WANDERER (Hiệp khách phi tiêu) · Hiếm · tuyệt chiêu "Móc dây" (Hút máu)

TỜ A: tải lên (1) sheet hiện tại của nhân vật (characters/rope_dart) hoặc ảnh lineup, (2) character-template-128-a.png, dán PROMPT A.
TỜ B: mở chat mới, tải lên (1) ảnh tờ A vừa tạo, (2) character-template-128-b.png, dán PROMPT B.
Gửi cả 2 ảnh cho Claude, đặt tên rope_dart-a.png và rope_dart-b.png.

--- PROMPT A ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "Rope Dart Wanderer", a man: a slim young man in dark teal travelling clothes, a scarf around his neck and wrapped forearms. Weapon: a rope dart: a small blade on a long red rope, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- idle-1..4: fighting-guard stance with the weapon ready, breathing (small up and down), loops.
- dash-1..4: a very fast dash forward: leans in low, legs stretched, cloth and hair streaming back; the 4 frames loop.
- light-1..4: a quick close-range strike with the weapon: wind-up, strike, follow-through, back to guard.
- heavy-1..6: a powerful 3-hit combo up close: strike, second strike, wind-up, a big launching uppercut or sweep, follow-through, recover.
- hit-1..2: struck hard: snaps backward, then staggers.

Plain pure-white background in every cell. No ground shadows.

--- PROMPT B ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "Rope Dart Wanderer", a man: a slim young man in dark teal travelling clothes, a scarf around his neck and wrapped forearms. Weapon: a rope dart: a small blade on a long red rope, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- air-1..3: knocked into the air: thrown up and back, spinning mid-air, falling toward the ground.
- ko-1..4: knocked out: hits the ground, bounces, rolls, lies flat on the ground line with the weapon beside them.
- win-1..4: victory pose: raises the weapon in triumph, a small hop, a proud pose; loops.
- skill-1..6: the signature skill, big and cinematic: the signature skill "Hook and Pull": 1) swings the dart in a circle overhead. 2) throws it forward on the rope. 3) yanks it back while red energy runs along the rope to him. 4) catches the dart, small red sparks rising around him. Glows, sparks and effects stay inside the cell. Spread these beats over 6 frames, with a held impact frame and a recovery frame at the end.

Plain pure-white background in every cell. No ground shadows.
```

### `swordswoman`

```
SWORDSWOMAN (Nữ kiếm khách) · Sử thi · tuyệt chiêu "Kiếm vũ ba thức" (Liên hoàn)

TỜ A: tải lên (1) sheet hiện tại của nhân vật (characters/swordswoman) hoặc ảnh lineup, (2) character-template-128-a.png, dán PROMPT A.
TỜ B: mở chat mới, tải lên (1) ảnh tờ A vừa tạo, (2) character-template-128-b.png, dán PROMPT B.
Gửi cả 2 ảnh cho Claude, đặt tên swordswoman-a.png và swordswoman-b.png.

--- PROMPT A ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "Swordswoman", a woman: a poised woman with a long high ponytail, sky-blue and white layered robes and a dark belt. Weapon: a straight double-edged sword with a blue tassel, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- idle-1..4: fighting-guard stance with the weapon ready, breathing (small up and down), loops.
- dash-1..4: a very fast dash forward: leans in low, legs stretched, cloth and hair streaming back; the 4 frames loop.
- light-1..4: a quick close-range strike with the weapon: wind-up, strike, follow-through, back to guard.
- heavy-1..6: a powerful 3-hit combo up close: strike, second strike, wind-up, a big launching uppercut or sweep, follow-through, recover.
- hit-1..2: struck hard: snaps backward, then staggers.

Plain pure-white background in every cell. No ground shadows.

--- PROMPT B ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "Swordswoman", a woman: a poised woman with a long high ponytail, sky-blue and white layered robes and a dark belt. Weapon: a straight double-edged sword with a blue tassel, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- air-1..3: knocked into the air: thrown up and back, spinning mid-air, falling toward the ground.
- ko-1..4: knocked out: hits the ground, bounces, rolls, lies flat on the ground line with the weapon beside them.
- win-1..4: victory pose: raises the weapon in triumph, a small hop, a proud pose; loops.
- skill-1..6: the signature skill, big and cinematic: the signature skill "Three-Form Sword": 1) draws and slashes in one motion with a blue arc. 2) spins and slashes again with a second blue arc. 3) thrusts forward with a long blue streak. 4) holds the finishing pose while the arcs fade. Glows, sparks and effects stay inside the cell. Spread these beats over 6 frames, with a held impact frame and a recovery frame at the end.

Plain pure-white background in every cell. No ground shadows.
```

### `spear_guard`

```
SPEAR GUARD (Vệ binh giáo) · Sử thi · tuyệt chiêu "Thương xuyên giáp" (Choáng)

TỜ A: tải lên (1) sheet hiện tại của nhân vật (characters/spear_guard) hoặc ảnh lineup, (2) character-template-128-a.png, dán PROMPT A.
TỜ B: mở chat mới, tải lên (1) ảnh tờ A vừa tạo, (2) character-template-128-b.png, dán PROMPT B.
Gửi cả 2 ảnh cho Claude, đặt tên spear_guard-a.png và spear_guard-b.png.

--- PROMPT A ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "Spear Guard", a man: a tall soldier in bronze lamellar armour, a red under-robe and a round helmet. Weapon: a long spear with a red tassel, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- idle-1..4: fighting-guard stance with the weapon ready, breathing (small up and down), loops.
- dash-1..4: a very fast dash forward: leans in low, legs stretched, cloth and hair streaming back; the 4 frames loop.
- light-1..4: a quick close-range strike with the weapon: wind-up, strike, follow-through, back to guard.
- heavy-1..6: a powerful 3-hit combo up close: strike, second strike, wind-up, a big launching uppercut or sweep, follow-through, recover.
- hit-1..2: struck hard: snaps backward, then staggers.

Plain pure-white background in every cell. No ground shadows.

--- PROMPT B ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "Spear Guard", a man: a tall soldier in bronze lamellar armour, a red under-robe and a round helmet. Weapon: a long spear with a red tassel, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- air-1..3: knocked into the air: thrown up and back, spinning mid-air, falling toward the ground.
- ko-1..4: knocked out: hits the ground, bounces, rolls, lies flat on the ground line with the weapon beside them.
- win-1..4: victory pose: raises the weapon in triumph, a small hop, a proud pose; loops.
- skill-1..6: the signature skill, big and cinematic: the signature skill "Piercing Lunge": 1) crouches with the spear drawn back. 2) a golden glint runs along the spearhead. 3) a long lunging thrust. 4) a shockwave ring with yellow stars at the spear tip. Glows, sparks and effects stay inside the cell. Spread these beats over 6 frames, with a held impact frame and a recovery frame at the end.

Plain pure-white background in every cell. No ground shadows.
```

### `twin_sabre`

```
TWIN SABRE (Song đao nữ) · Sử thi · tuyệt chiêu "Song đao huyết" (Hút máu)

TỜ A: tải lên (1) sheet hiện tại của nhân vật (characters/twin_sabre) hoặc ảnh lineup, (2) character-template-128-a.png, dán PROMPT A.
TỜ B: mở chat mới, tải lên (1) ảnh tờ A vừa tạo, (2) character-template-128-b.png, dán PROMPT B.
Gửi cả 2 ảnh cho Claude, đặt tên twin_sabre-a.png và twin_sabre-b.png.

--- PROMPT A ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "Twin Sabre", a woman: a fierce woman with short spiky hair, a crimson vest, black trousers and wrapped forearms. Weapon: two curved sabres, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- idle-1..4: fighting-guard stance with the weapon ready, breathing (small up and down), loops.
- dash-1..4: a very fast dash forward: leans in low, legs stretched, cloth and hair streaming back; the 4 frames loop.
- light-1..4: a quick close-range strike with the weapon: wind-up, strike, follow-through, back to guard.
- heavy-1..6: a powerful 3-hit combo up close: strike, second strike, wind-up, a big launching uppercut or sweep, follow-through, recover.
- hit-1..2: struck hard: snaps backward, then staggers.

Plain pure-white background in every cell. No ground shadows.

--- PROMPT B ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "Twin Sabre", a woman: a fierce woman with short spiky hair, a crimson vest, black trousers and wrapped forearms. Weapon: two curved sabres, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- air-1..3: knocked into the air: thrown up and back, spinning mid-air, falling toward the ground.
- ko-1..4: knocked out: hits the ground, bounces, rolls, lies flat on the ground line with the weapon beside them.
- win-1..4: victory pose: raises the weapon in triumph, a small hop, a proud pose; loops.
- skill-1..6: the signature skill, big and cinematic: the signature skill "Crimson Cross": 1) crosses both sabres in front of her. 2) dashes forward. 3) an X-shaped red slash. 4) red mist flows back into her. Glows, sparks and effects stay inside the cell. Spread these beats over 6 frames, with a held impact frame and a recovery frame at the end.

Plain pure-white background in every cell. No ground shadows.
```

### `chain_whip`

```
CHAIN WHIP (Roi xích) · Sử thi · tuyệt chiêu "Xích long" (Đòn chí mạng)

TỜ A: tải lên (1) sheet hiện tại của nhân vật (characters/chain_whip) hoặc ảnh lineup, (2) character-template-128-a.png, dán PROMPT A.
TỜ B: mở chat mới, tải lên (1) ảnh tờ A vừa tạo, (2) character-template-128-b.png, dán PROMPT B.
Gửi cả 2 ảnh cho Claude, đặt tên chain_whip-a.png và chain_whip-b.png.

--- PROMPT A ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "Chain Whip", a man: a muscular man with shaved sides and a short topknot, a grey-blue tunic and metal bracers. Weapon: a nine-section steel chain whip, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- idle-1..4: fighting-guard stance with the weapon ready, breathing (small up and down), loops.
- dash-1..4: a very fast dash forward: leans in low, legs stretched, cloth and hair streaming back; the 4 frames loop.
- light-1..4: a quick close-range strike with the weapon: wind-up, strike, follow-through, back to guard.
- heavy-1..6: a powerful 3-hit combo up close: strike, second strike, wind-up, a big launching uppercut or sweep, follow-through, recover.
- hit-1..2: struck hard: snaps backward, then staggers.

Plain pure-white background in every cell. No ground shadows.

--- PROMPT B ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "Chain Whip", a man: a muscular man with shaved sides and a short topknot, a grey-blue tunic and metal bracers. Weapon: a nine-section steel chain whip, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- air-1..3: knocked into the air: thrown up and back, spinning mid-air, falling toward the ground.
- ko-1..4: knocked out: hits the ground, bounces, rolls, lies flat on the ground line with the weapon beside them.
- win-1..4: victory pose: raises the weapon in triumph, a small hop, a proud pose; loops.
- skill-1..6: the signature skill, big and cinematic: the signature skill "Chain Dragon": 1) spins the chain around his body. 2) the chain glows silver. 3) cracks it forward in a long straight line. 4) a big white crack flash at its end. Glows, sparks and effects stay inside the cell. Spread these beats over 6 frames, with a held impact frame and a recovery frame at the end.

Plain pure-white background in every cell. No ground shadows.
```

### `war_drummer`

```
WAR DRUMMER (Chiến binh trống) · Sử thi · tuyệt chiêu "Trống trận" (Hồi máu)

TỜ A: tải lên (1) sheet hiện tại của nhân vật (characters/war_drummer) hoặc ảnh lineup, (2) character-template-128-a.png, dán PROMPT A.
TỜ B: mở chat mới, tải lên (1) ảnh tờ A vừa tạo, (2) character-template-128-b.png, dán PROMPT B.
Gửi cả 2 ảnh cho Claude, đặt tên war_drummer-a.png và war_drummer-b.png.

--- PROMPT A ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "War Drummer", a man: a big bearded man in a red-brown vest, gold armbands and wide dark trousers. Weapon: two drum mallets, with a small war drum on his back, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- idle-1..4: fighting-guard stance with the weapon ready, breathing (small up and down), loops.
- dash-1..4: a very fast dash forward: leans in low, legs stretched, cloth and hair streaming back; the 4 frames loop.
- light-1..4: a quick close-range strike with the weapon: wind-up, strike, follow-through, back to guard.
- heavy-1..6: a powerful 3-hit combo up close: strike, second strike, wind-up, a big launching uppercut or sweep, follow-through, recover.
- hit-1..2: struck hard: snaps backward, then staggers.

Plain pure-white background in every cell. No ground shadows.

--- PROMPT B ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "War Drummer", a man: a big bearded man in a red-brown vest, gold armbands and wide dark trousers. Weapon: two drum mallets, with a small war drum on his back, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- air-1..3: knocked into the air: thrown up and back, spinning mid-air, falling toward the ground.
- ko-1..4: knocked out: hits the ground, bounces, rolls, lies flat on the ground line with the weapon beside them.
- win-1..4: victory pose: raises the weapon in triumph, a small hop, a proud pose; loops.
- skill-1..6: the signature skill, big and cinematic: the signature skill "Battle Drum": 1) swings the drum around to his front. 2) beats it: rings of sound. 3) orange and green rings pulse outward. 4) roars, green sparks rising around him. Glows, sparks and effects stay inside the cell. Spread these beats over 6 frames, with a held impact frame and a recovery frame at the end.

Plain pure-white background in every cell. No ground shadows.
```

### `shadow_runner`

```
SHADOW RUNNER (Kẻ chạy bóng) · Sử thi · tuyệt chiêu "Ẩn bóng" (Tập trung)

TỜ A: tải lên (1) sheet hiện tại của nhân vật (characters/shadow_runner) hoặc ảnh lineup, (2) character-template-128-a.png, dán PROMPT A.
TỜ B: mở chat mới, tải lên (1) ảnh tờ A vừa tạo, (2) character-template-128-b.png, dán PROMPT B.
Gửi cả 2 ảnh cho Claude, đặt tên shadow_runner-a.png và shadow_runner-b.png.

--- PROMPT A ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "Shadow Runner", a woman: a slim woman in a dark charcoal hooded wrap, a cloth over her mouth and a long purple scarf. Weapon: two short knives and a smoke pouch, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- idle-1..4: fighting-guard stance with the weapon ready, breathing (small up and down), loops.
- dash-1..4: a very fast dash forward: leans in low, legs stretched, cloth and hair streaming back; the 4 frames loop.
- light-1..4: a quick close-range strike with the weapon: wind-up, strike, follow-through, back to guard.
- heavy-1..6: a powerful 3-hit combo up close: strike, second strike, wind-up, a big launching uppercut or sweep, follow-through, recover.
- hit-1..2: struck hard: snaps backward, then staggers.

Plain pure-white background in every cell. No ground shadows.

--- PROMPT B ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "Shadow Runner", a woman: a slim woman in a dark charcoal hooded wrap, a cloth over her mouth and a long purple scarf. Weapon: two short knives and a smoke pouch, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- air-1..3: knocked into the air: thrown up and back, spinning mid-air, falling toward the ground.
- ko-1..4: knocked out: hits the ground, bounces, rolls, lies flat on the ground line with the weapon beside them.
- win-1..4: victory pose: raises the weapon in triumph, a small hop, a proud pose; loops.
- skill-1..6: the signature skill, big and cinematic: the signature skill "Vanish": 1) throws the smoke pouch at her feet. 2) purple smoke hides her. 3) reappears mid-air slashing with both knives. 4) lands, a purple afterimage behind her. Glows, sparks and effects stay inside the cell. Spread these beats over 6 frames, with a held impact frame and a recovery frame at the end.

Plain pure-white background in every cell. No ground shadows.
```

### `thunder_monk`

```
THUNDER MONK (Sư sấm) · Huyền thoại · tuyệt chiêu "Lôi thần trượng" (Đòn chí mạng)

TỜ A: tải lên (1) sheet hiện tại của nhân vật (characters/thunder_monk) hoặc ảnh lineup, (2) character-template-128-a.png, dán PROMPT A.
TỜ B: mở chat mới, tải lên (1) ảnh tờ A vừa tạo, (2) character-template-128-b.png, dán PROMPT B.
Gửi cả 2 ảnh cho Claude, đặt tên thunder_monk-a.png và thunder_monk-b.png.

--- PROMPT A ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "Thunder Monk", a man: a tall old monk with a white beard, a dark blue robe and large golden beads. Weapon: an iron staff crackling with lightning, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- idle-1..4: fighting-guard stance with the weapon ready, breathing (small up and down), loops.
- dash-1..4: a very fast dash forward: leans in low, legs stretched, cloth and hair streaming back; the 4 frames loop.
- light-1..4: a quick close-range strike with the weapon: wind-up, strike, follow-through, back to guard.
- heavy-1..6: a powerful 3-hit combo up close: strike, second strike, wind-up, a big launching uppercut or sweep, follow-through, recover.
- hit-1..2: struck hard: snaps backward, then staggers.

Plain pure-white background in every cell. No ground shadows.

--- PROMPT B ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "Thunder Monk", a man: a tall old monk with a white beard, a dark blue robe and large golden beads. Weapon: an iron staff crackling with lightning, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- air-1..3: knocked into the air: thrown up and back, spinning mid-air, falling toward the ground.
- ko-1..4: knocked out: hits the ground, bounces, rolls, lies flat on the ground line with the weapon beside them.
- win-1..4: victory pose: raises the weapon in triumph, a small hop, a proud pose; loops.
- skill-1..6: the signature skill, big and cinematic: the signature skill "Thunder Staff": 1) raises the staff to the sky. 2) lightning strikes the staff. 3) slams the staff down. 4) a lightning bolt runs forward along the ground. Glows, sparks and effects stay inside the cell. Spread these beats over 6 frames, with a held impact frame and a recovery frame at the end.

Plain pure-white background in every cell. No ground shadows.
```

### `phoenix_archer`

```
PHOENIX ARCHER (Cung thủ phượng) · Huyền thoại · tuyệt chiêu "Tên phượng hoàng" (Hút máu)

TỜ A: tải lên (1) sheet hiện tại của nhân vật (characters/phoenix_archer) hoặc ảnh lineup, (2) character-template-128-a.png, dán PROMPT A.
TỜ B: mở chat mới, tải lên (1) ảnh tờ A vừa tạo, (2) character-template-128-b.png, dán PROMPT B.
Gửi cả 2 ảnh cho Claude, đặt tên phoenix_archer-a.png và phoenix_archer-b.png.

--- PROMPT A ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "Phoenix Archer", a woman: a proud woman in a red and gold feathered cloak, with feather ornaments in her hair. Weapon: a red-and-gold bow, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- idle-1..4: fighting-guard stance with the weapon ready, breathing (small up and down), loops.
- dash-1..4: a very fast dash forward: leans in low, legs stretched, cloth and hair streaming back; the 4 frames loop.
- light-1..4: a quick close-range strike with the weapon: wind-up, strike, follow-through, back to guard.
- heavy-1..6: a powerful 3-hit combo up close: strike, second strike, wind-up, a big launching uppercut or sweep, follow-through, recover.
- hit-1..2: struck hard: snaps backward, then staggers.

Plain pure-white background in every cell. No ground shadows.

--- PROMPT B ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "Phoenix Archer", a woman: a proud woman in a red and gold feathered cloak, with feather ornaments in her hair. Weapon: a red-and-gold bow, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- air-1..3: knocked into the air: thrown up and back, spinning mid-air, falling toward the ground.
- ko-1..4: knocked out: hits the ground, bounces, rolls, lies flat on the ground line with the weapon beside them.
- win-1..4: victory pose: raises the weapon in triumph, a small hop, a proud pose; loops.
- skill-1..6: the signature skill, big and cinematic: the signature skill "Phoenix Arrow": 1) draws the bow while wings of fire spread behind her. 2) the arrow becomes a small fire bird. 3) releases: the fire bird flies forward. 4) embers drift back into her. Glows, sparks and effects stay inside the cell. Spread these beats over 6 frames, with a held impact frame and a recovery frame at the end.

Plain pure-white background in every cell. No ground shadows.
```

### `jade_general`

```
JADE GENERAL (Tướng ngọc) · Huyền thoại · tuyệt chiêu "Ngọc trấn sơn" (Choáng)

TỜ A: tải lên (1) sheet hiện tại của nhân vật (characters/jade_general) hoặc ảnh lineup, (2) character-template-128-a.png, dán PROMPT A.
TỜ B: mở chat mới, tải lên (1) ảnh tờ A vừa tạo, (2) character-template-128-b.png, dán PROMPT B.
Gửi cả 2 ảnh cho Claude, đặt tên jade_general-a.png và jade_general-b.png.

--- PROMPT A ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "Jade General", a man: a clean-shaven general in jade-green scale armour with gold trim and a white cape (no long beard). Weapon: a halberd with a jade-green blade, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- idle-1..4: fighting-guard stance with the weapon ready, breathing (small up and down), loops.
- dash-1..4: a very fast dash forward: leans in low, legs stretched, cloth and hair streaming back; the 4 frames loop.
- light-1..4: a quick close-range strike with the weapon: wind-up, strike, follow-through, back to guard.
- heavy-1..6: a powerful 3-hit combo up close: strike, second strike, wind-up, a big launching uppercut or sweep, follow-through, recover.
- hit-1..2: struck hard: snaps backward, then staggers.

Plain pure-white background in every cell. No ground shadows.

--- PROMPT B ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "Jade General", a man: a clean-shaven general in jade-green scale armour with gold trim and a white cape (no long beard). Weapon: a halberd with a jade-green blade, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- air-1..3: knocked into the air: thrown up and back, spinning mid-air, falling toward the ground.
- ko-1..4: knocked out: hits the ground, bounces, rolls, lies flat on the ground line with the weapon beside them.
- win-1..4: victory pose: raises the weapon in triumph, a small hop, a proud pose; loops.
- skill-1..6: the signature skill, big and cinematic: the signature skill "Jade Mountain": 1) plants the halberd in the ground. 2) jade crystals rise from the ground around him. 3) a wide sweeping strike. 4) the crystals shatter forward with yellow stars. Glows, sparks and effects stay inside the cell. Spread these beats over 6 frames, with a held impact frame and a recovery frame at the end.

Plain pure-white background in every cell. No ground shadows.
```

### `wind_sage`

```
WIND SAGE (Hiền giả gió) · Huyền thoại · tuyệt chiêu "Gió lặng" (Tập trung)

TỜ A: tải lên (1) sheet hiện tại của nhân vật (characters/wind_sage) hoặc ảnh lineup, (2) character-template-128-a.png, dán PROMPT A.
TỜ B: mở chat mới, tải lên (1) ảnh tờ A vừa tạo, (2) character-template-128-b.png, dán PROMPT B.
Gửi cả 2 ảnh cho Claude, đặt tên wind_sage-a.png và wind_sage-b.png.

--- PROMPT A ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "Wind Sage", a woman: a serene woman with long silver hair and flowing pale cyan robes. Weapon: a large white feather fan, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- idle-1..4: fighting-guard stance with the weapon ready, breathing (small up and down), loops.
- dash-1..4: a very fast dash forward: leans in low, legs stretched, cloth and hair streaming back; the 4 frames loop.
- light-1..4: a quick close-range strike with the weapon: wind-up, strike, follow-through, back to guard.
- heavy-1..6: a powerful 3-hit combo up close: strike, second strike, wind-up, a big launching uppercut or sweep, follow-through, recover.
- hit-1..2: struck hard: snaps backward, then staggers.

Plain pure-white background in every cell. No ground shadows.

--- PROMPT B ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "Wind Sage", a woman: a serene woman with long silver hair and flowing pale cyan robes. Weapon: a large white feather fan, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- air-1..3: knocked into the air: thrown up and back, spinning mid-air, falling toward the ground.
- ko-1..4: knocked out: hits the ground, bounces, rolls, lies flat on the ground line with the weapon beside them.
- win-1..4: victory pose: raises the weapon in triumph, a small hop, a proud pose; loops.
- skill-1..6: the signature skill, big and cinematic: the signature skill "Still Wind": 1) opens the fan. 2) wind spirals around her. 3) waves the fan: a gust full of leaves. 4) floats a little above the ground, cyan sparkles around her. Glows, sparks and effects stay inside the cell. Spread these beats over 6 frames, with a held impact frame and a recovery frame at the end.

Plain pure-white background in every cell. No ground shadows.
```

### `dragon_dancer`

```
DRAGON DANCER (Vũ sư rồng) · Huyền thoại · tuyệt chiêu "Rồng múa" (Liên hoàn)

TỜ A: tải lên (1) sheet hiện tại của nhân vật (characters/dragon_dancer) hoặc ảnh lineup, (2) character-template-128-a.png, dán PROMPT A.
TỜ B: mở chat mới, tải lên (1) ảnh tờ A vừa tạo, (2) character-template-128-b.png, dán PROMPT B.
Gửi cả 2 ảnh cho Claude, đặt tên dragon_dancer-a.png và dragon_dancer-b.png.

--- PROMPT A ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "Dragon Dancer", a man: a young man in a red and gold festival outfit with flowing ribbons. Weapon: a staff topped with a carved dragon head, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- idle-1..4: fighting-guard stance with the weapon ready, breathing (small up and down), loops.
- dash-1..4: a very fast dash forward: leans in low, legs stretched, cloth and hair streaming back; the 4 frames loop.
- light-1..4: a quick close-range strike with the weapon: wind-up, strike, follow-through, back to guard.
- heavy-1..6: a powerful 3-hit combo up close: strike, second strike, wind-up, a big launching uppercut or sweep, follow-through, recover.
- hit-1..2: struck hard: snaps backward, then staggers.

Plain pure-white background in every cell. No ground shadows.

--- PROMPT B ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "Dragon Dancer", a man: a young man in a red and gold festival outfit with flowing ribbons. Weapon: a staff topped with a carved dragon head, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- air-1..3: knocked into the air: thrown up and back, spinning mid-air, falling toward the ground.
- ko-1..4: knocked out: hits the ground, bounces, rolls, lies flat on the ground line with the weapon beside them.
- win-1..4: victory pose: raises the weapon in triumph, a small hop, a proud pose; loops.
- skill-1..6: the signature skill, big and cinematic: the signature skill "Dragon Dance": 1) spins the staff, ribbons trailing. 2) a golden dragon outline coils around him. 3) a first strike forward. 4) a second strike: the golden dragon bursts forward. Glows, sparks and effects stay inside the cell. Spread these beats over 6 frames, with a held impact frame and a recovery frame at the end.

Plain pure-white background in every cell. No ground shadows.
```

### `tower_master`

```
TOWER MASTER (Chủ tháp) · Huyền thoại · tuyệt chiêu "Tâm pháp" (Hồi máu)

TỜ A: tải lên (1) sheet hiện tại của nhân vật (characters/tower_master) hoặc ảnh lineup, (2) character-template-128-a.png, dán PROMPT A.
TỜ B: mở chat mới, tải lên (1) ảnh tờ A vừa tạo, (2) character-template-128-b.png, dán PROMPT B.
Gửi cả 2 ảnh cho Claude, đặt tên tower_master-a.png và tower_master-b.png.

--- PROMPT A ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "Tower Master", a man: a calm older man with a grey topknot, a black and gold robe and soft black shoes. Weapon: a pair of hook swords, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- idle-1..4: fighting-guard stance with the weapon ready, breathing (small up and down), loops.
- dash-1..4: a very fast dash forward: leans in low, legs stretched, cloth and hair streaming back; the 4 frames loop.
- light-1..4: a quick close-range strike with the weapon: wind-up, strike, follow-through, back to guard.
- heavy-1..6: a powerful 3-hit combo up close: strike, second strike, wind-up, a big launching uppercut or sweep, follow-through, recover.
- hit-1..2: struck hard: snaps backward, then staggers.

Plain pure-white background in every cell. No ground shadows.

--- PROMPT B ---
Draw the character from the first image in EVERY labelled cell of the second image (the template), as an animation sheet. Keep the template exactly as it is: the same canvas, cells and purple labels. Draw nothing outside the cells and add no other text.

CHARACTER, identical in every cell: "Tower Master", a man: a calm older man with a grey topknot, a black and gold robe and soft black shoes. Weapon: a pair of hook swords, always in hand (except when knocked out).
STYLE: high-quality 2D anime fighting-game sprite, crisp pixel art as if drawn on a 128x128 pixel grid and enlarged with hard square pixels; no blur; clean 1-pixel dark outline; rich but limited palette (about 40 colours) with clear light and shadow; dynamic, exaggerated anime fighting poses with speed and weight; 3/4 side view FACING RIGHT; full body; plain pure-white background. An ORIGINAL character: not resembling Naruto, Bleach, Street Fighter or any existing game, anime or film character, and keep the same design as the reference image.
PLACEMENT: in every cell the character is the same size: standing, the head reaches the dotted line and the feet are on the dashed ground line, centred on the small vertical mark. In 'air' frames the body may leave the ground but stays inside the cell. Attacks, effects and the weapon stay inside the cell. Nothing crosses into another cell.

ROWS (each labelled cell is one frame, left to right):
- air-1..3: knocked into the air: thrown up and back, spinning mid-air, falling toward the ground.
- ko-1..4: knocked out: hits the ground, bounces, rolls, lies flat on the ground line with the weapon beside them.
- win-1..4: victory pose: raises the weapon in triumph, a small hop, a proud pose; loops.
- skill-1..6: the signature skill, big and cinematic: the signature skill "Master's Breath": 1) crosses the hook swords. 2) takes a deep breath, a gold aura around him. 3) spins the hooks, gold rings around him. 4) gold sparks rise around him. Glows, sparks and effects stay inside the cell. Spread these beats over 6 frames, with a held impact frame and a recovery frame at the end.

Plain pure-white background in every cell. No ground shadows.
```
