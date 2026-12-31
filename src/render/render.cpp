// 구슬 하이라이트 렌더러: CPU 레이트레이서 (외부 라이브러리·GPU 불필요).
// 월넛 벽, 황동 레일, 강철 핀, 유리·에나멜 구슬. 고정 장치의 그림자는 한 번 굽고 움직이는 것의 그림자는 해석적으로 구한다.
//   render scene.txt [--scale 1] [--spp 10] [--from A] [--to B] > raw rgb24
#include <atomic>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <functional>
#include <iostream>
#include <string>
#include <thread>
#include <vector>
#include <algorithm>
using namespace std;

struct V { float x, y, z; };
static inline V operator+(V a, V b) { return {a.x + b.x, a.y + b.y, a.z + b.z}; }
static inline V operator-(V a, V b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
static inline V operator*(V a, float s) { return {a.x * s, a.y * s, a.z * s}; }
static inline V operator*(V a, V b) { return {a.x * b.x, a.y * b.y, a.z * b.z}; }
static inline float dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static inline V cross(V a, V b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
static inline V norm(V a) { return a * (1.f / sqrtf(dot(a, a))); }
static inline float clampf(float v, float a, float b) { return v < a ? a : v > b ? b : v; }
static inline float mixf(float a, float b, float t) { return a + (b - a) * t; }
static inline V mix(V a, V b, float t) { return a + (b - a) * t; }
static inline float smooth(float a, float b, float x) { float t = clampf((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
static const float PI = 3.14159265f;

struct Rng { uint32_t s; float f() { s = s * 747796405u + 2891336453u; uint32_t w = ((s >> ((s >> 28) + 4)) ^ s) * 277803737u; return ((w >> 22) ^ w) * 2.3283064e-10f; } };
static inline uint32_t hashi(uint32_t x) { x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; return x ^ (x >> 16); }
static inline float h3(int x, int y, int z) { return hashi(x * 73856093u ^ y * 19349663u ^ z * 83492791u) * 2.3283064e-10f; }
static float vnoise(float x, float y, float z) {
  int ix = (int)floorf(x), iy = (int)floorf(y), iz = (int)floorf(z);
  float fx = x - ix, fy = y - iy, fz = z - iz;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  float r[2];
  for (int k = 0; k < 2; k++) {
    float a = mixf(h3(ix, iy, iz + k), h3(ix + 1, iy, iz + k), fx), b = mixf(h3(ix, iy + 1, iz + k), h3(ix + 1, iy + 1, iz + k), fx);
    r[k] = mixf(a, b, fy);
  }
  return mixf(r[0], r[1], fz);
}


// ---------- 조명: 어두운 공방, 왼쪽 위 따뜻한 텅스텐 스포트라이트 ----------
static const V KEY = norm({-0.62f, 0.74f, 0.66f});
static const float KEY_ANG = 0.075f, KEY_E = 9.2f;
static const V KC = {1.0f, 0.86f, 0.68f};
static V KU, KW; static float CX = 0, CY = 0, VW = 9.6f; // 지금 프레임의 카메라
static float boxLight(V d, V dir, V u, V v, float hw, float hh, float soft) {
  float c = dot(d, dir); if (c <= 0.05f) return 0; float a = fabsf(dot(d, u) / c), b = fabsf(dot(d, v) / c);
  return (1 - smooth(hw - soft, hw + soft, a)) * (1 - smooth(hh - soft, hh + soft, b));
}
static V envLight(V d, bool key, float rough) {
  static const V SD = norm({0.95f, 0.05f, 0.42f}), SU = norm(cross({0, 1, 0}, SD)), SV = cross(SD, SU), TD = norm({-0.15f, 0.95f, 0.45f}), TU = norm(cross({0, 0, 1}, TD)), TV = cross(TD, TU);
  V c = mix(V{0.035f, 0.024f, 0.018f}, V{0.20f, 0.165f, 0.13f}, smooth(-0.3f, 1, d.y)); float s = 0.05f + rough * 0.7f;
  c = c + V{1.5f, 1.28f, 1.0f} * boxLight(d, TD, TU, TV, 0.55f, 0.28f, s + 0.1f) + V{0.55f, 0.60f, 0.70f} * boxLight(d, SD, SU, SV, 0.10f, 0.9f, s);
  if (key) c = c + V{15.f, 12.6f, 9.6f} * boxLight(d, KEY, KU, KW, 0.20f, 0.20f, s) * (1 / (1 + rough * 5));
  return c;
}
// 스포트라이트의 밝은 자리. 카메라를 따라가 어디를 비춰도 같은 분위기를 유지한다
static inline float pool(V p) { float q = 9.6f / VW, x = (p.x - CX) * q + 1.3f, y = (p.y - CY) * q - 2.0f; return 0.34f + 0.80f * expf(-(x * x / 30 + y * y / 62)); }

// ---------- 장면 ----------
enum Mat { BRASS = 1, STEEL = 2, RUBBER = 3, CORD = 4 };
struct Cap { V a, b; float r; int m; }; struct Cyl { float x, y, r, z0, z1; int m; };
static vector<Cap> caps; static vector<Cyl> cyls;
static int W, H, FR, SUB, NB = 0, NR = 0, ND = 0; static float FPSV, TOP, BOT, PLANE = 0.45f, LIFT = 4;
static vector<float> track, cam, brad, rrad; static vector<int> bmat, bnum, rmat; static vector<Cyl> dyn;
static const float CELL = 0.5f, XR = 7.f, ZTOP = 1.05f; static int GX, GY; static vector<vector<int>> gCap, gCyl, gBall, gRod, gDyn, gShade;
struct Sub { vector<V> c, a, b, d; vector<float> ang; };
struct Now { const Sub *p, *q; float f; V c(int k) const { return mix(p->c[k], q->c[k], f); } V d(int k) const { return mix(p->d[k], q->d[k], f); } float ang(int k) const { return mixf(p->ang[k], q->ang[k], f); } V a(int k) const { return mix(p->a[k], q->a[k], f); } V b(int k) const { return mix(p->b[k], q->b[k], f); } };
struct Hit { float t = 1e9f; int type = -1, id = 0, m = 0; V n, p; bool cap = false; float cx = 0, cy = 0; }; // type 0 벽, 1 금속, 3 구슬
static inline int cellOf(float x, float y) { int i = (int)floorf((x + XR) / CELL), j = (int)floorf((TOP - y) / CELL); return i < 0 || j < 0 || i >= GX || j >= GY ? -1 : j * GX + i; }
static inline bool hitBall(V c, float R, V o, V d, float tmax, float& t) { V q = o - c; float b = dot(q, d), D = b * b - (dot(q, q) - R * R); if (D < 0) return false; t = -b - sqrtf(D); return t > 1e-4f && t < tmax; }
static inline bool hitCap(V a, V b, float R, V o, V d, float tmax, float& t, V& n) {
  V ba = b - a, oa = o - a; float bb = dot(ba, ba), bd = dot(ba, d), bo = dot(ba, oa), od = dot(oa, d), oo = dot(oa, oa), A = bb - bd * bd, B = bb * od - bo * bd, C = bb * oo - bo * bo - R * R * bb, D = B * B - A * C;
  if (D < 0) return false; t = A > 1e-9f ? (-B - sqrtf(D)) / A : 0; float y = bo + t * bd;
  if (!(A > 1e-9f && y > 0 && y < bb)) { V oc = y <= 0 ? oa : o - b; float e = dot(d, oc), f = dot(oc, oc) - R * R, h = e * e - f; if (h < 0) return false; t = -e - sqrtf(h); y = y <= 0 ? 0 : bb; }
  if (t < 1e-4f || t >= tmax) return false; n = norm(oa + d * t - ba * (y / bb)); return true;
}
static inline bool hitCyl(const Cyl& c, V o, V d, float tmax, float& t, V& n, bool& cap) {
  float ox = o.x - c.x, oy = o.y - c.y;
  if (d.z < -1e-6f && o.z > c.z1) { float q = (c.z1 - o.z) / d.z, x = ox + d.x * q, y = oy + d.y * q, r2 = x * x + y * y; if (r2 < c.r * c.r && q > 1e-4f && q < tmax) { t = q; cap = true; float e = clampf((sqrtf(r2) - (c.r - 0.02f)) / 0.02f, 0, 1); n = norm(V{x / c.r * e * 1.2f, y / c.r * e * 1.2f, 1}); return true; } }
  float a = d.x * d.x + d.y * d.y, b = ox * d.x + oy * d.y, q = ox * ox + oy * oy - c.r * c.r, D = b * b - a * q; if (D < 0 || a < 1e-9f) return false;
  t = (-b - sqrtf(D)) / a; if (t < 1e-4f || t >= tmax) return false; float z = o.z + d.z * t; if (z < c.z0 || z > c.z1) return false; cap = false; n = {(ox + d.x * t) / c.r, (oy + d.y * t) / c.r, 0}; return true;
}
static Hit trace(V o, V d, const Now* N, int skip, bool any = false) {
  Hit h; float t0 = 0, t1 = 1e9f; if (d.z < 0) { t1 = -o.z / d.z; if (o.z > ZTOP) t0 = (ZTOP - o.z) / d.z; } else if (d.z > 1e-6f) t1 = (ZTOP - o.z) / d.z;
  float x = o.x + d.x * t0, y = o.y + d.y * t0; int i = (int)floorf((x + XR) / CELL), j = (int)floorf((TOP - y) / CELL), si = d.x > 0 ? 1 : -1, sj = d.y > 0 ? -1 : 1;
  float dx = fabsf(d.x) > 1e-7f ? CELL / fabsf(d.x) : 1e9f, dy = fabsf(d.y) > 1e-7f ? CELL / fabsf(d.y) : 1e9f, nx = fabsf(d.x) > 1e-7f ? t0 + ((-XR + (i + (si > 0)) * CELL) - x) / d.x : 1e9f, ny = fabsf(d.y) > 1e-7f ? t0 + ((TOP - (j + (sj > 0)) * CELL) - y) / d.y : 1e9f, t = t0, q; V n; bool cap;
  auto metal = [&](int m, bool c, float ax, float ay) { h.t = q; h.type = 1; h.m = m; h.n = n; h.cap = c; h.cx = ax; h.cy = ay; };
  for (int g = 0; g < 60 && t < t1 && t < h.t; g++) {
    if (i < 0 || j < 0 || i >= GX || j >= GY) { if ((i < 0 && si < 0) || (i >= GX && si > 0) || (j < 0 && sj < 0) || (j >= GY && sj > 0)) break; }
    else { const int c = j * GX + i;
      for (int k : gCap[c]) if (hitCap(caps[k].a, caps[k].b, caps[k].r, o, d, h.t, q, n)) { metal(caps[k].m, false, 0, 0); if (any) return h; }
      for (int k : gCyl[c]) if (hitCyl(cyls[k], o, d, h.t, q, n, cap)) { metal(cyls[k].m, cap, cyls[k].x, cyls[k].y); if (any) return h; }
      if (N) {
        for (int k : gBall[c]) if (k != skip && hitBall(N->c(k), brad[k], o, d, h.t, q)) { h.t = q; h.type = 3; h.id = k; h.cap = false; }
        for (int k : gRod[c]) if (hitCap(N->a(k), N->b(k), rrad[k], o, d, h.t, q, n)) metal(rmat[k], false, 0, 0);
        for (int k : gDyn[c]) { Cyl y2 = dyn[k]; V p = N->d(k); y2.x = p.x; y2.y = p.y; if (hitCyl(y2, o, d, h.t, q, n, cap)) metal(y2.m, cap, p.x, p.y); }
      } }
    if (nx < ny) { t = nx; nx += dx; i += si; } else { t = ny; ny += dy; j += sj; }
  }
  if (d.z < -1e-6f && t1 < h.t) { h = Hit(); h.t = t1; h.type = 0; h.n = {0, 0, 1}; }
  if (h.type >= 0) { h.p = o + d * h.t; if (h.type == 3) h.n = norm(h.p - N->c(h.id)); }
  return h;
}
static void parallel(int n, int grain, const function<void(int)>& fn) {
  int nt = max(1u, thread::hardware_concurrency()); atomic<int> next{0}; vector<thread> th;
  for (int k = 0; k < nt; k++) th.emplace_back([&] { for (;;) { int a = next.fetch_add(grain); if (a >= n) break; for (int i = a; i < min(n, a + grain); i++) fn(i); } });
  for (auto& t : th) t.join();
}

// ---------- 월넛 벽 (장면 전체를 한 번에 그려 둔다) ----------
static const float WT = 150.f, WX = 5.6f; static int TW, TH; static vector<uint8_t> wood; // 감마 2 로 저장
static V walnut(float x, float y) {
  float w = (vnoise(x * 0.35f, y * 0.10f, 1) - 0.5f) * 2.6f + (vnoise(x * 1.1f, y * 0.22f, 2) - 0.5f) * 0.75f + (vnoise(x * 3.5f, y * 0.5f, 3) - 0.5f) * 0.12f; // 세로결이 굽이치는 무늬
  float r = (x + w) * 2.3f, f = r - floorf(r), id = h3((int)floorf(r), 5, 9); float ring = f < 0.72f ? f / 0.72f : (1 - f) / 0.28f; ring = ring * ring * (0.45f + 0.55f * id);
  float band = vnoise((x + w) * 0.8f, y * 0.05f, 4), fib = vnoise((x + w * 0.25f) * 42, y * 1.6f, 5) * 0.55f + vnoise((x + w * 0.1f) * 95, y * 3.2f, 6) * 0.45f;
  float pore = smooth(0.70f, 0.86f, vnoise((x + w * 0.12f) * 70, y * 2.4f, 7)) * smooth(0.35f, 0.7f, vnoise(x * 2.5f + w, y * 0.6f, 8));
  V c = mix(V{0.122f, 0.055f, 0.029f}, V{0.036f, 0.0150f, 0.0086f}, clampf(ring * 0.75f + (band - 0.5f) * 0.9f + (fib - 0.5f) * 0.55f + 0.18f, 0, 1));
  return c * (0.88f + 0.24f * fib) * (1 - 0.55f * pore);
}
static inline V wallTex(float x, float y) {
  float fx = clampf((x + WX) * WT - 0.5f, 0, TW - 1.01f), fy = clampf((TOP - y) * WT - 0.5f, 0, TH - 1.01f); int i = (int)fx, j = (int)fy; fx -= i; fy -= j; const uint8_t* p = &wood[((size_t)j * TW + i) * 3]; const uint8_t* q = p + TW * 3; float o[3];
  for (int k = 0; k < 3; k++) { float v = mixf(mixf(p[k], p[k + 3], fx), mixf(q[k], q[k + 3], fx), fy) / 255.f; o[k] = v * v; } return {o[0], o[1], o[2]};
}
// ---------- 굽기: 고정 장치가 벽에 드리우는 그림자(촘촘)와 은은한 주변광(성김) ----------
static const float KR = 44.f, AR = 10.f; static int KWd, KHt, AWd, AHt; static vector<float> kmap, amap;
static inline float bil(const vector<float>& m, int w, int h, float r, float x, float y) { float fx = clampf((x + XR) * r - 0.5f, 0, w - 1.01f), fy = clampf((TOP - y) * r - 0.5f, 0, h - 1.01f); int i = (int)fx, j = (int)fy; fx -= i; fy -= j; const float* p = &m[(size_t)j * w + i]; return mixf(mixf(p[0], p[1], fx), mixf(p[w], p[w + 1], fx), fy); }
static V keyDir(float u, float v) { float a = sqrtf(u) * KEY_ANG, ph = 2 * PI * v; return norm(KEY + KU * (a * cosf(ph)) + KW * (a * sinf(ph))); }
static void bake(int nk, int na) {
  KWd = 2 * XR * KR; KHt = (TOP - BOT) * KR; kmap.assign((size_t)KWd * KHt, 1); AWd = 2 * XR * AR; AHt = (TOP - BOT) * AR; amap.assign((size_t)AWd * AHt, 1);
  parallel(KHt, 8, [&](int j) { for (int i = 0; i < KWd; i++) { float x = (i + 0.5f) / KR - XR, y = TOP - (j + 0.5f) / KR; if (fabsf(x) > WX) continue; Rng r{hashi(j * KWd + i)}; float o = r.f(); int ok = 0; for (int k = 0; k < nk; k++) { float v = k * 0.61803399f + o; if (trace({x, y, 0.001f}, keyDir((k + 0.5f) / nk, v - floorf(v)), nullptr, -1, true).type < 0) ok++; } kmap[(size_t)j * KWd + i] = (float)ok / nk; } });
  parallel(AHt, 4, [&](int j) { for (int i = 0; i < AWd; i++) { float x = (i + 0.5f) / AR - XR, y = TOP - (j + 0.5f) / AR; Rng r{hashi(j * AWd + i + 77)}; float o = r.f(), ok = 0; for (int k = 0; k < na; k++) { float s = sqrtf((k + 0.5f) / na), v = 2 * PI * (k * 0.61803399f + o); if (trace({x, y, 0.001f}, norm({s * cosf(v), s * sinf(v), sqrtf(1 - s * s) + 0.01f}), nullptr, -1, true).type < 0) ok++; } amap[(size_t)j * AWd + i] = ok / na; } });
}
// ---------- 구슬 ----------
struct BallMat { V tint; bool glass; }; // 유리는 투과색, 에나멜은 표면색
static const BallMat BM[24] = {{{0.86f, 0.020f, 0.045f}, true}, {{0.020f, 0.46f, 0.13f}, true}, {{0.83f, 0.76f, 0.62f}, false}, {{0.035f, 0.17f, 0.90f}, true}, {{1.0f, 0.42f, 0.025f}, true}, {{0.016f, 0.015f, 0.017f}, false},
  {{0.02f, 0.62f, 0.66f}, true}, {{0.74f, 0.20f, 0.085f}, false}, {{0.52f, 0.10f, 0.62f}, true}, {{0.27f, 0.42f, 0.30f}, false}, {{0.80f, 0.82f, 0.84f}, true}, {{0.83f, 0.55f, 0.10f}, false},
  {{0.88f, 0.30f, 0.40f}, false}, {{0.50f, 0.80f, 0.08f}, true}, {{0.030f, 0.055f, 0.20f}, false}, {{0.40f, 0.66f, 0.96f}, true}, {{0.42f, 0.41f, 0.40f}, false}, {{0.36f, 0.13f, 0.03f}, true}, {{0.015f, 0.20f, 0.19f}, false}, {{0.96f, 0.50f, 0.46f}, true}, {{0.21f, 0.035f, 0.20f}, false}, {{0.92f, 0.82f, 0.10f}, true}, {{0.26f, 0.020f, 0.022f}, false}, {{0.36f, 0.86f, 0.66f}, true}};
static vector<uint8_t> atlas; static const int AS = 128; static int AN = 0; // 번호 메달 (가로 한 줄)
struct Probe { V cube[6]; float key; }; struct Frame { Sub b[9]; vector<Probe> pr; };
static inline float strip(float x) { x = clampf(x, -1, 1); return 0.5f + (x * sqrtf(max(0.f, 1 - x * x)) + asinf(x)) / PI; } // 원판에서 왼쪽 x 까지의 넓이 비율

// 움직이는 물체의 그림자 (해석적이라 노이즈가 없다). 유리구슬은 색이 비치고 가운데가 밝게 모인다
static void shadow(V p, V n, const Now& N, V& amb, V& key, int skip = -1) {
  const int cell = cellOf(p.x, p.y); if (cell < 0) return;
  for (int e : gShade[cell]) {
    if (e == skip) continue; const bool ball = e < NB; V c; float R; if (ball) { c = N.c(e); R = brad[e]; } else { const Cyl& y = dyn[e - NB]; c = N.d(e - NB); c.z = (y.z0 + y.z1) / 2; R = y.r; }
    V d = c - p; float d2 = dot(d, d); if (d2 < 1e-6f) continue; float s2 = R * R / d2;
    if (s2 > 0.02f) { float occ = clampf(dot(n, d) / sqrtf(d2) * 0.9f + 0.1f, 0, 1) * min(1.f, s2) * smooth(0.02f, 0.1f, s2); amb = amb * (1 - occ * 0.85f); }
    float k = dot(d, KEY); if (k <= 0) continue; float q = R + k * KEY_ANG * 1.1f; if (d2 - k * k > q * q) continue;
    float dist = sqrtf(d2), a = asinf(min(1.f, R / dist)), sep = acosf(min(1.f, k / dist)), cov = 1 - smooth(fabsf(a - KEY_ANG), a + KEY_ANG, sep); if (a < KEY_ANG) cov *= (a * a) / (KEY_ANG * KEY_ANG);
    V thru{0, 0, 0}; if (ball && BM[bmat[e]].glass) { float u = sqrtf(max(0.f, d2 - k * k)) / R; thru = BM[bmat[e]].tint * (0.10f + 1.5f * expf(-u * u * 7)); } key = key * (V{1, 1, 1} * (1 - cov) + thru * cov);
  }
  for (int k : gRod[cell]) { V u = N.b(k) - N.a(k), w = p - N.a(k); float uu = dot(u, u), uk = dot(u, KEY), wk = dot(w, KEY), uw = dot(u, w), den = uu - uk * uk; if (den < 1e-6f) continue;
    float m = clampf((uw - uk * wk) / den, 0, 1); V d = N.a(k) + u * m - p; float c = dot(d, KEY); if (c <= 0.02f) continue; float s2 = dot(d, d) - c * c, R = rrad[k], q = R + c * KEY_ANG; if (s2 > q * q) continue; float s = sqrtf(max(0.f, s2)) / (c * KEY_ANG), h = R / (c * KEY_ANG); key = key * (1 - (strip(s + h) - strip(s - h))); }
}
static inline float fres(float c, float f0) { float m = 1 - c, m2 = m * m; return f0 + (1 - f0) * m2 * m2 * m; }
static V shadeWall(V p, const Now* N, bool detail, int skip = -1) {
  V a = wallTex(p.x, p.y); float g = pool(p); V amb = V{0.62f, 0.50f, 0.40f} * bil(amap, AWd, AHt, AR, p.x, p.y), key = KC * (KEY_E * KEY.z * bil(kmap, KWd, KHt, KR, p.x, p.y));
  if (N) shadow(p, {0, 0, 1}, *N, amb, key, skip); 
  V c = a * ((amb * (0.55f + 0.45f * g) + key * g) * (1 / PI));
  if (detail) { float lum = a.x; c = c + key * (g * 0.0042f * (0.5f + 5 * lum)); } // 오일 마감의 옅은 윤기
  return c;
}
static float brush(const Hit& h, V& t) { // 결 방향: 앞면은 동심원, 옆면은 축 둘레
  if (h.cap) { float x = h.p.x - h.cx, y = h.p.y - h.cy, r = sqrtf(x * x + y * y) + 1e-5f; t = {x / r, y / r, 0}; return vnoise(r * 170, 3, 1) - 0.5f; }
  t = {0, 0, 1}; return 0;
}
static V metalTint(int m) { return m == BRASS ? V{0.88f, 0.600f, 0.255f} : m == STEEL ? V{0.66f, 0.665f, 0.68f} : V{0.05f, 0.045f, 0.042f}; }
static V shadeFar(const Hit& h, V d, const Now& N, const Frame& F, int skip); // 반사·굴절 너머
static V medal(int id, V n, float ang, V base) { // 앞면의 번호 메달. 구슬이 구르면 같이 돈다
  if (n.z < 0.7f || bnum[id] < 0) return base; float c = cosf(ang), s = sinf(ang), x = (n.x * c + n.y * s) / 0.52f, y = (-n.x * s + n.y * c) / 0.52f, r = sqrtf(x * x + y * y); if (r > 1) return base;
  float u = (x * 0.5f + 0.5f) * AS - 0.5f, v = (0.5f - y * 0.5f) * AS - 0.5f; int i = clamp((int)floorf(u), 0, AS - 2), j = clamp((int)floorf(v), 0, AS - 2); u = clampf(u - i, 0, 1); v = clampf(v - j, 0, 1); const int off = bnum[id] * AS; auto g = [&](int a, int b) { return atlas[(size_t)b * AS * AN + off + a] / 255.f; };
  float ink = mixf(mixf(g(i, j), g(i + 1, j), u), mixf(g(i, j + 1), g(i + 1, j + 1), u), v); V m = mix(V{0.80f, 0.73f, 0.60f}, V{0.018f, 0.014f, 0.012f}, ink); return mix(m, base, smooth(0.93f, 0.99f, r));
}
static V ballBody(V p, V n, const Now& N, const Frame& F, int id, V alb) {
  const Probe& L = F.pr[id]; V n2 = n * n, e = L.cube[n.x > 0 ? 0 : 1] * n2.x + L.cube[n.y > 0 ? 2 : 3] * n2.y + L.cube[n.z > 0 ? 4 : 5] * n2.z, key = KC * (KEY_E * L.key * pool(p)); shadow(p, n, N, e, key, id);
  return alb * ((e + key * clampf((dot(n, KEY) + 0.06f) / 1.06f, 0, 1)) * (1 / PI));
}
static V shadeMetal(const Hit& h, V d, const Now& N, const Frame& F, Rng* rng, bool deep) {
  V t; float b = brush(h, t); float rough = h.m == STEEL ? 0.07f : h.m == RUBBER ? 0.4f : 0.13f; V n = h.n;
  if (rng) { n = n + V{rng->f() - 0.5f, rng->f() - 0.5f, rng->f() - 0.5f} * (rough * 0.55f) + t * ((rng->f() - 0.5f) * (h.cap ? 0.55f : 0.16f) + b * 0.10f); n = norm(n); }
  V r = d - n * (2 * dot(d, n)); if (dot(r, h.n) < 0) r = r - h.n * (2 * dot(r, h.n)); r = norm(r);
  V amb{1, 1, 1}, key{1, 1, 1}; shadow(h.p, h.n, N, amb, key); float g = 0.45f + 0.55f * pool(h.p); V c;
  if (deep) { Hit q = trace(h.p + h.n * 0.003f, r, &N, -1); c = q.type < 0 ? envLight(r, true, rough) * g : shadeFar(q, r, N, F, -1); } else c = envLight(r, true, 0.3f) * g;
  V tint = metalTint(h.m); float f = fres(max(0.f, -dot(d, h.n)), 0); c = c * mix(tint, V{1, 1, 1}, f * 0.8f) * (0.35f + 0.65f * amb.x);
  float lit = 1; if (deep) lit = trace(h.p + h.n * 0.004f, keyDir(rng ? rng->f() : 0.3f, rng ? rng->f() : 0.2f), nullptr, -1, true).type < 0 ? 1 : 0; // 넓게 퍼지는 새틴 광
  float w = max(0.f, dot(h.n, KEY)); return c + tint * KC * key * (KEY_E * lit * pool(h.p) * (0.045f * w + (h.m == RUBBER ? 0.f : 0.16f) * powf(max(0.f, dot(norm(KEY - d), h.n)), 22)));
}
static V shadeFar(const Hit& h, V d, const Now& N, const Frame& F, int skip) {
  if (h.type < 0) return envLight(d, true, 0.05f); if (h.type == 0) return shadeWall(h.p, &N, false, skip); if (h.type == 1) return shadeMetal(h, d, N, F, nullptr, false);
  const BallMat& m = BM[bmat[h.id]]; return ballBody(h.p, h.n, N, F, h.id, medal(h.id, h.n, N.ang(h.id), m.glass ? m.tint * 0.35f : m.tint));
}
static V radiance(V o, V d, const Frame& F, const Now& N, Rng& rng, int& cls, bool wallOnly) {
  Hit h; if (wallOnly) { h.type = 0; h.t = -o.z / d.z; h.p = o + d * h.t; } else h = trace(o, d, &N, -1);
  cls = h.type; if (h.type < 0) return {0, 0, 0}; if (h.type == 0) return shadeWall(h.p, &N, true); if (h.type == 1) return shadeMetal(h, d, N, F, &rng, true);
  const int id = h.id; const BallMat& m = BM[bmat[id]]; const float c = max(0.f, -dot(d, h.n)), f = fres(c, m.glass ? 0.045f : 0.05f); V r = norm(d - h.n * (2 * dot(d, h.n))); Hit q = trace(h.p + h.n * 0.003f, r, &N, id); V refl = q.type < 0 ? envLight(r, true, 0) * (0.5f + 0.5f * pool(h.p)) : shadeFar(q, r, N, F, -1), body;
  V md = medal(id, h.n, N.ang(id), {-1, 0, 0});
  if (md.x >= 0 || !m.glass) body = ballBody(h.p, h.n, N, F, id, md.x >= 0 ? md : m.tint);
  else { // 유리: 들어가며 한 번, 나오며 한 번 꺾인다
    const float eta = 1 / 1.5f; float k = 1 - eta * eta * (1 - c * c); V in = norm(d * eta + h.n * (eta * c - sqrtf(max(0.f, k)))); float len = -2 * dot(in, h.n) * brad[id]; V p2 = h.p + in * len, n2 = (N.c(id) - p2) * (1 / brad[id]); float c2 = -dot(in, n2), k2 = 1 - 2.25f * (1 - c2 * c2);
    V out = k2 > 0 ? norm(in * 1.5f + n2 * (1.5f * c2 - sqrtf(k2))) : in - n2 * (2 * dot(in, n2)); Hit g = trace(p2 - n2 * 0.003f, out, &N, id); V back = g.type < 0 ? envLight(out, true, 0.05f) * 0.6f : shadeFar(g, out, N, F, id);
    float u = len / (2 * brad[id]); V T = {powf(m.tint.x, 0.35f + u * 0.9f), powf(m.tint.y, 0.35f + u * 0.9f), powf(m.tint.z, 0.35f + u * 0.9f)};
    const float kk = KEY_E * F.pr[id].key * pool(h.p); float foc = powf(max(0.f, dot(norm(h.n * V{1, 1, 0.55f}), norm(V{-KEY.x, -KEY.y, 0.25f}))), 3) * smooth(0.10f, 0.75f, 1 - c); // 빛이 들어온 반대쪽 안벽이 환하게 물든다
    float rim = smooth(0.42f, 0.12f, c); V hot = mix(m.tint, V{1, 0.92f, 0.8f}, foc * 0.22f);
    body = back * T * 0.95f + m.tint * KC * (kk * 0.012f) + hot * KC * (kk * 0.34f * foc) + m.tint * F.pr[id].cube[2] * 0.03f; body = body * (1 - 0.55f * rim * (1 - foc * 0.7f));
  }
  return body * (1 - f) + refl * f;
}
// Khronos PBR Neutral 톤매핑: 제품 사진처럼 색을 틀지 않고 밝은 곳만 눌러 준다
static V tonemap(V c) {
  const float sc = 0.8f - 0.04f, ds = 0.15f; float x = min(c.x, min(c.y, c.z)); float off = x < 0.08f ? x - 6.25f * x * x : 0.04f; c = c - V{off, off, off};
  float p = max(c.x, max(c.y, c.z)); if (p < sc) return c; float d = 1 - sc, np = 1 - d * d / (p + d - sc); c = c * (np / p); float g = 1 - 1 / (ds * (p - np) + 1); return mix(c, V{np, np, np}, g);
}
static inline float srgb(float v) { v = clampf(v, 0, 1); return v <= 0.0031308f ? v * 12.92f : 1.055f * powf(v, 1 / 2.4f) - 0.055f; }
static inline float lin(float v) { return v <= 0.04045f ? v / 12.92f : powf((v + 0.055f) / 1.055f, 2.4f); }

static vector<uint8_t> readFile(const string& p) { ifstream f(p, ios::binary); if (!f) { cerr << "render: 파일 없음 " << p << "\n"; exit(2); } return vector<uint8_t>((istreambuf_iterator<char>(f)), {}); }
static float fadeAt(float t, float t0, float t1, float fade) { if (t < t0 || t > t1) return 0; float a = fade > 0 ? min((t - t0) / fade, (t1 - t) / fade) : 1; return smooth(0, 1, a); }


struct Hud { int w, h; vector<uint8_t> px; int x, y; float t0, t1, fade; };
int main(int argc, char** argv) {
  if (argc < 2) { cerr << "render scene.txt [--scale S] [--spp N] [--from A] [--to B]\n"; return 1; }
  float scale = 1; int spp = 10, from = 0, to = -1; for (int i = 2; i + 1 < argc; i += 2) { string a = argv[i]; if (a == "--scale") scale = atof(argv[i + 1]); else if (a == "--spp") spp = atoi(argv[i + 1]); else if (a == "--from") from = atoi(argv[i + 1]); else if (a == "--to") to = atoi(argv[i + 1]); }
  KU = norm(cross({0, 1, 0}, KEY)); KW = cross(KEY, KU); string dir = argv[1]; dir = dir.substr(0, dir.find_last_of('/') + 1); ifstream in(argv[1]); if (!in) { cerr << "scene 파일을 열 수 없음\n"; return 2; }
  struct Print { string f; int w, h; float x, y, ww; }; vector<Print> prints; vector<Hud> huds; string tok;
  auto floats = [&](const string& f, vector<float>& v, size_t n) { auto r = readFile(dir + f); if (r.size() != n * 4) { cerr << f << " 크기 불일치\n"; exit(2); } v.resize(n); memcpy(v.data(), r.data(), n * 4); };
  while (in >> tok) {
    if (tok == "video") in >> W >> H >> FPSV >> FR >> SUB; else if (tok == "bounds") in >> TOP >> BOT;
    else if (tok == "tube") { int n, m; float r; in >> n >> r >> m; V a; in >> a.x >> a.y >> a.z; for (int i = 1; i < n; i++) { V b; in >> b.x >> b.y >> b.z; caps.push_back({a, b, r, m}); a = b; } }
    else if (tok == "cyl") { Cyl c; in >> c.x >> c.y >> c.r >> c.z0 >> c.z1 >> c.m; cyls.push_back(c); }
    else if (tok == "ball") { float r; int m, n; in >> r >> m >> n; brad.push_back(r); bmat.push_back(m); bnum.push_back(n); NB++; }
    else if (tok == "rod") { float r; int m; in >> r >> m; rrad.push_back(r); rmat.push_back(m); NR++; }
    else if (tok == "disc") { Cyl c{}; in >> c.r >> c.z0 >> c.z1 >> c.m; dyn.push_back(c); ND++; }
    else if (tok == "atlas") { string f; in >> f >> AN; atlas = readFile(dir + f); if ((int)atlas.size() != AN * AS * AS) { cerr << "atlas 크기 불일치\n"; return 2; } }
    else if (tok == "print") { Print p; in >> p.f >> p.w >> p.h >> p.x >> p.y >> p.ww; prints.push_back(p); }
    else if (tok == "hud") { Hud d; string f; in >> f >> d.w >> d.h >> d.x >> d.y >> d.t0 >> d.t1 >> d.fade; d.px = readFile(dir + f); if ((int)d.px.size() != d.w * d.h * 4) { cerr << "hud 크기 불일치\n"; return 2; } huds.push_back(move(d)); }
    else if (tok == "camera") { string f; in >> f; floats(f, cam, FR * 3); } else if (tok == "tracks") { string f; in >> f; floats(f, track, (size_t)FR * (SUB + 1) * (NB * 3 + NR * 6 + ND * 2)); }
    else { cerr << "알 수 없는 토큰 " << tok << "\n"; return 2; }
  }
  if (SUB > 8) return 2; if (to < 0 || to > FR) to = FR; GX = 2 * XR / CELL; GY = ceilf((TOP - BOT) / CELL); for (auto* g : {&gCap, &gCyl, &gBall, &gRod, &gDyn, &gShade}) g->resize(GX * GY);
  auto put = [&](vector<vector<int>>& g, int id, float x0, float x1, float y0, float y1) { for (int j = max(0, (int)floorf((TOP - y1) / CELL)); j <= min(GY - 1, (int)floorf((TOP - y0) / CELL)); j++) for (int i = max(0, (int)floorf((x0 + XR) / CELL)); i <= min(GX - 1, (int)floorf((x1 + XR) / CELL)); i++) g[j * GX + i].push_back(id); };
  auto putCap = [&](vector<vector<int>>& g, int id, V a, V b, float r) { int n = max(1, (int)ceilf(hypotf(b.x - a.x, b.y - a.y) / CELL)); for (int k = 0; k < n; k++) { V p = mix(a, b, (float)k / n), q = mix(a, b, (k + 1.f) / n); for (int j = max(0, (int)floorf((TOP - max(p.y, q.y) - r) / CELL)); j <= min(GY - 1, (int)floorf((TOP - min(p.y, q.y) + r) / CELL)); j++) for (int i = max(0, (int)floorf((min(p.x, q.x) - r + XR) / CELL)); i <= min(GX - 1, (int)floorf((max(p.x, q.x) + r + XR) / CELL)); i++) { auto& c = g[j * GX + i]; if (c.empty() || c.back() != id) c.push_back(id); } } };
  for (int i = 0; i < (int)caps.size(); i++) putCap(gCap, i, caps[i].a, caps[i].b, caps[i].r + 0.002f); for (int i = 0; i < (int)cyls.size(); i++) put(gCyl, i, cyls[i].x - cyls[i].r, cyls[i].x + cyls[i].r, cyls[i].y - cyls[i].r, cyls[i].y + cyls[i].r);
  TW = 2 * WX * WT; TH = (TOP - BOT) * WT; wood.resize((size_t)TW * TH * 3);
  parallel(TH, 16, [&](int j) { for (int i = 0; i < TW; i++) { V c = walnut((i + 0.5f) / WT - WX, TOP - (j + 0.5f) / WT); float o[3] = {c.x, c.y, c.z}; for (int k = 0; k < 3; k++) wood[((size_t)j * TW + i) * 3 + k] = min(255.f, sqrtf(o[k]) * 255 + 0.5f); } });
  for (auto& p : prints) { auto r = readFile(dir + p.f); if ((int)r.size() != p.w * p.h * 4) return 2; float s = p.w / (p.ww * WT); int x0 = (p.x + WX) * WT, y0 = (TOP - p.y) * WT; // 벽에 상감한 글자
    for (int j = 0; j < p.h / s - 1; j++) for (int i = 0; i < p.w / s - 1; i++) { int x = x0 + i, y = y0 + j; if (x < 0 || y < 0 || x >= TW || y >= TH) continue; float a = 0; int n = 0; for (int b = j * s; b < min((float)p.h, (j + 1) * s); b++) for (int c = i * s; c < min((float)p.w, (i + 1) * s); c++) { a += r[(b * p.w + c) * 4 + 3]; n++; } a = n ? a / n / 255 : 0; uint8_t* q = &wood[((size_t)y * TW + x) * 3]; const float C[3] = {0.60f, 0.50f, 0.36f}; for (int k = 0; k < 3; k++) q[k] = mixf(q[k], sqrtf(C[k]) * 255, a * 0.9f); } }
  const bool lite = scale < 0.75f; bake(lite ? 8 : 20, lite ? 24 : 64); cerr << "  조명 굽기 완료\n";
  const int w = W * scale, h = H * scale; vector<uint8_t> out(w * h * 3); const float D = 30; const size_t FS = (SUB + 1) * (NB * 3 + NR * 6 + ND * 2);
  static Frame F; F.pr.resize(NB); for (auto& q : F.b) { q.c.resize(NB); q.ang.resize(NB); q.a.resize(NR); q.b.resize(NR); q.d.resize(ND); }
  for (int f = from; f < to; f++) {
    const float t = f / FPSV; CX = cam[f * 3]; CY = cam[f * 3 + 1]; VW = cam[f * 3 + 2]; const float* v = &track[f * FS];
    for (int s = 0; s <= SUB; s++) { Sub& q = F.b[s]; for (int k = 0; k < NB; k++, v += 3) { q.c[k] = {v[0], v[1], PLANE}; q.ang[k] = v[2]; } for (int k = 0; k < NR; k++, v += 6) { q.a[k] = {v[0], v[1], v[2]}; q.b[k] = {v[3], v[4], v[5]}; } for (int k = 0; k < ND; k++, v += 2) q.d[k] = {v[0], v[1], 0}; }
    for (auto* g : {&gBall, &gRod, &gDyn, &gShade}) for (auto& c : *g) c.clear();
    const float qx = -KEY.x / KEY.z, qy = -KEY.y / KEY.z; auto span = [&](auto get, float& x0, float& x1, float& y0, float& y1) { x0 = y0 = 1e9f; x1 = y1 = -1e9f; for (int s = 0; s <= SUB; s++) { V c = get(F.b[s]); x0 = min(x0, c.x); x1 = max(x1, c.x); y0 = min(y0, c.y); y1 = max(y1, c.y); } };
    auto shade = [&](int id, float x0, float x1, float y0, float y1, float R, float z) { float a = R * 5, e = R + z * 0.12f; put(gShade, id, min(x0 - a, x0 - e), max(x1 + a, x1 + qx * z + e), min(y0 - a, y0 + qy * z - e), max(y1 + a, y1 + e)); };
    for (int k = 0; k < NB; k++) { float a, b, c, d; span([&](const Sub& s) { return s.c[k]; }, a, b, c, d); float R = brad[k]; put(gBall, k, a - R, b + R, c - R, d + R); shade(k, a, b, c, d, R, PLANE); }
    for (int k = 0; k < ND; k++) { float a, b, c, d; span([&](const Sub& s) { return s.d[k]; }, a, b, c, d); float R = dyn[k].r; put(gDyn, k, a - R, b + R, c - R, d + R); shade(NB + k, a, b, c, d, R, dyn[k].z1); }
    for (int k = 0; k < NR; k++) for (int s = 0; s <= SUB; s += max(1, SUB / 2)) { V a = F.b[s].a[k], b = F.b[s].b[k]; putCap(gRod, k, a, b, rrad[k] + 0.3f); V o{qx * a.z, qy * a.z, 0}; putCap(gRod, k, a + o, b + o, rrad[k] + 0.35f); }
    for (auto& c : gRod) if (c.size() > 1) { sort(c.begin(), c.end()); c.erase(unique(c.begin(), c.end()), c.end()); }
    const float ps = VW / w; const V O = {CX, CY + LIFT, D}; const float yt = CY + VW * h / w * 0.5f + 1.5f, yb = CY - VW * h / w * 0.5f - 1.5f; const Now mid{&F.b[SUB / 2], &F.b[SUB / 2], 0};
    parallel(NB, 1, [&](int k) { V c = F.b[SUB / 2].c[k]; if (c.y > yt || c.y < yb) return; static const V ax[6] = {{1, 0, 0}, {-1, 0, 0}, {0, 1, 0}, {0, -1, 0}, {0, 0, 1}, {0, 0, -1}};
      for (int a = 0; a < 6; a++) { V n = ax[a], u = norm(fabsf(n.x) > 0.7f ? cross(n, {0, 1, 0}) : cross(n, {1, 0, 0})), q = cross(n, u), s{0, 0, 0}; const int M = 48; for (int i = 0; i < M; i++) { float r = (i + 0.5f) / M, ph = i * 2.3999632f, e = sqrtf(r); V d = norm(u * (e * cosf(ph)) + q * (e * sinf(ph)) + n * sqrtf(1 - r)); Hit g = trace(c + d * (brad[k] * 0.95f), d, nullptr, -1); s = s + (g.type < 0 ? envLight(d, false, 0.3f) : g.type == 0 ? shadeWall(g.p, &mid, false, k) : metalTint(g.m) * 0.12f); } F.pr[k].cube[a] = s * (PI / M); }
      int ok = 0; for (int i = 0; i < 24; i++) { float q = i * 0.61803399f; if (trace(c, keyDir((i + 0.5f) / 24, q - floorf(q)), nullptr, -1, true).type < 0) ok++; } F.pr[k].key = ok / 24.f; });
    // 화면을 8px 타일로 나눠 벽만 보이는 타일은 광선 추적을 건너뛴다
    const int TS = 8, tw = (w + TS - 1) / TS, th2 = (h + TS - 1) / TS; vector<uint8_t> tile(tw * th2, 0);
    auto mark = [&](float x0, float x1, float y0, float y1, float z1) { float a = 1e9f, b = -1e9f, c = 1e9f, d = -1e9f; for (float z : {0.f, z1}) { float q = D / (D - z); for (float x : {x0, x1}) { float u = (O.x + (x - O.x) * q - CX) / ps + w * 0.5f; a = min(a, u); b = max(b, u); } for (float y : {y0, y1}) { float e = (CY - (O.y + (y - O.y) * q)) / ps + h * 0.5f; c = min(c, e); d = max(d, e); } }
      for (int j = max(0, (int)floorf((c - 2) / TS)); j <= min(th2 - 1, (int)floorf((d + 2) / TS)); j++) for (int i = max(0, (int)floorf((a - 2) / TS)); i <= min(tw - 1, (int)floorf((b + 2) / TS)); i++) tile[j * tw + i] = 1; };
    auto markCap = [&](V a, V b, float r) { if (max(a.y, b.y) < yb || min(a.y, b.y) > yt) return; int n = max(1, (int)(hypotf(b.x - a.x, b.y - a.y) / 0.25f)); for (int k = 0; k < n; k++) { V p = mix(a, b, (float)k / n), q = mix(a, b, (k + 1.f) / n); mark(min(p.x, q.x) - r, max(p.x, q.x) + r, min(p.y, q.y) - r, max(p.y, q.y) + r, max(p.z, q.z) + r); } };
    for (auto& c : caps) markCap(c.a, c.b, c.r); for (auto& c : cyls) if (c.y > yb && c.y < yt) mark(c.x - c.r, c.x + c.r, c.y - c.r, c.y + c.r, c.z1);
    for (int s = 0; s <= SUB; s++) { for (int k = 0; k < NB; k++) { V c = F.b[s].c[k]; mark(c.x - brad[k], c.x + brad[k], c.y - brad[k], c.y + brad[k], PLANE + brad[k]); } for (int k = 0; k < ND; k++) { V c = F.b[s].d[k]; float R = dyn[k].r; mark(c.x - R, c.x + R, c.y - R, c.y + R, dyn[k].z1); } for (int k = 0; k < NR; k++) markCap(F.b[s].a[k], F.b[s].b[k], rrad[k]); }
    vector<const Hud*> hs; vector<float> ha; for (auto& q : huds) { float a = fadeAt(t, q.t0, q.t1, q.fade); if (a > 0) { hs.push_back(&q); ha.push_back(a); } }
    parallel(h, 4, [&](int y) { for (int x = 0; x < w; x++) {
        const bool wallOnly = !tile[(y / TS) * tw + x / TS]; Rng rng{hashi((uint32_t)(y * w + x) * 2654435761u ^ (uint32_t)f * 97531u)}; float jx = rng.f(), jy = rng.f(), jt = rng.f(); V acc{0, 0, 0}; int n = 0, want = wallOnly ? 3 : 5; bool any = false;
        for (; n < want; n++) { float a = jx + n * 0.7548777f, b = jy + n * 0.5698403f, s = jt + n * 0.6180340f; a -= floorf(a); b -= floorf(b); s -= floorf(s); float st = s * SUB; int si = min(SUB - 1, (int)st); const Now N{&F.b[si], &F.b[si + 1], st - si};
          V P = {CX + (x + a - w * 0.5f) * ps, CY - (y + b - h * 0.5f) * ps, 0}; int cls; V c = radiance(O, norm(P - O), F, N, rng, cls, wallOnly); acc = acc + V{min(c.x, 4.f), min(c.y, 4.f), min(c.z, 4.f)}; if (cls != 0 && !any) { any = true; want = spp; } }
        V c = tonemap(acc * (1.f / n)); float px[3] = {srgb(c.x), srgb(c.y), srgb(c.z)};
        for (size_t q = 0; q < hs.size(); q++) { const Hud& u = *hs[q]; float s4[4] = {0, 0, 0, 0}; const int r = max(1, (int)(1 / scale + 0.5f)); int X = x * r - u.x, Y = y * r - u.y; if (X < 0 || Y < 0 || X + r > u.w || Y + r > u.h) continue; for (int b = 0; b < r; b++) for (int a = 0; a < r; a++) { const uint8_t* s = &u.px[((Y + b) * u.w + X + a) * 4]; for (int k = 0; k < 4; k++) s4[k] += s[k] / 255.f / (r * r); } for (int k = 0; k < 3; k++) px[k] = px[k] * (1 - s4[3] * ha[q]) + s4[k] * ha[q]; }
        float dt = (rng.f() + rng.f() - 1) * 0.9f / 255; uint8_t* o = &out[(y * w + x) * 3]; for (int k = 0; k < 3; k++) o[k] = (uint8_t)clampf((px[k] + dt) * 255 + 0.5f, 0, 255); } }); // 8비트 계단 방지 디더
    if (fwrite(out.data(), 1, out.size(), stdout) != out.size()) return 3; if ((f - from) % 60 == 0) cerr << "  렌더링 " << f - from + 1 << "/" << to - from << "\n";
  }
  return 0;
}
