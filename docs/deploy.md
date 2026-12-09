# Deploy: Railway service เดียว (server เสิร์ฟหน้าเว็บเอง) (GEN-041a, ISK-107)

คู่มือ deploy / update / rollback ตาม Q-060 (Railway แทน PC + Cloudflare Tunnel) และ Q-162 (service เดียว: server เสิร์ฟ `apps/web/dist` เอง ไม่แยก web ไปที่อื่น ไม่มี CORS)
backup / restore ของ DB (GEN-037) อยู่ในข้อ 6 / ไม่รวม Cloudflare Access (Q-023)

```
browser ──https──> https://isekaiweb-production.up.railway.app   (หน้าเว็บ + /api + WebSocket + /health ใน process เดียว)
                      └── Volume /data/isekai.sqlite (ไฟล์ DB เดียว, replica เดียว)
```

server เสิร์ฟ `apps/web/dist` ผ่าน `apps/server/src/web-static.ts` ถ้า dist ไม่มี server ยัง start ได้ (เป็น API อย่างเดียว) web เรียก API origin เดียวกัน จึงไม่ต้องตั้ง `WEB_ORIGIN` และไม่ตั้ง `VITE_API_URL` ตอน build

## ไฟล์ใน repo
| ไฟล์ | ใช้ทำอะไร |
|---|---|
| `.railway/railway.ts` | ค่าของ service บน Railway (Infrastructure as Code) เป็น**บันทึกค่า** (Q-063) Railway **ไม่อ่านไฟล์นี้ตอน deploy** กรอกค่าเดียวกันใน dashboard ตามข้อ 1 (หรือ apply ด้วย Railway CLI: `railway config plan` แล้ว `railway config apply`) |
| `apps/server/server.env.example` | ชื่อ env ของ server (ไม่มีค่า) |
| `apps/web/.env.example` | ชื่อ env ของ web (ไม่มีค่า) |

ทำไมไม่ใช้ `railway.json`: Railway ประกาศว่า Config as Code (`railway.json` / `railway.toml`) deprecated, service ใหม่เปิดใช้ไม่ได้ และหยุดอ่านไฟล์ตั้งแต่ 2026-12-01

## Env ทั้งหมด (ค่าอยู่ใน Railway เท่านั้น ห้าม commit)
| ตัวแปร | ค่า | หมายเหตุ |
|---|---|---|
| `NODE_ENV` | `production` | ทำให้ `DB_PATH` เป็นค่าบังคับ ขาด = server ไม่ start และ log ชื่อตัวที่ขาด |
| `DB_PATH` | `/data/isekai.sqlite` | ต้องอยู่ใน mount path ของ Volume ไม่งั้นข้อมูลหายทุก deploy |
| `BACKUP_DIR` | `/data/backups` | ที่เก็บ backup (GEN-037) ต้องอยู่ใน volume ไม่ตั้ง = `backups/` ข้างไฟล์ DB (ผลเท่ากัน) ดูข้อ 6 |
| `BACKUP_INTERVAL_HOURS` / `BACKUP_KEEP` | ไม่ต้องตั้ง (ค่าเริ่ม 6 / 28) | ทุก 6 ชม. เก็บ 28 ไฟล์ล่าสุด (7 วัน) / `BACKUP_INTERVAL_HOURS=0` = ปิด backup ค่าผิด = server ไม่ start และ log ชื่อตัวแปร |
| `BACKUP_S3_BUCKET` | ไม่ต้องตั้ง (ไม่ตั้ง = ไม่ upload) | bucket แบบ S3 ที่รับสำเนา backup ตั้งแล้วต้องตั้ง `BACKUP_S3_ENDPOINT`, `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY` ด้วย ขาดตัวไหน = server ไม่ start และ log ชื่อตัวแปร ดูข้อ 6.5 |
| `BACKUP_S3_REGION` / `BACKUP_S3_PATH_STYLE` | ไม่ต้องตั้ง (ค่าเริ่ม `auto` / `0`) | ดูข้อ 6.5 |
| `LEARNING_AUTO_EXTRACT_HOURS` | ไม่ต้องตั้ง (ค่าเริ่ม 24) | เกมที่จบแล้วเกินกี่ชั่วโมงและยังไม่ได้สกัดความรู้ server สกัดเอง (Q-364 ตรวจตอน start + ทุกชั่วโมง) / `0` = ปิด / ค่าผิด = server ไม่ start และ log ชื่อตัวแปร |
| `RAILPACK_NODE_VERSION` | `26` | ให้ Railpack ใช้ Node 26 ตรงกับ `engines.node` |
| `CREATE_CODE` | รหัสสร้างเกมแบบข้อความตรงๆ ยาวอย่างน้อย 8 ตัวอักษร ตั้งเป็น **Sealed variable** ของ Railway | ต้องมีถึงจะสร้างเกมได้ (Q-021) ไม่ต้องรันคำสั่ง hash server hash เองตอน start ไม่มีค่านี้ (และไม่มี `CREATE_CODE_HASH`) = หน้าสร้างเกมตอบ "server นี้ยังไม่ได้ตั้งรหัสสร้างเกม (CREATE_CODE)" / สั้นกว่า 8 = server ไม่ start (log บอกชื่อตัวแปร ไม่พิมพ์ค่า) |
| `ADMIN_PASSWORD` | รหัส admin ของเจ้าของ server แบบข้อความตรงๆ ยาวอย่างน้อย 8 ตัวอักษร ตั้งเป็น **Sealed variable** ของ Railway | เปิดหน้า AI usage dashboard ที่ `/admin` (GEN-061, Q-058) ไม่มีค่านี้ (และไม่มี `ADMIN_CODE_HASH`) = ไม่มีใครเปิด dashboard ได้ / สั้นกว่า 8 = server ไม่ start |
| `CREATE_CODE_HASH` / `ADMIN_CODE_HASH` | (ทางเลือกแบบเดิม) hash `scrypt$...` ไม่ใช่ตัว code ทำตามข้อ 1.2 / 1.3 | ยังใช้ได้เหมือนเดิม ถ้าตั้งทั้งค่าตรงและ hash server ใช้ค่าตรง และ log เตือน 1 บรรทัด (ไม่พิมพ์รหัส) / ค่าที่ไม่ใช่ hash = server ไม่ start |
| `ANTHROPIC_API_KEY` | API key ของ Anthropic (secret) | AI GM (GEN-038) ไม่มีค่านี้ server ยัง start ได้ แต่สร้างเกมและเริ่มเกมไม่ได้ ตอบเหตุผลเป็นภาษาไทย (Q-075) ค่าอื่นของ AI (`AI_PROVIDER`, `AI_MODEL`, เพดาน `AI_GAME_MONTHLY_USD`) ดู `apps/server/server.env.example` |
| `PORT` | Railway ใส่เอง | ห้ามตั้งเอง |
| `HOST` | ไม่ต้องตั้ง | production ใช้ `0.0.0.0` เป็นค่าเริ่ม |
| `WEB_ORIGIN` | **ไม่ตั้ง** | หน้าเว็บกับ API origin เดียวกัน WebSocket รับ Origin ที่ host ตรงกับ Host header (ตั้งเฉพาะเมื่อมีหน้าเว็บอยู่ origin อื่น) |

## 1. ตั้งค่าครั้งแรก

### 1.1 Railway (service `@isekai/server`)
1. สมัคร / login Railway แล้วเลือก plan **Hobby** (plan Free / Trial ให้ volume แค่ 0.5 GB และ service sleep ได้)
2. service ใหม่: **New Project → Deploy from GitHub repo** → เลือก `kwpinthong/DnD-AI-Game-Master-Project` (ให้สิทธิ์ GitHub App ของ Railway กับ repo นี้) / service เดิม: เข้า **Settings** ของ `@isekai/server` แล้วแก้ค่าตามข้างล่าง
3. **Settings**
   - **Source**: Branch = branch ที่ตกลงกัน (`main` ตาม `.railway/railway.ts`), **Root Directory** เว้นว่าง (ต้องเป็น root ของ repo เพราะ pnpm workspace ต้องใช้ `pnpm-lock.yaml` และ `packages/protocol`)
   - **Build**: Builder = Railpack (ไม่ใช้ Docker), **Custom Build Command** = `pnpm --filter "@isekai/web..." run build && pnpm --filter "@isekai/server..." run typecheck` (build web ก่อน ไม่งั้นไม่มี `apps/web/dist`), **Watch Paths** = `apps/server/**`, `apps/web/**`, `packages/**`, `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `.railway/**`
   - **Deploy**: **Custom Start Command** = `node apps/server/src/index.ts`, **Pre-deploy Command** เว้นว่าง (ดูหมายเหตุ migration ข้อ 2), **Healthcheck Path** = `/health`, **Healthcheck Timeout** = `60`, **Restart Policy** = On Failure, **Max Retries** = `10`, **Replicas** = `1`
4. **Volume**: ใช้ volume เดิม **Mount Path** = `/data` (service ใหม่: ใน canvas กด **+ / Create → Volume** เลือก service นี้) ห้ามเปลี่ยน mount path และ `DB_PATH`
5. **Variables** ของ service: `NODE_ENV=production`, `DB_PATH=/data/isekai.sqlite`, `BACKUP_DIR=/data/backups`, `RAILPACK_NODE_VERSION=26`, `CREATE_CODE=<รหัสสร้างเกม ข้อ 1.2>` และ `ADMIN_PASSWORD=<รหัส admin ข้อ 1.3>` (ทั้งคู่ตั้งเป็น Sealed variable) ไม่ต้องตั้ง `WEB_ORIGIN`
6. **Settings → Networking**: ใช้ domain `isekaiserver-production` ที่มีอยู่ (เป็น domain สำรองตลอด) แล้วย้าย `isekaiweb-production` มาตามข้อ 1.4
7. deploy แล้วรอ deployment ขึ้น **Active** (healthcheck `/health` ผ่าน) แล้วทำ checklist ข้อ 4 ที่ domain `isekaiserver-production` ก่อนย้าย domain

ทางเลือกแทนข้อ 3-5: ติดตั้ง Railway CLI, `railway login`, `railway link` แล้วรัน `railway config plan` ที่ root ของ repo ตรวจว่าแผนตรงกับข้างบน จากนั้น `railway config apply` (ต้องติดตั้ง package `railway` ใน repo ก่อน ซึ่งยังไม่ได้เพิ่ม)

### 1.2 Create code (สร้างเกม, GEN-025)
create code คือรหัสระดับ server ที่ต้องใส่ตอนสร้างเกม (Q-021) แยกจากโค้ดเกม (invite code) ที่ระบบออกให้แต่ละเกม server รับเป็นข้อความตรงๆ ใน `CREATE_CODE` (ยาวอย่างน้อย 8 ตัวอักษร) แล้ว hash (scrypt) เองตอน start ไม่เก็บ / ไม่ log ตัวรหัส
1. Railway → Variables → New Variable ชื่อ `CREATE_CODE` ใส่รหัสที่ตั้งเอง แล้วกด **Seal** (Sealed variable = ซ่อนค่าหลังบันทึก ดูย้อนหลังไม่ได้)
2. บอก create code กับคนที่ให้สร้างเกมได้ทางช่องทางส่วนตัว ห้ามใส่ใน repo หรือแชทกลุ่ม
3. เปลี่ยน code: แก้ค่า `CREATE_CODE` (Railway redeploy เอง) เกมที่สร้างไว้แล้วไม่กระทบ
4. ทางเลือกแบบเดิม: ตั้ง `CREATE_CODE_HASH` แทน โดยรัน `pnpm --silent --filter @isekai/server run create-code:hash` พิมพ์รหัส กด Enter ตามด้วย Ctrl+D (PowerShell / cmd: Ctrl+Z แล้ว Enter) แล้วคัดลอกบรรทัด `scrypt$...` ทั้งบรรทัด ถ้าตั้งทั้งสองอย่าง server ใช้ `CREATE_CODE`
5. ใส่ create code ผิด 10 ครั้งใน 10 นาที (นับรวมทั้ง server) = สร้างเกมไม่ได้ 10 นาที ตัวนับอยู่ใน memory รีสตาร์ทแล้วหาย

### 1.3 Admin code (AI usage dashboard, GEN-061)
admin code คือรหัสของเจ้าของ server คนเดียว (Q-058) ใช้เปิดหน้า `/admin` ที่ดู token และค่าใช้จ่ายของ AI GM ทุกเกม (ไม่มี narration ชื่อ หรือ action) server รับเป็นข้อความตรงๆ ใน `ADMIN_PASSWORD` (ยาวอย่างน้อย 8 ตัวอักษร) แล้ว hash เองตอน start ตั้งให้ต่างจาก create code
1. Railway → Variables → New Variable ชื่อ `ADMIN_PASSWORD` ใส่รหัส admin แล้วกด **Seal** (Sealed variable)
2. ทางเลือกแบบเดิม: ตั้ง `ADMIN_CODE_HASH` แทน โดยรัน `pnpm --silent --filter @isekai/server run admin-code:hash` พิมพ์ admin code กด Enter ตามด้วย Ctrl+D (PowerShell / cmd: Ctrl+Z แล้ว Enter) แล้วใส่บรรทัด `scrypt$...` ถ้าตั้งทั้งสองอย่าง server ใช้ `ADMIN_PASSWORD`
3. เปิด `https://<domain>/admin` ใส่ admin code → ได้ admin token อายุ 12 ชั่วโมง (เก็บใน localStorage ของ browser ปิด tab แล้วเปิดใหม่ยังอยู่) server เก็บแค่ SHA-256 ของ token ในตาราง admin_session จึงไม่หลุดตอน restart / deploy · เปลี่ยน ADMIN_PASSWORD แล้ว restart = session เก่าหลุดหมด · กดออกจากระบบ = ลบ session นั้น
4. ใส่ผิด 10 ครั้งใน 10 นาที = เปิดไม่ได้ 10 นาที (นับรวมทั้ง server เหมือน create code)

**ย้ายจาก GEN-041a:** ถ้า Railway ยังมี `BOOTSTRAP_INVITE_CODE` ให้ลบ `BOOTSTRAP_INVITE_CODE` ออกจาก Variables (server ไม่อ่านค่านี้แล้ว เกมที่เคยสร้างจากค่านี้ยังอยู่และยัง join ได้ด้วยโค้ดเดิม แต่ไม่มีเจ้าของเกม จึงเตะ / ออกโค้ดใหม่ / เริ่มเกมไม่ได้ ให้สร้างเกมใหม่ผ่านหน้าเว็บแทน) และถ้ายังมี `WEB_ORIGIN` เดิมก็ลบได้

### 1.4 ย้ายชื่อ domain isekaiweb-production มาไว้ที่ server (Q-162)
เป้าหมาย: ลิงก์เดิม `https://isekaiweb-production.up.railway.app` ที่คนเล่นรู้จัก เปิดหน้าเว็บจาก `@isekai/server` ส่วน `isekaiserver-production` คงไว้เป็นสำรอง ไม่ลบ
1. ทำข้อ 1.1 ให้ครบ และ checklist ข้อ 4 ผ่านที่ `https://isekaiserver-production.up.railway.app` ก่อน
2. service `@isekai/web` → **Settings → Networking** → ลบ domain `isekaiweb-production` ออกจาก service นี้ (ยังไม่ลบ service)
3. service `@isekai/server` → **Settings → Networking** → เพิ่ม domain `isekaiweb-production` ให้ service นี้ (ถ้า Railway ไม่ให้ใช้ชื่อนี้ ให้เพิ่ม domain isekaiweb-production กลับที่ @isekai/web ทันที (ข้อ 3 Rollback) แล้วหยุดและบอกผู้ดูแล ห้ามลบ service)
4. ทำ checklist ข้อ 4 ซ้ำที่ `https://isekaiweb-production.up.railway.app`
5. **Nok ยืนยันก่อนลบ `@isekai/web`**: ลบ service `@isekai/web` ต่อเมื่อ Nok ตรวจแล้วว่าลิงก์เดิมเปิดเกมได้ (สร้างเกม + join) และไม่ต้องการ rollback ในช่วงนี้ ก่อนยืนยัน `@isekai/web` ต้องยังอยู่ เพื่อให้ rollback ข้อ 3 ทำได้
6. ย้อนกลับถ้าพัง: ดูข้อ 3 Rollback

## 2. Update (deploy version ใหม่)
1. merge งานเข้า branch ที่ deploy แล้ว `git push`
2. Railway build เองเมื่อไฟล์ที่เปลี่ยนตรงกับ Watch Paths (รวม `apps/web/**` เพราะ build web ด้วย)
3. Railway: build web + typecheck server → container ใหม่ start → `openDatabase()` รัน migration ที่ยังไม่เคยรันกับไฟล์ใน volume (Drizzle จดไว้ในตาราง `__drizzle_migrations` จึงรันครั้งเดียวต่อ migration) → `/health` ได้ 2xx → สลับ traffic ไป version ใหม่ ถ้าไม่ผ่านภายใน 60 วิ deployment เป็น Failed และ version เดิมยังรับ traffic
4. ดูผลที่ **Deployments → Deploy Logs**: บรรทัด `[isekai-server] database /data/isekai.sqlite (migrations applied: N)` (N = จำนวน migration ใหม่, ไม่มี migration ใหม่ = 0)
5. service ที่มี volume จะหยุดสั้น ๆ ตอนสลับ version (Railway ต่อ volume กับ container เดียวได้ทีละตัว) หน้า web จะขึ้น "ต่อไม่ได้" ชั่วครู่ ให้ deploy นอกเวลาเล่น

**Migration ทำไมไม่อยู่ใน Pre-deploy Command:** Railway รัน pre-deploy ใน container แยกที่ไม่ mount volume จึงจะ migrate ไฟล์ทิ้ง ไม่ใช่ DB จริง migration จึงรันตอน start ของ server เท่านั้น

**กติกา migration:** ให้เขียนแบบเพิ่ม (add table / column ที่มี default) เพราะ rollback ไม่ย้อน migration — โค้ดเก่าต้องยังทำงานกับ schema ใหม่ได้ ถ้าจำเป็นต้องลบ / เปลี่ยนชื่อ ให้ทำเป็น 2 deploy (เลิกใช้ก่อน ค่อยลบ) และ backup ก่อน (GEN-037)

## 3. Rollback
- **deploy พัง / version ใหม่มีบั๊ก**: service `@isekai/server` → **Deployments** → เลือก deployment เก่าที่เคย Active → เมนู ⋮ → **Redeploy** (Rollback) → รอ Active ข้อมูลใน volume ไม่ถูกแตะ แต่ migration ที่ version ใหม่รันไปแล้วยังอยู่ (ดูกติกาข้างบน)
- **ย้าย domain แล้วพัง** (ก่อนลบ `@isekai/web`): ลบ domain `isekaiweb-production` ออกจาก `@isekai/server` แล้วเพิ่มกลับที่ `@isekai/web` ระหว่างนั้นคนเล่นใช้ `https://isekaiserver-production.up.railway.app` (สำรอง) ได้
- **ย้าย domain ไม่สำเร็จ** (Railway ไม่ให้ชื่อ): เพิ่ม `isekaiweb-production` กลับที่ `@isekai/web`
- ถ้า push แก้ทับใน branch แล้ว ให้ `git revert <sha>` แล้ว push เป็นทางหลัก ปุ่ม Redeploy ใช้ตอนเร่งด่วน
- ลบ `@isekai/web` แล้ว rollback domain ไม่ได้ ต้องให้ Nok ยืนยันตามข้อ 1.4.5 ก่อนเสมอ

## 4. Checklist หลัง deploy
แทน `<url>` = `https://isekaiweb-production.up.railway.app` (หรือ `https://isekaiserver-production.up.railway.app` ก่อนย้าย domain) รัน curl ใน Git Bash

| Case | ตรวจอย่างไร | ผ่านเมื่อ |
|---|---|---|
| C1 | มือถือปิด Wi-Fi (4G) เปิด `<url>` / `curl -s <url>/health` | หน้าเกมเปิดและแสดง `Server: ต่อได้ (database connected)` / ได้ `{"ok":true,"db":"connected"}` |
| C2 | `curl -sI http://<host>/health` (host = ชื่อ domain ข้างบน) | ได้ `301` (หรือ 308) และ `location: https://...` / เปิดแบบ http ใน browser แล้ว URL เปลี่ยนเป็น https |
| C3 | ที่ `<url>` กด "สร้างเกมใหม่" ใส่ create code (ข้อ 1.2), ชื่อเกม, ชื่อ, PIN 4-6 หลัก → สร้าง แล้วกด reload / อีกเครื่องกรอกโค้ดเกมที่ได้ + ชื่อ + PIN → เข้าร่วม | เห็นห้องรอ `เข้าเกมแล้ว: <ชื่อ>` พร้อมโค้ดเกม ทั้งก่อนและหลัง reload / อีกเครื่องเห็นชื่อตัวเองในรายชื่อผู้เล่น (WebSocket ผ่านโดยไม่ตั้ง `WEB_ORIGIN`) |
| C4 | ในเครื่อง: `pnpm test` (มี `repo-secrets.test.ts`) และ `git ls-files \| grep -iE '(^\|/)\.env$\|\.sqlite'` | test ผ่าน / grep ไม่มีผล / Railway token ไม่เคยถูกสร้างหรือใส่ใน repo |
| C5 | หลัง C3 (มี member + session แล้ว) push commit ใหม่ที่แตะ `apps/server` หรือ `apps/web` (หรือ Redeploy) → รอ Active → ดู Deploy Logs → reload `<url>` | log ของ deploy ถัดไป `migrations applied: 0` / ยัง login อยู่ ชื่อเดิม |
| C6 | Deployments → deployment ที่ Active → ⋮ → **Restart** แล้ว reload `<url>` / Settings → Deploy ยังเป็น Restart Policy On Failure | กลับมา Active เองไม่ต้องกดอะไรอีก ยัง login อยู่ log `migrations applied: 0` |

## 5. ข้อจำกัดที่ต้องรู้
- **replica เดียว**: SQLite อยู่บน volume ที่ต่อได้ทีละ container ขยายแนวนอนไม่ได้ (พอสำหรับกลุ่มเพื่อน)
- **backup อยู่บน volume เดียวกับ DB** (ข้อ 6): กันไฟล์ DB เสีย / ลบผิด / migration พัง แต่ไม่กัน volume ทั้งก้อนหาย สำเนานอก Railway มีแค่ที่ดึงลงเครื่อง PC (ข้อ 6.4) ได้เฉพาะตอนเครื่องเปิด
- **deploy ทุกครั้งหยุดทั้งหน้าเว็บและ API พร้อมกัน** (process เดียว) deploy นอกเวลาเล่น
- Railway healthcheck ตรวจแค่ตอน deploy ไม่ได้เฝ้าระหว่างรัน (ถ้าอยากรู้ตอนล่มต้องมี uptime monitor แยก)

## 6. Backup และ restore (GEN-037)
server สำรองไฟล์ DB เองระหว่างที่คนเล่นอยู่ (SQLite online backup API ไม่ต้องหยุดเกม) แต่ละไฟล์ต้องผ่าน `PRAGMA integrity_check` ก่อนได้ชื่อจริง ไฟล์ที่ทำไม่เสร็จ (เครื่องดับ / ถูก kill) ค้างเป็น `.tmp` และไม่ถูกนับ

| เรื่อง | ค่า |
|---|---|
| ที่เก็บ | `BACKUP_DIR=/data/backups` (บน volume เดียวกับ DB) ชื่อไฟล์ `isekai-<เวลา UTC>.sqlite` เช่น `isekai-20261122T120000123Z.sqlite` |
| เมื่อไร | ทุก `BACKUP_INTERVAL_HOURS` ชม. (ค่าเริ่ม 6) + ตอน start ถ้าไฟล์ล่าสุดเก่ากว่ารอบ + ตอน shutdown (SIGTERM ตอน deploy / restart) / `BACKUP_INTERVAL_HOURS=0` = ปิด |
| เก็บกี่ไฟล์ | `BACKUP_KEEP` ไฟล์ล่าสุด (ค่าเริ่ม 28 = 7 วัน) ที่เก่ากว่าถูกลบหลัง backup ใหม่สำเร็จ / backup ที่ทำด้วยมือนับรวมด้วย |
| log | Deploy Logs: `[isekai-server] backups: every 6 h + at shutdown into /data/backups, keep 28` ตอน start และ `[backup] scheduled: /data/backups/isekai-....sqlite (N bytes, M ms), removed K old` ทุกครั้ง (ไม่มีข้อมูลผู้เล่นใน log) / backup ล้ม = `[backup] ... failed: <เหตุผล>` เกมเล่นต่อได้ รอบถัดไปลองใหม่ |
| ขนาด | ประมาณเท่าไฟล์ DB ต่อ 1 ไฟล์ × 28 ไฟล์ (DB 10 MB = ~280 MB บน volume 1 GB) |
| ตอนเกมจบ (Q-185) | ทันทีหลังเทิร์นที่ทำให้เกมจบ (finale หรือ game_over) ได้ไฟล์ `gameend-<finale\|game_over>-<game id>-<เวลา UTC>.sqlite` 1 ไฟล์ต่อเกม ในโฟลเดอร์เดียวกัน **ไม่นับใน `BACKUP_KEEP` และไม่ถูกลบอัตโนมัติ** (ลบเองเมื่อไม่ใช้แล้ว) / log `[backup] game end (finale) game=<id>: ...` / ปิด backup (`BACKUP_INTERVAL_HOURS=0`) = ไม่มีไฟล์นี้ด้วย / restore ใช้ `db:restore` เหมือนไฟล์อื่น |

### 6.1 backup ด้วยมือ (เช่น ก่อน deploy ที่มี migration)
1. ติดตั้ง Railway CLI แล้ว `railway login`, `railway link` (เลือก project + service)
2. `railway ssh` (เปิด shell ใน container ที่รันอยู่)
3. `node apps/server/src/backup/backup-cli.ts` → ได้บรรทัด `[isekai-server] backup /data/backups/isekai-....sqlite (... integrity_check ok)` ใช้ได้ระหว่างที่ server รันอยู่และมีคนเล่น
4. ในเครื่อง (dev): `pnpm db:backup` (อ่าน `DB_PATH` / `BACKUP_DIR` จาก env เหมือน server)

### 6.2 restore (ลง DB ไฟล์ใหม่เสมอ ไม่ทับไฟล์เดิม)
1. `railway ssh` แล้ว `ls -l /data/backups` เลือกไฟล์ที่ต้องการ (ชื่อเรียงตามเวลา UTC)
2. `node apps/server/src/backup/restore-cli.ts /data/backups/isekai-<เวลา>.sqlite /data/isekai-restored-<วันที่>.sqlite`
   - ตรวจ `integrity_check` ของ backup → copy ลงไฟล์ใหม่ → รัน migration ที่ขาด (backup จาก version เก่า) → ตรวจ `integrity_check` อีกครั้ง → พิมพ์จำนวนแถวทุกตาราง (`member`, `room_entry`, ...)
   - ไฟล์ปลายทางมีอยู่แล้ว / backup เสีย = หยุดพร้อมเหตุผล ไม่เขียนอะไร
3. Railway → Variables → `DB_PATH=/data/isekai-restored-<วันที่>.sqlite` → Railway redeploy เอง (ไฟล์ DB เดิมยังอยู่ ถ้าต้องย้อนกลับให้เปลี่ยน `DB_PATH` กลับ)
4. ตรวจ: Deploy Logs มี `database /data/isekai-restored-....sqlite (migrations applied: 0)` / เข้าเกมเดิมด้วย session เดิมได้ / หน้า "รายการเกม" เห็นเกมครบ
5. ในเครื่อง (dev): `pnpm db:restore <backup> <ไฟล์ใหม่>` แล้วรัน server ด้วย `DB_PATH=<ไฟล์ใหม่>`

### 6.4 สำเนานอก volume: ดึงลงเครื่อง PC (ใช้อยู่)
Google Drive (ISK-108) เลิกใช้แล้ว (2026-12-08) แทนด้วยการดึงลงเครื่อง PC ฟรี ไม่ต้องมีบัญชี cloud ใหม่
- คำสั่ง: `pnpm --filter @isekai/server run db:pull --dest <โฟลเดอร์> --project <Railway project id>` (ทางเลือก `--environment production`, `--service @isekai/server`, `--keep 28`, `--railway <path ของ railway.exe>`)
- ต้องมี Railway CLI ที่ `railway login` แล้ว และ SSH key ที่ลงทะเบียนกับ Railway (`railway ssh` ใช้ได้)
- ทำอะไร: `railway ssh` → `ls -ln /data/backups` → ดึงไฟล์ `isekai-*` ล่าสุด `--keep` ไฟล์ + `gameend-*` ทุกไฟล์ที่ยังไม่มีในเครื่อง (ส่งเป็น base64) → เช็กขนาดตรงกัน + `integrity_check` ก่อนได้ชื่อจริง (ระหว่างนั้นเป็น `.part`) → ลบ `isekai-*` เกิน `--keep` ในเครื่อง (`gameend-*` เก็บถาวร) / ไฟล์ล้ม = exit 1 รอบถัดไปดึงใหม่
- รอบแรก 34 ไฟล์ (~70 MB) ใช้ประมาณ 3.5 นาที รอบต่อไปดึงเฉพาะไฟล์ใหม่
- ตั้งเวลา: Windows Task Scheduler งาน `Isekai backup pull` ทุก 6 ชม. รันตอนเครื่องเปิดและ login อยู่ (พลาดรอบ = รันทันทีที่เปิดเครื่อง) / ดูผลล่าสุด: `Get-ScheduledTaskInfo 'Isekai backup pull'` / ลบ: `Unregister-ScheduledTask 'Isekai backup pull'`
- restore: ใช้ไฟล์ในโฟลเดอร์นั้นเป็น `<backup>` ของข้อ 6.2 (ในเครื่อง `pnpm db:restore` ได้เลย / ขึ้น Railway ต้อง upload เข้า volume ก่อน)
- ข้อจำกัด: ได้สำเนาเฉพาะตอนเครื่องเปิด / ถ้า Railway CLI หลุด login งานจะล้มทุกรอบจนกว่าจะ `railway login` ใหม่

### 6.5 สำเนาใน bucket แบบ S3 (เตรียมไว้ ยังไม่เปิด)
server อัป backup ขึ้น bucket แบบ S3 ได้ (Railway Bucket, Cloudflare R2 หรือที่อื่นที่พูด S3) ยังไม่ได้สร้าง bucket (Railway Bucket คิด $0.015/GB-เดือน)
- หลัง backup ทุกครั้ง (ตามรอบ, start, shutdown, เกมจบ) อัปไฟล์ที่ bucket ยังไม่มีชื่อนั้น (ไม่อัปซ้ำ) อัปล้ม = ไฟล์ในเครื่องยังอยู่ รอบถัดไปอัปให้ / log `[backup] offsite: uploaded ...` หรือ `[backup] offsite: offsite upload failed: HTTP 403` (ไม่มี credential ใน log) / timeout 120 วินาที
- bucket เก็บ `isekai-*` ตาม `BACKUP_KEEP` ล่าสุด ส่วน `gameend-*` เก็บถาวร
- ไม่ตั้ง `BACKUP_S3_BUCKET` = ข้าม log 1 บรรทัดตอน start: `[backup] offsite upload skipped (BACKUP_S3_BUCKET not set)`
- เปิดใช้ด้วย Railway Bucket: canvas → **+ Create → Bucket** → service `@isekai/server` → Variables ใส่เป็น reference (ไม่ต้องคัดลอก key เอง; `<bucket>` = ชื่อ bucket บน canvas):
  - `BACKUP_S3_BUCKET=${{<bucket>.BUCKET}}`, `BACKUP_S3_ENDPOINT=${{<bucket>.ENDPOINT}}`, `BACKUP_S3_REGION=${{<bucket>.REGION}}`, `BACKUP_S3_ACCESS_KEY_ID=${{<bucket>.ACCESS_KEY_ID}}`, `BACKUP_S3_SECRET_ACCESS_KEY=${{<bucket>.SECRET_ACCESS_KEY}}`
  - bucket เก่าที่แท็บ Credentials บอกให้ใช้ path-style: เพิ่ม `BACKUP_S3_PATH_STYLE=1`
- ตั้ง `BACKUP_S3_BUCKET` แล้วขาด endpoint / key ตัวไหน = server ไม่ start และ log ชื่อตัวแปร / `BACKUP_S3_ENDPOINT` ต้องเป็น origin (`https://host` ไม่มี path)
- localhost/dev ห้ามใช้ bucket เดียวกับ prod (การ keep ของ dev ลบ backup ของ prod)

### 6.3 ยังไม่ได้ทำ
- Railway volume backup ยังไม่เปิด (น่าจะต้องใช้ plan Pro) สำเนานอก volume มีแค่ที่ดึงลง PC (ข้อ 6.4)
- backup ตอนเกมจบ (ADR เขียนว่า "ตอน Session จบ") ตอนนี้มีแค่ตามรอบ + ตอน start (ถ้าไฟล์ล่าสุดเก่ากว่ารอบ) + ตอน shutdown

## แหล่งอ้างอิง (ตรวจ 2026-11-22)
- Railway Config as Code (deprecated, cutoff 2026-12-01): https://docs.railway.com/reference/config-as-code
- Railway Infrastructure as Code: https://docs.railway.com/infrastructure-as-code และ reference https://docs.railway.com/infrastructure-as-code/reference
- Railway pre-deploy command (ไม่ mount volume): https://docs.railway.com/guides/pre-deploy-command
- Railway volumes: https://docs.railway.com/reference/volumes
- Railway healthchecks: https://docs.railway.com/reference/healthchecks
- Railway restart policy: https://docs.railway.com/deployments/restart-policy
- Railpack Node (version / pnpm / workspace): https://railpack.com/languages/node
- Railway public networking (http → https): https://docs.railway.com/networking/public-networking/specs-and-limits
