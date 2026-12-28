# دریفت بی‌نهایت — Infinity Drift

**نسخهٔ زنده:** [contactdead.github.io/infinity-drift](https://contactdead.github.io/infinity-drift/)

![دریفت بی‌نهایت](docs/screenshots/desktop_fa_drive.png)

شبیه‌ساز واقع‌گرایانهٔ دریفت و رانندگی برای وب — یک جادهٔ رویه‌ای بی‌پایان، پنج خودرو، پنج اقلیم، چرخهٔ کامل شبانه‌روز و آب‌وهوای پویا. بدون مرحلهٔ بیلد، با Three.js و به‌صورت یک PWA آفلاین برای آیفون، اندروید و دسکتاپ.

## امکانات

- **جادهٔ بی‌نهایت:** قطعه‌های ۹۶ متری که به‌تدریج ساخته و قدیمی‌ها آزاد می‌شوند؛ بدون تکرار و بدون رشد حافظه. جنگل، کوهستان برفی، کویر با جادهٔ خاکی، دریاچه، دشت و روستاها با خانه، تیر چراغ، تابلو (فارسی + انگلیسی) و نرده.
- **فیزیک واقعی:** مدل لغزش لاستیک، انتقال وزن، دریفت با ترمز دستی، چسبندگی بر اساس سطح (آسفالت، خاک، خیس، برف)، گیربکس اتوماتیک و دستی با کلاچ، توربو، نیترو و برخورد نرم.
- **پنج خودرو:** سوپراسپرت، پیکاپ، رالی، ماسل، شاسی‌بلند — هر کدام با فیزیک، صدای موتور و کابین اختصاصی.
- **دوربین‌ها:** کابین با داشبورد کوتاه، عقربه‌های زنده، برف‌پاک‌کن، آینهٔ وسط و بغل؛ کاپوت، تعقیبی، دور و حالت عکاسی. کشیدن انگشت برای چرخش ۳۶۰ درجهٔ دید و بازگشت نرم.
- **گاراژ:** پیش‌نمایش سه‌بعدی زنده، رنگ و جلا، موتور، توربو، لاستیک، بال، کاپوت، کربن، بدنهٔ پهن، سپرها، تجهیزات سقف، رینگ و اندازه، و اسلایدرهای تیونینگ؛ همه ذخیره می‌شوند و روی ظاهر و فیزیک اثر دارند.
- **گرافیک:** تن‌مپینگ ACES، بافت‌های عکس واقعی + نویز رویه‌ای، نرمال‌مپ سنگ، چاله‌های آب با زبری جدا، سایهٔ تماس و AO، سایه‌های نرم، کلیرکت، انعکاس جادهٔ خیس، مه کوهستان، پرتو خورشید، بلوم و محو حرکتی لبه‌ها — هر کدام قابل خاموش/روشن کردن.
- **عملکرد:** پنج پیش‌تنظیم (صرفه‌جویی باتری، پایین، متوسط، بالا، فوق‌العاده). گوشی‌ها روی پایین، گوشی‌های ضعیف روی صرفه‌جویی باتری و دسکتاپ روی متوسط شروع می‌کنند. کیفیت تطبیقی اول از همه رزولوشن را کم می‌کند و نوسان ندارد.
- **رابط:** کامل فارسی (راست‌به‌چپ) و انگلیسی، تم آبی، HUD موبایل با فرمان سمت چپ (هرگز آینه نمی‌شود) و پدال‌های گاز/ترمز سمت راست. حالت آزاد و حالت دریفت با امتیاز، ضریب و بهترین رکورد.
- **صدا:** همهٔ صداها با Web Audio ساخته می‌شوند؛ موتور هر خودرو، سوت و فوت توربو، جیرجیر لاستیک، خراش گارد، باران، باد، پرندگان، بوق و رعد.
- **آفلاین:** سرویس‌ورکر همهٔ فایل‌ها را ذخیره می‌کند؛ بعد از اولین بازدید، بازی کاملاً آفلاین اجرا می‌شود.

## کنترل‌ها

| کار | دسکتاپ | لمسی |
|---|---|---|
| گاز / ترمز | `W` / `S` یا `↑` / `↓` | پدال‌های سمت راست |
| فرمان | `A` / `D` یا `←` / `→` | دکمه‌های سمت چپ |
| ترمز دستی | `Space` | دکمهٔ دستی |
| نیترو | `N` | دکمهٔ نیترو |
| دنده | `Shift` / `Ctrl` | — |
| کلاچ | `Z` | — |
| دنده عقب (اتوماتیک) | `R` یا نگه‌داشتن ترمز در توقف | نگه‌داشتن ترمز در توقف |
| دوربین | `C` | دکمهٔ دوربین |
| چراغ / راهنما / خطر / برف‌پاک‌کن | `L` / `Q E` / `F` / `M` | دکمه‌های میان‌بر |
| بوق | `H` | دکمهٔ بوق |
| حالت عکاسی / توقف | `P` / `Esc` | منوی توقف |

برای چرخش دید، روی صحنه بکشید. حالت‌های کنترل (لمسی، شیب گوشی، صفحه‌کلید، دسته بازی) در تنظیمات قابل انتخاب‌اند.

## اجرا و تست

بدون بیلد است؛ کافی است پوشه را با یک سرور ساده سرو کنید:

```bash
python3 -m http.server 8080
# http://127.0.0.1:8080
```

اجرای تست‌ها:

```bash
node tests/physics.test.mjs          # تست‌های فیزیک، خودروها، قطعات و تیونینگ
pip install playwright               # + یک Chromium؛ در صورت نیاز CHROMIUM_PATH را تنظیم کنید
python3 tests/run_tests.py           # تست‌های سرتاسری، آفلاین، حافظه و چیدمان همهٔ دستگاه‌ها
```

تست‌ها خروجی صفر خطای کنسول را برای دسکتاپ، گوشی افقی و گوشی عمودی در هر دو زبان بررسی می‌کنند و از صفحه‌ها عکس می‌گیرند (`docs/screenshots/`).

## نصب روی دستگاه

- **اندروید / دسکتاپ:** از منوی مرورگر یا دکمهٔ «نصب برنامه» در بازی استفاده کنید.
- **آیفون / آیپد (Safari):** دکمهٔ اشتراک‌گذاری ← «افزودن به صفحهٔ اصلی».

## ساختار

```
index.html · manifest.webmanifest · sw.js · css/style.css
js/ config.js · physics.js · road.js · world.js · vehicles.js · audio.js · ui.js · main.js
vendor/ Three.js r170 (محلی، بدون CDN)
assets/ بافت‌های عکس (CC0 از ambientCG) و آیکون‌ها
fonts/ وزیرمتن
tests/ تست‌های Node و Playwright
```

---

# Infinity Drift (English)

**Live:** [contactdead.github.io/infinity-drift](https://contactdead.github.io/infinity-drift/)

![Infinity Drift](docs/screenshots/desktop_en_drive.png)

A realistic, endless drift and driving simulator for the web — one procedural infinite road, five vehicles, five biomes, a full day/night cycle and living weather. No build step, Three.js, installable offline PWA for iPhone, Android and desktop.

## Highlights

- **Infinite road:** 96 m chunks streamed and time-sliced, old chunks disposed, never repeating. Forest, snowy mountains, desert dirt road, lakes, meadows and villages with houses, lamps, bilingual signs and guardrails.
- **Physics:** tyre slip, weight transfer, handbrake drift, surface grip (asphalt, dirt, wet, snow), automatic & manual gearbox with clutch, turbo, nitro and soft traffic collisions.
- **Five vehicles — types only:** Supercar, Truck, Rally, Muscle, SUV, each with its own physics, engine sound and detailed cockpit.
- **Cameras & cabin:** low-dashboard cockpit with smooth live gauges, wipers, rear-view and side mirrors, plus hood, chase, far and photo cameras. Drag anywhere to look 360°; the view glides back on release. No exterior body can poke into the cockpit.
- **Garage:** live 3D preview, paint & finish, engine, turbo, tyres, spoiler, bonnet, carbon, wide body, bumpers, roof items, rim style & size, and per-vehicle tuning sliders. Everything persists and changes both look and physics.
- **Graphics toggles:** ACES filmic tone mapping, real photo textures + procedural noise, normal-mapped rock cracks, wet/dry roughness split, contact shadows & AO, soft shadows, clear-coat, wet-road reflection, mountain mist, sun rays, edge motion blur and bloom.
- **Performance first:** Battery Saver, Low, Medium, High, Ultra presets. Phones start on Low, weak phones on Battery Saver, desktops on Medium — never High automatically. Adaptive resolution reacts quickly without oscillating.
- **Bilingual UI & HUD:** complete Persian (RTL) and English, blue theme. Steering buttons sit on the left in every language; pedal-shaped gas/brake sit bottom-right. Free Drive and Drift modes (score, combo, saved best).
- **Audio:** fully synthesized — per-vehicle engine, turbo whistle & blow-off, tyre squeal, guardrail scrape, rain, wind, birds, horn and thunder.
- **Offline:** a service worker precaches every asset, so after the first visit the game runs fully offline.

## Controls

Drive `WASD` / arrows · Handbrake `Space` · Nitro `N` · Gears `Shift`/`Ctrl` · Clutch `Z` · Reverse `R` (or hold brake at a standstill in automatic) · Camera `C` · Lights `L` · Indicators `Q`/`E` · Hazards `F` · Horn `H` · Wipers `M` · Photo `P` · Pause `Esc`. Drag on the scene to look around. Touch, tilt, keyboard and gamepad schemes are selectable in Settings.

## Run & test

```bash
python3 -m http.server 8080      # open http://127.0.0.1:8080
node tests/physics.test.mjs
pip install playwright           # plus a Chromium binary (set CHROMIUM_PATH if needed)
python3 tests/run_tests.py
```

The suite covers physics, all vehicles and parts, 6+ km streaming with bounded memory, PWA/offline reload, every feature, and all layouts (desktop, phone landscape, phone portrait in Persian and English) with zero console errors. Screenshots land in `docs/screenshots/`.

## Install

- **Android / desktop:** use the browser's Install app action or the in-game Install button.
- **iPhone / iPad (Safari):** Share → Add to Home Screen. Launch once online so all road textures are cached.

## Credits

Design, code, physics and synthesized audio: Infinity Drift. Built with [Three.js](https://threejs.org/) r170 (MIT, vendored locally). Photo textures from [ambientCG](https://ambientcg.com/) (CC0). UI font: Vazirmatn (SIL OFL).
