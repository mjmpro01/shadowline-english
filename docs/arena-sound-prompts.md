# Prompt tạo âm thanh cho Đấu trường (bản 2: đánh áp sát)

Trận đấu giờ đánh áp sát theo kiểu game đối kháng anime 2D: lao vào, đánh
chuỗi đòn, hất tung, chiêu cuối liên hoàn. Mọi âm hiện được tạo bằng Web Audio
trong `app/src/lib/sfx.ts`. Tài liệu này là bộ prompt để bạn tạo **file âm thanh
thật** bằng công cụ AI. Âm nào có file thì app phát file, âm nào chưa có thì
vẫn dùng âm tự tạo, nên có thể gửi dần.

## Cách làm

1. Dùng một công cụ tạo hiệu ứng âm thanh từ chữ, ví dụ **ElevenLabs Sound
   Effects** hoặc **Stable Audio**. Kiểm tra điều khoản: âm thanh phải được phép
   dùng trong app phát hành (thường cần gói trả phí).
2. Mỗi âm: dán **dòng phong cách chung**, rồi dán prompt riêng của âm đó. Đặt độ
   dài theo gợi ý nếu công cụ cho chỉnh.
3. Tạo 3–4 bản cho mỗi âm, giữ bản hay nhất, tải về dạng MP3 hoặc WAV và **đặt
   đúng tên file** như bảng dưới.
4. Nén tất cả vào một file zip rồi gửi. Bên app sẽ cắt khoảng lặng, cân âm
   lượng, nén thành MP3 mono nhỏ và đặt vào `app/public/arena/sfx/`. Lệnh
   `npm run arena:manifest` liệt kê các âm đã có.

Luật chung:
- **Không lời nói, không tiếng hô, không nhạc nền.** Chỉ có hiệu ứng.
- Không đặt tên theo, cũng không bắt chước âm thanh của game hay anime có sẵn.

## Dòng phong cách chung (dán trước mỗi prompt)

```
Sound effect for an original 2D anime-style fighting game. Punchy, cinematic and clean, starts instantly, no music, no voice, no words, no shouting, short tail, mono.
```

## Đánh áp sát (cần có)

| File | Khi nào | Prompt | Độ dài |
| --- | --- | --- | --- |
| `dash.mp3` | lao tới, biến mất ra sau lưng | `A very fast air whoosh of a fighter dashing forward, sharp attack, quick fade.` | 0.3 s |
| `light.mp3` | đòn nhanh | `A quick snappy punch landing on a body, crisp and light.` | 0.3 s |
| `heavy.mp3` | đòn mạnh, cú cuối combo | `A heavy kick landing hard, deep punchy thud with a short crack.` | 0.5 s |
| `hit.mp3` | mình bị đánh | `A blunt blow taken to the body, dull thud, slightly muffled.` | 0.4 s |
| `slash.mp3` | chém sau lưng (chí mạng) | `A blade slashing through the air at high speed, then a sharp cutting impact with a bright ring.` | 0.6 s |
| `clash.mp3` | hai đòn chạm nhau, đỡ đòn | `Two strikes colliding: a bright metallic clang with a short ringing spark.` | 0.5 s |
| `block.mp3` | đỡ được | `A firm guard blocking a blow, short muffled clack.` | 0.3 s |
| `launch.mp3` | hất tung lên không | `An uppercut launching a body into the air: a rising whoosh after a solid hit.` | 0.5 s |
| `land.mp3` | rơi xuống đất | `A body slamming onto dusty ground, heavy thump with a little debris.` | 0.6 s |

## 6 tuyệt chiêu

| File | Kỹ năng | Prompt | Độ dài |
| --- | --- | --- | --- |
| `crit.mp3` | Chí mạng | `A charged burst of fiery energy, then one devastating explosive impact with deep bass.` | 0.9 s |
| `combo.mp3` | Liên hoàn | `A rapid flurry of five punches, each faster, the last one a strong snap.` | 0.8 s |
| `drain.mp3` | Hút máu | `Dark energy grip: a low pulsing hum pulling inward, with an eerie hiss.` | 0.9 s |
| `heal.mp3` | Hồi máu | `A pillar of warm light rising: bright shimmering chime swelling upward.` | 0.9 s |
| `stun.mp3` | Choáng | `A lightning bolt striking down: sharp electric crack, then a short crackling buzz.` | 0.8 s |
| `focus.mp3` | Tập trung | `A focused energy beam: rising charge, then a clean piercing beam blast.` | 0.9 s |

## Chiêu cuối và kết trận

| File | Khi nào | Prompt | Độ dài |
| --- | --- | --- | --- |
| `ultimate.mp3` | màn cắt cảnh chiêu cuối | `A dramatic power-up: a swelling roar of energy rising for a moment, then a huge cinematic boom.` | 1.8 s |
| `ko.mp3` | bị hạ | `A final heavy blow and a body falling to the ground, then a short low rumble.` | 1.2 s |
| `win.mp3` | thắng | `A short triumphant fighting-game victory sting, bright and bold, no melody longer than two seconds.` | 1.5 s |
| `tick.mp3` | 3 giây cuối | `A soft single clock tick.` | 0.2 s |
| `special.mp3` | không bắt buộc, dùng chung khi thiếu âm kỹ năng | `A generic energy special move: quick charge and a bright burst.` | 0.8 s |
