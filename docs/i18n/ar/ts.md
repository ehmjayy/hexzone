# Hexzone: حزمة TypeScript

تطبيق TypeScript بدون تبعيات وآمن للمتصفح لـ [مواصفات Hexzone v0.1.0](../../SPEC.md).

يستخدم بنية TypeScript قابلة للمحو (`erasableSyntaxOnly: true`، استيرادات نسبية صريحة `.ts`) مع **صفر تبعيات في وقت التشغيل** و**صفر استيرادات Node.js داخل `src/`**، لذا يعمل بسلاسة في المتصفحات وVite وNode.js (v22.18+ مع الإزالة الأصلية للأنواع، تم التحقق على `v26.15.1`) وDeno وBun.

> **الحالة:** `private: true`، إصدار الحزمة `0.1.1` <!-- x-release-please-version -->، متوافقة مع مواصفات Hexzone `v0.1.0` (موزعة عبر GitHub Releases أثناء تجهيز npm). مرخصة بموجب Apache-2.0.

## الاستخدام

```ts
import {
  allNeighbors,
  boundary,
  bounds,
  children,
  decode,
  edgeNeighbors,
  encode,
  format,
  fromInt,
  fromLatLon,
  fromXyz,
  isValid,
  normalize,
  parent,
  toInt,
  toLatLon,
  toUri,
  toXyz,
  vertexNeighbors,
} from "hexzone";

const code = fromLatLon(37.7749, -122.4194, 12); // alias: encode
const [lat, lon] = toLatLon(code);               // alias: decode
const pretty = format(code);                     // △ + 5-5-2 grouping, then -4 chunks
const uri = toUri(code);                         // hexzone:<canonical>

// 3D unit-sphere Cartesian API
const xyz = toXyz(code);
const roundTripped = fromXyz(xyz[0], xyz[1], xyz[2], 12);

// Outward CCW zone geometry (unclosed, local apex first)
const corners = bounds(code);                    // Triangle<LatLon>
const ring = boundary(code, 4);                  // 3 * segmentsPerEdge vertices

// Hierarchy & neighbors (iterative, no recursion limit)
const par = parent(code);                        // string | null
const kids = children(code);                     // 16 codes in 0..f order
const [west, east, base] = edgeNeighbors(code);  // EdgeNeighbors
const verts = vertexNeighbors(code);             // 3, 7, or 9 sorted codes
const all = allNeighbors(code);                  // 6, 10, or 12 sorted codes

// Normalization & validation
const canonical = normalize("1A4C9-E2B70 F3");   // "1a4c9e2b70f3"
const ok = isValid(canonical);                   // true

// Compact uint64 packing (FR-12, precision 1..16 only)
const zoneId: bigint = toInt(code);
const back: string = fromInt(zoneId);
```

## الواجهة البرمجية العامة

- **الأنواع:** `LatLon` (`[lat: number, lon: number]`)، `Vec3` (`[x: number, y: number, z: number]`)، `Triangle<T>` (`[T, T, T]`)، `EdgeNeighbors` (`[west: string, east: string, base: string]`)
- **تحويلات الإحداثيات:** `fromLatLon` (`encode`)، `toLatLon` (`decode`)، `fromXyz`، `toXyz`
- **الهندسة والعرض:** `bounds`، `boundsXyz`، `boundary(code, segmentsPerEdge = 1)`، `boundaryXyz(code, segmentsPerEdge = 1)`
- **الهرمية والتجاور:** `parent`، `children`، `edgeNeighbors`، `vertexNeighbors`، `allNeighbors`
- **أدوات الرموز وFR-12:** `normalize`، `isValid`، `format`، `toUri`، `toInt`، `fromInt`

## قواعد التحقق والأخطاء

- يُرمى **`TypeError`** لأنواع الإدخال الخاطئة (مثل `code` غير نصي، أو إحداثيات غير رقمية، أو `precision` / `segmentsPerEdge` غير صحيح أو منطقي، أو إدخال غير `bigint` في `fromInt`).
- يُرمى **`RangeError`** للقيم خارج النطاق أو غير الصالحة (مثل `NaN`/`±Infinity`، و`lat ∉ [-90, 90]`، و`lon ∉ [-180, 180]`، والمتجه الصفري `(0, 0, 0)`، و`precision < 1`، و`segmentsPerEdge < 1`، والرموز المشوّهة، و`toInt` مع `len > 16`، أو `fromInt` مع `<= 0n` أو `> (1n << 64n) - 1n` أو الرقم الأول `9..f`).
- تستدعي كل دالة تقبل رمزًا الدالة `normalize(code)` أولًا: تزيل اختياريًا بادئة ASCII واحدة `hexzone:` (غير حساسة لحالة الأحرف) أو رمز مثلث Unicode واحد من مجموعة `SPEC.md` §3 (مسبوقًا اختياريًا بمسافات ASCII)، وتزيل `"-"` و`" "` من الباقي، وتتحقق من ASCII `/^[1-8][0-9a-fA-F]*$/` **قبل** التحويل إلى أحرف صغيرة.
- تضيف مكونات الإخراج `+ 0` عند الحاجة كي لا يُصدر `-0` أبدًا.

## ملاحظات `BigInt` وFR-12

يفقد النوع `Number` في JavaScript دقة الأعداد الصحيحة فوق `2^53 - 1`، ما يكسر الدقات `13–16` و`2^64 - 1`. لذا تُعيد `toInt(code)` قيمة `bigint`، وتشترط `fromInt(n)` **بصرامة قيمة `bigint`** (وترفض `Number` و`Boolean` و`String` و`null` بخطأ `TypeError`). وكلتاهما محصورتان في الدقات `1–16` (`uint64`).

## ملاحظات الدقة وسلامة المتصفح

- **الحتمية عبر اللغات:** مضمونة للدقات `p = 1..16` باستخدام IEEE 754 `float64` (مطابقة لتسامحات `SPEC.md` §5: `<= 1e-12°` لإحداثيات `(lat, lon)` و`<= 1e-14` للمتجه `(x, y, z)`).
- **دقة الإحداثيات `p > 16`:** بأفضل جهد دون حد أعلى صارم. يبلغ السقف العملي لـ `float64` نحو **`~p = 26`** حيث يقترب `1 ULP` من خط الطول من عرض المنطقة.
- **عمليات الهرمية والجيران:** تنفيذ تكراري دون حد أعلى صارم ودون خطر تجاوز عمق المكدس.
- **سلامة المتصفح:** لا يحتوي `src/` على تبعيات تشغيل أو استيرادات `node:*` أو إشارات إلى `process` أو `Buffer`.

## تشغيل الاختبارات

من داخل `implementations/ts/`:

```sh
npm test
```

أو مباشرةً:

```sh
node --test tests/*.test.ts
```
