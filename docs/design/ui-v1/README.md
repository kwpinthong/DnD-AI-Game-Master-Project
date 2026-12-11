# UI v1 — mockup ที่ Nok อนุมัติ (สไตล์ A · Amber Tide)

ต้นฉบับอยู่บน design canvas (claude.ai artifact "Isekai Chronicles UI") ภาพในโฟลเดอร์นี้คือ snapshot ที่ 1366 px (มือถือ 390 px อยู่ในบอร์ด M*, MAP5)
Nok เลือกทิศทาง A (2026-12-06) และอนุมัติ mockup v1 + แผนที่ภาพวาด (2026-12-06) — ใช้เป็น **ดีไซน์อ้างอิง** ของชุดงานโค้ด UI ใหม่

- asset ทั้งหมดอยู่ใน `apps/web/src/assets` (PR #2, ดู `gen-v1-index.json`)
- token: `apps/web/src/tokens.css` — CSS ของ mockup อยู่ที่ [`mockup-reference.css`](mockup-reference.css)
- **design คือเป้าที่ต้องตรง** (ISK-195): สี ขนาด ระยะ ฟอนต์ ตามที่ design เขียน ถ้าค่าใน design ต่างจาก `tokens.css` ให้ **ค่าจาก design ชนะ** — แก้หรือเพิ่ม token ให้ตรง ไม่ใช่ปรับ design ให้เข้า token
- ส่วนที่ต่างจาก design ได้มีเฉพาะที่ Requirement ของ task เขียนไว้ใน 'ต่างจากดีไซน์ได้' (เช่น ข้อมูลที่ protocol ไม่ส่ง) นอกนั้นต้องตรง
- งานจอที่มี design ต้องมี Case `[design]` เทียบภาพ design | app | diff ด้วย `compareRegion` (`e2e/design/compare.ts`, รัน `pnpm design -- e2e/design/<ID>*.design.ts`): ล้มเมื่อขนาด region ต่าง > 2 px หรือพิกเซลต่าง > 2% นอก mask. ข้อมูลฝั่ง app ใช้ scenario ที่เนื้อหาเหมือน design (ห้องเล่น: `design-play`, เปิดที่ `/dev/gallery?screen=play-action&scenario=design-play&bare=1`)
- กฎที่ตกลงหลัง critique/audit: ทองใช้เฉพาะกรอบ/ornament (ไม่ใช้กับตัวหนังสือเนื้อหา), ชื่อสกิลอยู่ใต้ไอคอนเสมอ, ปุ่มบนมือถือสูง ≥ 44 px, ชิปสถานะมี role + ชื่อสำหรับ screen reader, GM เห็นเนื้อเรื่องใน console

| บอร์ด | หน้า | ภาพ |
|---|---|---|
| E1 | หน้าแรก (keyart เต็มจอ + แถบนำทาง) | [E1](img/E1.webp) |
| E2 | สร้างเกม (การ์ดตัวเลือกโทน/บทพูด NPC, สถานะ error) | [E2](img/E2.webp) |
| E3 | เกมของฉัน (การ์ดเกม + ป้ายสถานะ) | [E3](img/E3.webp) |
| E4 | ห้องรอ (รายชื่อผู้เล่นมี avatar, ค่าที่ล็อกเป็นข้อความ) | [E4](img/E4.webp) |
| E5 | สร้างตัวละคร 1 · หน้าตา (avatar v2) | [E5](img/E5.webp) |
| E6 | สร้างตัวละคร 2 · ของติดตัว | [E6](img/E6.webp) |
| E7 | สร้างตัวละคร 3 · ตรวจทาน | [E7](img/E7.webp) |
| E8 | การ์ดจุดเกิด | [E8](img/E8.webp) |
| E9 | สไตล์ของฉัน | [E9](img/E9.webp) |
| P1 | ห้องเล่น (ชิปสถานะมีไอคอน) | [P1](img/P1.webp) |
| P2 | ห้องเล่น · เลือกสกิล (ไอคอน + ชื่อใต้ไอคอน) | [P2](img/P2.webp) |
| P3 | ห้องเล่น · เกมถูกปิด (modal) | [P3](img/P3.webp) |
| P4 | สรุปเกม + ให้คะแนน | [P4](img/P4.webp) |
| G1 | GM console | [G1](img/G1.webp) |
| G2 | แก้ฉาก (Scenario editor) | [G2](img/G2.webp) |
| A1 | ผู้ดูแล · เข้าสู่ระบบ | [A1](img/A1.webp) |
| A2 | ผู้ดูแล · การใช้ AI (admin shell + ตาราง) | [A2](img/A2.webp) |
| A3 | ผู้ดูแล · เกมทั้งหมด + ปิดเกม | [A3](img/A3.webp) |
| A4 | ผู้ดูแล · ข้อมูลเกม: ความสามารถ (ตาราง + ฟอร์ม + รูป) | [A4](img/A4.webp) |
| A5 | ผู้ดูแล · ข้อมูลเกม: สถานะ | [A5](img/A5.webp) |
| A6 | ผู้ดูแล · คลัง, ข้อความไม่ชอบ, สำนวน | [A6](img/A6.webp) |
| S1 | สถานะรวม (ว่าง / โหลด / error) | [S1](img/S1.webp) |
| M1 | มือถือ · หน้าแรก, สร้างตัวละคร, ห้องเล่น | [M1](img/M1.webp) |
| M2 | มือถือ · แผ่นสกิล, รายละเอียดสถานะ, เกมถูกปิด | [M2](img/M2.webp) |
| M3 | มือถือ · GM console, ข้อมูลเกม, เกมทั้งหมด | [M3](img/M3.webp) |

## แผนที่ (ระบบใหม่)

| บอร์ด | เนื้อหา | ภาพ |
|---|---|---|
| MAP7 | มุมผู้เล่น ยามค่ำ: แมพภาพวาดกลางคืน, หมุดเฉพาะที่รู้จัก, ที่เหลือหมอก, การ์ดสถานที่ + เดินทาง/คุย | [MAP7](img/MAP7.webp) |
| MAP8 | มุม GM กลางวัน: เห็นทุกที่ + "ดูแบบผู้เล่น" | [MAP8](img/MAP8.webp) |
| MAP9 | การ์ดสถานที่ 16 แห่ง | [MAP9](img/MAP9.webp) |
| MAP3 | แต่ละคนเห็นไม่เหมือนกัน (ไค vs มิน: ชัด / จาง / หมอก / ซ่อน) — ภาพเป็นแบบร่างเส้นหมึก ใช้ดู**กฎการมองเห็น**เท่านั้น | [MAP3](img/MAP3.webp) |
| MAP5 | มือถือ 390: ทั้งเมือง, เลือกที่จะไป, รายการโซน — ภาพเป็นแบบร่างเส้นหมึก ใช้ดู **layout** เท่านั้น | [MAP5](img/MAP5.webp) |

- พื้นแมพ: `illustrations/map-city-day.webp` / `map-city-night.webp` (layout เดียวกัน) พิกัดหมุดอยู่ใน `gen-v1-index.json` → `places[].mapPin` (พิกัดพิกเซลบนภาพ 1024×640)
- การ์ดสถานที่: `place-cards/<id>.webp` (15 ใบ) — `astral-rift` เป็นที่ลับ ไม่มีรูปใน bundle
