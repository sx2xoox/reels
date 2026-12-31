// 물리 법칙 릴스 렌더러: CPU 레이트레이서 (외부 라이브러리·GPU 불필요).
// 고정 물체의 조명은 한 번 굽고, 움직이는 공·막대의 그림자는 해석적으로 구해 노이즈가 없다.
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

// ---------- 스튜디오 조명 ----------
static const V KEY = norm({-0.62f, 0.78f, 0.86f}); // 왼쪽 위 앞의 큰 소프트박스
static const float KEY_ANG = 0.15f;                // 각반경(라디안) = 그림자 부드러움
static const float KEY_E = 2.05f;
static V KU, KV2;
static float boxLight(V d, V dir, V u, V v, float hw, float hh, float soft) {
  float c = dot(d, dir);
  if (c <= 0.05f) return 0;
  float a = fabsf(dot(d, u) / c), b = fabsf(dot(d, v) / c);
  return (1 - smooth(hw - soft, hw + soft, a)) * (1 - smooth(hh - soft, hh + soft, b));
}
static V envLight(V d, bool withKey, float rough) {
  float up = d.y * 0.5f + 0.5f;
  V c = mix(V{0.50f, 0.45f, 0.40f}, V{0.98f, 0.98f, 1.0f}, smooth(0.15f, 0.95f, up));
  // 카메라 뒤의 어두운 스튜디오: 금속·래커에 명암을 준다
  float dark = smooth(0.35f, 0.95f, d.z) * (1 - smooth(0.25f, 0.75f, fabsf(d.y)));
  c = c * (1 - 0.62f * dark);
  float s = 0.02f + rough * 0.6f;
  static const V SD = norm({0.92f, 0.12f, 0.5f});
  static const V SU = norm(cross({0, 1, 0}, SD)), SV = cross(SD, SU);
  c = c + V{2.3f, 2.4f, 2.6f} * boxLight(d, SD, SU, SV, 0.13f, 0.75f, s);
  if (withKey) c = c + V{8.5f, 8.1f, 7.5f} * boxLight(d, KEY, KU, KV2, 0.24f, 0.24f, s) * (1 / (1 + rough * 6));
  return c;
}

// ---------- 장면 ----------
enum Kind { WOOD = 0, BRASS = 1, STONE = 2 };
struct Face { int nu = 0, nv = 0; vector<V> amb; vector<float> key; };
struct Box {
  float cx, cy, tilt, hl, hh, zc, hd; int kind, color; float hitT, hitX, amp; uint32_t seed;
  float ca, sa; int rib; float u0, na, nb; bool e0, e1; // 띠의 일부: 시작 호 길이, 양 끝 법선 기울기, 진짜 끝인지
};
struct Ribbon { float L; int color; Face f[4]; int b0, b1; float fill = -1; }; // f: 0 위, 1 아래, 2 앞, 3 양끝
static vector<Ribbon> ribs;
struct Peg { float x, y, r, z1; };
struct Decal { int w, h; vector<float> px; float x0, y0, ww, hh, t0, t1, fade; float a = 0; };

static vector<Box> boxes; static vector<Peg> pegs; static vector<Decal> decals; static vector<const Decal*> live;
static int W, H, FR, SUB; static float FPSV, BR, ZP, TOP, BOT;
static float VX, LIFT; static int NB = 0, NR = 0; static vector<float> track, brad, rrad; static vector<int> bcol, rkind; // track: 프레임마다 fill[] + (SUB+1)*(공 xyz각 + 막대 6)

static const float CELL = 0.5f; static const float XR = 7.f;
static int GX, GY; static vector<vector<int>> gridB, gridP;
static inline int cellOf(float x, float y) {
  int i = (int)floorf((x + XR) / CELL), j = (int)floorf((TOP - y) / CELL);
  if (i < 0 || j < 0 || i >= GX || j >= GY) return -1;
  return j * GX + i;
}
static float ZTOP = 1.3f;

struct Hit { float t = 1e9f; int type = -1; int id = 0; V n; V p; V l; int face = 0; float u = 0; };

static inline bool hitBox(const Box& b, V o, V d, float tmax, Hit& h) {
  float ox = o.x - b.cx, oy = o.y - b.cy;
  float lx = ox * b.ca + oy * b.sa, ly = -ox * b.sa + oy * b.ca, lz = o.z - b.zc;
  float dx = d.x * b.ca + d.y * b.sa, dy = -d.x * b.sa + d.y * b.ca, dz = d.z;
  float ix = 1 / (fabsf(dx) < 1e-7f ? 1e-7f : dx), iy = 1 / (fabsf(dy) < 1e-7f ? 1e-7f : dy), iz = 1 / (fabsf(dz) < 1e-7f ? 1e-7f : dz);
  float ax = (-b.hl - lx) * ix, bx = (b.hl - lx) * ix; if (ax > bx) swap(ax, bx);
  float ay = (-b.hh - ly) * iy, by = (b.hh - ly) * iy; if (ay > by) swap(ay, by);
  float az = (-b.hd - lz) * iz, bz = (b.hd - lz) * iz; if (az > bz) swap(az, bz);
  float t0 = max(ax, max(ay, az)), t1 = min(bx, min(by, bz));
  if (t0 > t1 || t0 < 1e-4f || t0 >= tmax) return false;
  h.t = t0; h.type = 1;
  h.l = {lx + dx * t0, ly + dy * t0, lz + dz * t0};
  V n;
  if (t0 == ax) { n = {dx > 0 ? -1.f : 1.f, 0, 0}; h.face = 3; }
  else if (t0 == ay) { float q = mixf(b.na, b.nb, h.l.x / b.hl * 0.5f + 0.5f); n = {-sinf(q), cosf(q), 0}; if (dy > 0) n = n * -1.f; h.face = dy > 0 ? 1 : 0; }
  else { n = {0, 0, dz > 0 ? -1.f : 1.f}; h.face = 2; }
  // 모서리 라운딩(법선만): 하이라이트가 모서리를 따라 흐른다
  const float bv = 0.035f;
  V e = {(h.l.x < 0 ? b.e0 : b.e1) ? clampf((fabsf(h.l.x) - (b.hl - bv)) / bv, 0, 1) : 0.f, clampf((fabsf(h.l.y) - (b.hh - bv)) / bv, 0, 1), clampf((fabsf(h.l.z) - (b.hd - bv)) / bv, 0, 1)};
  n = norm(n + V{h.l.x > 0 ? e.x * e.x : -e.x * e.x, h.l.y > 0 ? e.y * e.y : -e.y * e.y, h.l.z > 0 ? e.z * e.z : -e.z * e.z} * 0.75f);
  h.n = {n.x * b.ca - n.y * b.sa, n.x * b.sa + n.y * b.ca, n.z};
  return true;
}
static inline bool hitPeg(const Peg& c, V o, V d, float tmax, Hit& h) {
  float ox = o.x - c.x, oy = o.y - c.y, a = d.x * d.x + d.y * d.y, b = ox * d.x + oy * d.y, q = ox * ox + oy * oy - c.r * c.r;
  float D = b * b - a * q; if (D < 0 || a < 1e-9f) return false;
  float t = (-b - sqrtf(D)) / a; if (t < 1e-4f || t >= tmax) return false;
  float z = o.z + d.z * t; if (z < 0 || z > c.z1) return false;
  h.t = t; h.type = 2; h.n = {(ox + d.x * t) / c.r, (oy + d.y * t) / c.r, 0};
  return true;
}
// 셔터 안의 한 순간. 두 하위 구간 사이를 필요할 때만 보간한다 (공 수백 개도 빠르게)
struct Sub { vector<V> c, a, b; vector<float> ang; };
struct Balls { const Sub *p, *q; float f; V c(int k) const { return mix(p->c[k], q->c[k], f); } float ang(int k) const { return mixf(p->ang[k], q->ang[k], f); } V a(int k) const { return mix(p->a[k], q->a[k], f); } V b(int k) const { return mix(p->b[k], q->b[k], f); } };
static vector<vector<int>> gridBall, gridShade; // 프레임마다: 공이 있는 칸, 공의 그림자·차폐가 닿는 칸
static inline bool hitBall(V c, float R, V o, V d, float tmax, float& t) {
  V q = o - c; float b = dot(q, d), D = b * b - (dot(q, q) - R * R); if (D < 0) return false;
  t = -b - sqrtf(D); return t > 1e-4f && t < tmax;
}
static inline bool hitRod(V a, V b, float R, V o, V d, float tmax, float& t, V& n) {
  V ba = b - a, oa = o - a; float bb = dot(ba, ba), bd = dot(ba, d), bo = dot(ba, oa), A = bb - bd * bd, B = bb * dot(d, oa) - bo * bd, C = bb * dot(oa, oa) - bo * bo - R * R * bb, D = B * B - A * C;
  if (D < 0 || A < 1e-9f) return false; t = (-B - sqrtf(D)) / A; float y = bo + t * bd; if (t < 1e-4f || t >= tmax || y < 0 || y > bb) return false;
  n = (oa + d * t - ba * (y / bb)) * (1 / R); return true;
}
// 물체는 모두 벽(z=0)과 z=ZTOP 사이 얇은 판 안에 있다. 그 구간만 격자를 따라 걷는다.
static Hit trace(V o, V d, const Balls* bl, int skipBall, bool anyHit = false) {
  Hit best;
  float t0 = 0, t1 = 1e9f;
  if (d.z < 0) { t1 = -o.z / d.z; if (o.z > ZTOP) t0 = (ZTOP - o.z) / d.z; }
  else if (d.z > 1e-6f) t1 = (ZTOP - o.z) / d.z;
  bool wall = d.z < -1e-6f;
  if (bl) { for (int k = 0; k < NR; k++) { float t; V n; if (hitRod(bl->a(k), bl->b(k), rrad[k], o, d, best.t, t, n)) { best.t = t; best.type = 4; best.id = k; best.n = n; } } }
  float x = o.x + d.x * t0, y = o.y + d.y * t0;
  int i = (int)floorf((x + XR) / CELL), j = (int)floorf((TOP - y) / CELL);
  int si = d.x > 0 ? 1 : -1, sj = d.y > 0 ? -1 : 1;
  float tdx = fabsf(d.x) > 1e-7f ? CELL / fabsf(d.x) : 1e9f, tdy = fabsf(d.y) > 1e-7f ? CELL / fabsf(d.y) : 1e9f;
  float nx = fabsf(d.x) > 1e-7f ? t0 + ((-XR + (i + (si > 0)) * CELL) - x) / d.x : 1e9f;
  float ny = fabsf(d.y) > 1e-7f ? t0 + ((TOP - (j + (sj > 0)) * CELL) - y) / d.y : 1e9f;
  float t = t0;
  for (int g = 0; g < 64 && t < t1 && t < best.t; g++) {
    if (i < 0 || j < 0 || i >= GX || j >= GY) { if ((i < 0 && si < 0) || (i >= GX && si > 0) || (j < 0 && sj < 0) || (j >= GY && sj > 0)) break; }
    else {
      int c = j * GX + i;
      for (int id : gridB[c]) { Hit h; if (hitBox(boxes[id], o, d, best.t, h)) { h.id = id; h.l.x += boxes[id].u0 + boxes[id].hl; h.u = 1; best = h; if (anyHit) return best; } }
      if (bl) for (int k : gridBall[c]) if (k != skipBall) { float q; if (hitBall(bl->c(k), brad[k], o, d, best.t, q)) { best = Hit(); best.t = q; best.type = 3; best.id = k; } }
      for (int id : gridP[c]) { Hit h; if (hitPeg(pegs[id], o, d, best.t, h)) { h.id = id; best = h; if (anyHit) return best; } }
    }
    if (nx < ny) { t = nx; nx += tdx; i += si; } else { t = ny; ny += tdy; j += sj; }
  }
  if (wall && t1 < best.t) { best = Hit(); best.t = t1; best.type = 0; best.n = {0, 0, 1}; }
  if (best.type >= 0) { best.p = o + d * best.t; if (best.type == 3) best.n = (best.p - bl->c(best.id)) * (1 / brad[best.id]); }
  return best;
}

// ---------- 재질 ----------
// 빨강, 파랑, 황토, 초록, 먹색
static const V PAINT[5] = {{0.66f, 0.040f, 0.022f}, {0.018f, 0.100f, 0.45f}, {0.80f, 0.36f, 0.035f}, {0.045f, 0.24f, 0.13f}, {0.035f, 0.030f, 0.028f}};
// 공이 벽에 남기는 자취 (프레임마다 갱신)
static const int PW = 1200, PH = 2000; static const float PS = 100.f; static vector<float> ink; static bool hasInk = false;
struct Stroke { float t, x0, y0, x1, y1, w; int c; }; static vector<Stroke> strokes; static float inkDecay = 0;
static vector<float> plaster; static const int PT = 1024; // 벽 미장 질감 (반복 타일 8유닛)
static float plasterAt(float x, float y) {
  float u = x * (PT / 8.f), v = y * (PT / 8.f); int i = (int)floorf(u), j = (int)floorf(v); float fx = u - i, fy = v - j;
  auto g = [&](int a, int b) { return plaster[(b & (PT - 1)) * PT + (a & (PT - 1))]; };
  return mixf(mixf(g(i, j), g(i + 1, j), fx), mixf(g(i, j + 1), g(i + 1, j + 1), fx), fy);
}
static V wallAlbedo(V p, bool detail) {
  V a{0.665f, 0.600f, 0.520f}; // 따뜻한 회백색 석고
  if (!detail) return a;
  a = a * (0.965f + 0.07f * plasterAt(p.x, p.y));
  for (const Decal* dp : live) {
    const Decal& d = *dp; float u = (p.x - d.x0) / d.ww, v = (d.y0 - p.y) / d.hh;
    if (u <= 0 || v <= 0 || u >= 1 || v >= 1) continue;
    float fx = u * d.w - 0.5f, fy = v * d.h - 0.5f; int i = (int)floorf(fx), j = (int)floorf(fy); fx -= i; fy -= j;
    float c[4] = {0, 0, 0, 0};
    for (int q = 0; q < 4; q++) {
      int ii = clamp(i + (q & 1), 0, d.w - 1), jj = clamp(j + (q >> 1), 0, d.h - 1); float w = ((q & 1) ? fx : 1 - fx) * ((q >> 1) ? fy : 1 - fy);
      const float* s4 = &d.px[(jj * d.w + ii) * 4]; for (int k = 0; k < 4; k++) c[k] += s4[k] * w;
    }
    a = a * (1 - c[3] * d.a) + V{c[0], c[1], c[2]} * d.a;
  }
  if (hasInk) { float fx = p.x * PS + PW * 0.5f - 0.5f, fy = PH * 0.5f - p.y * PS - 0.5f; int i = (int)floorf(fx), j = (int)floorf(fy); if (i >= 0 && j >= 0 && i < PW - 1 && j < PH - 1) { fx -= i; fy -= j; float c[4]; const float* q = &ink[(j * PW + i) * 4]; for (int k = 0; k < 4; k++) c[k] = mixf(mixf(q[k], q[k + 4], fx), mixf(q[k + PW * 4], q[k + PW * 4 + 4], fx), fy); a = a * (1 - c[3]) + V{c[0], c[1], c[2]}; } }
  return a;
}
static V woodAlbedo(const Box& b, V l, float& gloss) {
  float s = (b.seed % 977) * 0.731f;
  // 결 방향 = x. 나이테를 비스듬히 자른 단면 + 가는 섬유
  float wob = vnoise(l.x * 0.9f + s, l.y * 2 + s, l.z * 1.6f) * 1.3f + vnoise(l.x * 2.6f, l.y * 5 + s, l.z * 5 + s) * 0.22f;
  float r = (l.z + 0.6f * l.y) * 5.2f + l.x * 0.35f + wob * 1.7f + s;
  float ring = r - floorf(r); ring = ring < 0.8f ? ring / 0.8f : (1 - ring) / 0.2f; ring = ring * ring;
  float fib = vnoise(l.x * 5 + s, l.y * 70, l.z * 70 + s) * 0.6f + vnoise(l.x * 14, l.y * 150 + s, l.z * 150) * 0.4f;
  V c = mix(V{0.70f, 0.475f, 0.275f}, V{0.50f, 0.285f, 0.140f}, clampf(ring * 0.75f + (fib - 0.5f) * 0.45f, 0, 1));
  c = c * (0.88f + 0.24f * h3(b.seed, 7, 1)); // 바마다 조금씩 다른 나무
  gloss = 0.75f + 0.5f * fib;
  // 공이 지나간 만큼 색이 칠해진다. 결은 비쳐 보인다
  const Ribbon& rb = ribs[b.rib];
  if (rb.color >= 0 && rb.fill > 0) { float k = 1 - smooth(rb.fill - 0.05f, rb.fill + 0.02f, l.x + (vnoise(l.x * 9 + s, l.y * 9, l.z * 9) - 0.5f) * 0.12f); if (k > 0) c = mix(c, PAINT[rb.color] * (0.80f + 0.34f * (1 - ring) + (fib - 0.5f) * 0.35f), k * 0.96f); }
  return c;
}

// ---------- 라이트맵 ----------
static const float WR = 20.f; // 벽 텍셀/유닛
static int WW, WHH; static vector<V> wAmb; static vector<float> wKey;
static void wallLight(float x, float y, V& a, float& k) {
  float fx = clampf((x + XR) * WR - 0.5f, 0, WW - 1.01f), fy = clampf((TOP - y) * WR - 0.5f, 0, WHH - 1.01f);
  int i = (int)fx, j = (int)fy; fx -= i; fy -= j; int q = j * WW + i;
  a = mix(mix(wAmb[q], wAmb[q + 1], fx), mix(wAmb[q + WW], wAmb[q + WW + 1], fx), fy);
  k = mixf(mixf(wKey[q], wKey[q + 1], fx), mixf(wKey[q + WW], wKey[q + WW + 1], fx), fy);
}
static void faceLight(const Box& b, int f, V l, V& a, float& k) {
  const Ribbon& rb = ribs[b.rib]; const Face& F = rb.f[f]; float u, v;
  if (f == 3) { u = (l.x > rb.L * 0.5f ? 0.5f : 0.f) + (l.z / b.hd * 0.5f + 0.5f) * 0.5f; v = l.y / b.hh * 0.5f + 0.5f; }
  else { u = l.x / rb.L; v = (f == 2 ? l.y / b.hh : l.z / b.hd) * 0.5f + 0.5f; }
  float fx = clampf(u * F.nu - 0.5f, 0, F.nu - 1.001f), fy = clampf(v * F.nv - 0.5f, 0, F.nv - 1.001f);
  int i = (int)fx, j = (int)fy; fx -= i; fy -= j; int q = j * F.nu + i, r = F.nv > 1 ? F.nu : 0, s = F.nu > 1 ? 1 : 0;
  a = mix(mix(F.amb[q], F.amb[q + s], fx), mix(F.amb[q + r], F.amb[q + r + s], fx), fy);
  k = mixf(mixf(F.key[q], F.key[q + s], fx), mixf(F.key[q + r], F.key[q + r + s], fx), fy);
}
static bool baked = false;
static V bounceOf(const Hit& h) { // 굽는 동안 다른 면에 맞은 광선이 가져오는 빛
  if (h.type == 0) { V a = wallAlbedo(h.p, false); if (!baked) return a * 0.75f; V e; float k; wallLight(h.p.x, h.p.y, e, k); return a * ((e + V{1, 0.95f, 0.88f} * k) * (1 / PI)); }
  if (h.type == 1) { const Box& b = boxes[h.id]; V a = b.kind == WOOD ? V{0.6f, 0.4f, 0.22f} : b.kind == BRASS ? V{0.6f, 0.42f, 0.2f} : V{0.6f, 0.58f, 0.55f};
    if (!baked) return a * 0.5f; V e; float k; faceLight(b, h.face, h.l, e, k); return a * ((e + V{1, 0.95f, 0.88f} * k) * (1 / PI)); }
  return {0.25f, 0.18f, 0.09f};
}
static void gather(V p, V n, int N, int NK, uint32_t seed, V& amb, float& key) {
  Rng r{hashi(seed)}; V u = norm(fabsf(n.x) > 0.7f ? cross(n, {0, 1, 0}) : cross(n, {1, 0, 0})), v = cross(n, u);
  amb = {0, 0, 0}; float o1 = r.f(), o2 = r.f();
  for (int i = 0; i < N; i++) {
    float a = (i + o1) / N, b = i * 0.61803399f + o2; b -= floorf(b); float s = sqrtf(a), ph = 2 * PI * b;
    V d = norm(u * (s * cosf(ph)) + v * (s * sinf(ph)) + n * sqrtf(max(0.f, 1 - a)));
    Hit h = trace(p + n * 0.004f, d, nullptr, -1);
    amb = amb + (h.type < 0 ? envLight(d, false, 0.3f) : bounceOf(h));
  }
  amb = amb * (PI / N); key = 0; float c = dot(n, KEY);
  if (c > 0) { int ok = 0; for (int i = 0; i < NK; i++) { float a = sqrtf((i + o2) / NK) * KEY_ANG, ph = i * 2.3999632f + o1 * 6.28f; V d = norm(KEY + KU * (a * cosf(ph)) + KV2 * (a * sinf(ph))); if (trace(p + n * 0.004f, d, nullptr, -1, true).type < 0) ok++; } key = c * KEY_E * ok / NK; }
}
static void parallel(int n, int grain, const function<void(int)>& fn) {
  int nt = max(1u, thread::hardware_concurrency()); atomic<int> next{0}; vector<thread> th;
  for (int k = 0; k < nt; k++) th.emplace_back([&] { for (;;) { int a = next.fetch_add(grain); if (a >= n) break; for (int i = a; i < min(n, a + grain); i++) fn(i); } });
  for (auto& t : th) t.join();
}
static void bake(int N, int NK) {
  vector<V> na(wAmb.size()); vector<float> nk(wKey.size());
  parallel(WHH, 4, [&](int j) { for (int i = 0; i < WW; i++) gather({(i + 0.5f) / WR - XR, TOP - (j + 0.5f) / WR, 0}, {0, 0, 1}, N, NK, j * WW + i, na[j * WW + i], nk[j * WW + i]); });
  // 가벼운 5탭 블러로 굽기 노이즈 제거
  for (int pass = 0; pass < 2; pass++) { vector<V> t = na; vector<float> tk = nk; parallel(WHH, 8, [&](int j) { for (int i = 0; i < WW; i++) { V s{0, 0, 0}; float sk = 0, w = 0; for (int dj = -1; dj <= 1; dj++) for (int di = -1; di <= 1; di++) { int a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= WW || b >= WHH) continue; float g = (di ? 1 : 2) * (dj ? 1 : 2); s = s + t[b * WW + a] * g; sk += tk[b * WW + a] * g; w += g; } na[j * WW + i] = s * (1 / w); nk[j * WW + i] = sk / w; } }); }
  vector<vector<Face>> nf(ribs.size(), vector<Face>(4));
  parallel(ribs.size() * 4, 1, [&](int qf) {
    const int q = qf / 4, f = qf % 4; const Ribbon& rb = ribs[q]; Face F; F.nu = f == 3 ? 6 : clamp((int)(rb.L * 12), 4, 400); F.nv = f == 3 ? 2 : f == 2 ? 2 : 6; F.amb.resize(F.nu * F.nv); F.key.resize(F.nu * F.nv); int k = rb.b0;
    for (int i = 0; i < F.nu; i++) for (int j = 0; j < F.nv; j++) {
      float u = (i + 0.5f) / F.nu, v = ((j + 0.5f) / F.nv) * 2 - 1; V l, n; const Box* b;
      if (f == 3) { bool pos = u > 0.5f; float w = (pos ? u - 0.5f : u) * 4 - 1; b = &boxes[pos ? rb.b1 - 1 : rb.b0]; l = {pos ? b->hl : -b->hl, v * b->hh, w * b->hd}; n = {pos ? 1.f : -1.f, 0, 0}; }
      else { float s = u * rb.L; while (k < rb.b1 - 1 && boxes[k + 1].u0 <= s) k++; b = &boxes[k]; l = {s - b->u0 - b->hl, f == 2 ? v * b->hh : f == 0 ? b->hh : -b->hh, f == 2 ? b->hd : v * b->hd}; n = f == 2 ? V{0, 0, 1} : V{0, f == 0 ? 1.f : -1.f, 0}; }
      V wn = {n.x * b->ca - n.y * b->sa, n.x * b->sa + n.y * b->ca, n.z}, p = V{b->cx + l.x * b->ca - l.y * b->sa, b->cy + l.x * b->sa + l.y * b->ca, b->zc + l.z} + wn * 0.01f;
      gather(p, wn, N * 2, NK * 2, q * 4096 + f * 1024 + j * 400 + i, F.amb[j * F.nu + i], F.key[j * F.nu + i]);
    }
    nf[q][f] = move(F);
  });
  wAmb = na; wKey = nk; for (size_t q = 0; q < ribs.size(); q++) for (int f = 0; f < 4; f++) ribs[q].f[f] = move(nf[q][f]);
  baked = true;
}

// ---------- 셰이딩 ----------
struct BallLight { V cube[6]; float key; };
struct Frame { Sub b[9]; vector<BallLight> bl; };

// 공이 드리우는 그림자/차폐 (해석적이라 노이즈 없음)
static inline float strip(float x) { x = clampf(x, -1, 1); return 0.5f + (x * sqrtf(max(0.f, 1 - x * x)) + asinf(x)) / PI; } // 원판에서 왼쪽 x 까지의 넓이 비율
static inline void ballShadow(V p, V n, const Balls& B, V& amb, float& key, int skip = -1) {
  const int cell = cellOf(p.x, p.y);
  if (cell >= 0) for (int k : gridShade[cell]) {
    if (k == skip) continue; V d = B.c(k) - p; const float R = brad[k]; float d2 = dot(d, d); if (d2 < 1e-6f) continue;
    float s2 = R * R / d2;
    if (s2 > 0.012f) { float dist = sqrtf(d2); float occ = clampf(dot(n, d) / dist * 0.9f + 0.1f, 0, 1) * min(1.f, s2) * smooth(0.012f, 0.07f, s2); amb = amb * (1 - occ * 0.92f) + PAINT[bcol[k]] * (occ * 0.9f); }
    float c = dot(d, KEY); if (c <= 0) continue; float q = R + c * KEY_ANG * 1.1f; if (d2 - c * c > q * q) continue;
    float dist = sqrtf(d2), a = asinf(min(1.f, R / dist)), sep = acosf(min(1.f, c / dist)); float cover = 1 - smooth(fabsf(a - KEY_ANG), a + KEY_ANG, sep); if (a < KEY_ANG) cover *= (a * a) / (KEY_ANG * KEY_ANG); key *= 1 - cover;
  }
  for (int k = 0; k < NR; k++) { // 막대: 광원 원판을 띠가 가리는 넓이
    V u = B.b(k) - B.a(k), w = p - B.a(k); float uu = dot(u, u), uk = dot(u, KEY), wk = dot(w, KEY), uw = dot(u, w), den = uu - uk * uk; if (den < 1e-6f) continue;
    float m = clampf((uw - uk * wk) / den, 0, 1); V d = B.a(k) + u * m - p; float c = dot(d, KEY); if (c <= 0.02f) continue; float s2 = dot(d, d) - c * c, R = rrad[k], q = R + c * KEY_ANG; if (s2 > q * q) continue;
    float s = sqrtf(max(0.f, s2)) / (c * KEY_ANG), h = R / (c * KEY_ANG); key *= 1 - (strip(s + h) - strip(s - h));
  }
}
static inline float fres(float c, float f0) { float m = 1 - c; float m2 = m * m; return f0 + (1 - f0) * m2 * m2 * m; }
static const V KC = {1.0f, 0.955f, 0.885f};
static V shadeDiffuse(const Hit& h, const Balls& B, bool detail, float* gloss = nullptr, int skip = -1) {
  V e; float k; V a;
  if (h.type == 0) {
    wallLight(h.p.x, h.p.y, e, k); a = wallAlbedo(h.p, detail);
    if (detail) { float g = plasterAt(h.p.x + 0.012f, h.p.y - 0.012f) - plasterAt(h.p.x - 0.012f, h.p.y + 0.012f); k *= clampf(1 + g * 0.55f, 0.6f, 1.4f); }
  } else if (h.type == 1) {
    const Box& b = boxes[h.id]; faceLight(b, h.face, h.l, e, k);
    if (b.kind == WOOD) { float g; a = woodAlbedo(b, h.l, g); if (gloss) *gloss = g; }
    else if (b.kind == STONE) a = V{0.62f, 0.60f, 0.57f} * (0.95f + 0.1f * vnoise(h.p.x * 40, h.p.y * 40, h.p.z * 40));
    else a = {0.10f, 0.07f, 0.03f};
  } else if (h.type == 4) { e = V{1.5f, 1.4f, 1.3f}; k = KEY_E * max(0.f, dot(h.n, KEY)); { int m = rkind[h.id]; a = m >= 10 ? PAINT[m - 10] : m == 2 ? V{0.60f, 0.40f, 0.22f} : m == 1 ? V{0.10f, 0.07f, 0.03f} : V{0.10f, 0.085f, 0.07f}; } return a * ((e + KC * k) * (1 / PI)); }
  else { V w; float kk; wallLight(h.p.x, h.p.y, w, kk); e = w * 0.8f; k = kk * max(0.f, dot(h.n, KEY)); a = {0.10f, 0.07f, 0.03f}; }
  ballShadow(h.p, h.n, B, e, k, skip);
  return a * ((e + KC * k) * (1 / PI));
}
static V ballColor(V n, float ang, int color) {
  // 도장한 나무공: 팀 색 + 크림색 띠 (구르는 게 보이도록)
  float c = cosf(ang), s = sinf(ang); V l = {n.x * c + n.y * s, -n.x * s + n.y * c, n.z};
  float d = fabsf(dot(l, norm({0.25f, 1.0f, 0.18f}))); float k = 1 - smooth(0.13f, 0.155f, d);
  return mix(PAINT[color], V{0.80f, 0.70f, 0.55f}, k);
}
static V shadeBallDiffuse(V p, V n, const Frame& F, const Balls& B, int id) {
  const BallLight& L = F.bl[id]; V n2 = n * n;
  V e = L.cube[n.x > 0 ? 0 : 1] * n2.x + L.cube[n.y > 0 ? 2 : 3] * n2.y + L.cube[n.z > 0 ? 4 : 5] * n2.z;
  float key = KEY_E * L.key; ballShadow(p, n, B, e, key, id); // 공끼리 드리우는 그림자
  float w = dot(n, KEY); w = clampf((w + 0.10f) / 1.10f, 0, 1);
  return ballColor(n, B.ang(id), bcol[id]) * ((e + KC * (key * w)) * (1 / PI));
}
static V shadeHitSimple(const Hit& h, V d, const Frame& F, const Balls& B, float rough) {
  if (h.type < 0) return envLight(d, true, rough);
  if (h.type == 3) return shadeBallDiffuse(h.p, h.n, F, B, h.id);
  if (h.type == 2 || (h.type == 4 && rkind[h.id] == 1) || (h.type == 1 && boxes[h.id].kind == BRASS)) { V r = d - h.n * (2 * dot(d, h.n)); return envLight(r, true, 0.3f) * V{0.86f, 0.60f, 0.28f} * 0.7f; }
  return shadeDiffuse(h, B, false);
}
static V radiance(V o, V d, const Frame& F, const Balls& B, Rng& rng, int& cls, bool wallOnly) {
  Hit h;
  if (wallOnly) { h.type = 0; h.t = -o.z / d.z; h.p = o + d * h.t; h.n = {0, 0, 1}; }
  else h = trace(o, d, &B, -1);
  cls = h.type;
  if (h.type < 0) return {0.6f, 0.58f, 0.55f};
  if (h.type == 0) return shadeDiffuse(h, B, true);
  float c = max(0.f, -dot(d, h.n));
  auto refl = [&](float rough) {
    V r = d - h.n * (2 * dot(d, h.n));
    if (rough > 0) r = norm(r + V{rng.f() - 0.5f, rng.f() - 0.5f, rng.f() - 0.5f} * (rough * 1.2f));
    Hit g = trace(h.p + h.n * 0.003f, r, &B, h.type == 3 ? h.id : -1);
    return shadeHitSimple(g, r, F, B, rough);
  };
  if (h.type == 3) { float f = fres(c, 0.045f); return shadeBallDiffuse(h.p, h.n, F, B, h.id) * (1 - f) + refl(0) * f; }
  if (h.type == 4 && rkind[h.id] != 1) return shadeDiffuse(h, B, true);
  if (h.type == 1 && boxes[h.id].kind == WOOD) {
    const Box& b = boxes[h.id];
    float gl = 1; V dif = shadeDiffuse(h, B, true, &gl);
    bool lac = ribs[b.rib].color >= 0 && ribs[b.rib].fill > h.l.x;
    float f = fres(c, 0.04f) * (lac ? 1.0f : 0.55f * gl);
    return dif * (1 - f) + refl(lac ? 0.05f : 0.22f) * f;
  }
  if (h.type == 1 && boxes[h.id].kind == STONE) return shadeDiffuse(h, B, true);
  // 황동: 브러시드 새틴
  V e{1, 1, 1}; float k = 0; if (h.type == 4) { e = {1.9f, 1.8f, 1.7f}; k = KEY_E * max(0.f, dot(h.n, KEY)); } else if (h.type == 1) faceLight(boxes[h.id], h.face, h.l, e, k); else wallLight(h.p.x, h.p.y, e, k);
  ballShadow(h.p, h.n, B, e, k);
  float ao = clampf((e.y + 0.3f) / 2.2f, 0.25f, 1); float f = fres(c, 0);
  return refl(0.10f) * mix(V{0.84f, 0.585f, 0.265f}, V{1, 1, 1}, f) * ao + V{0.10f, 0.068f, 0.028f} * ((e + KC * k) * (1 / PI));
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

int main(int argc, char** argv) {
  if (argc < 2) { cerr << "render scene.txt [--scale S] [--spp N] [--from A] [--to B]\n"; return 1; }
  float scale = 1; int spp = 10, from = 0, to = -1;
  for (int i = 2; i + 1 < argc; i += 2) { string a = argv[i]; if (a == "--scale") scale = atof(argv[i + 1]); else if (a == "--spp") spp = atoi(argv[i + 1]); else if (a == "--from") from = atoi(argv[i + 1]); else if (a == "--to") to = atoi(argv[i + 1]); }
  KU = norm(cross({0, 1, 0}, KEY)); KV2 = cross(KEY, KU);
  string dir = argv[1]; dir = dir.substr(0, dir.find_last_of('/') + 1);
  ifstream in(argv[1]); if (!in) { cerr << "scene 파일을 열 수 없음\n"; return 2; }
  string tok; int nb = 0;
  while (in >> tok) {
    if (tok == "video") in >> W >> H >> FPSV >> FR >> SUB;
    else if (tok == "view") in >> VX >> LIFT >> ZP >> ZTOP;
    else if (tok == "ribbon") { // 점열을 두께 있는 나무 띠로
      Ribbon rb; int n, seed; float hh, zc, hd; in >> n >> hh >> zc >> hd >> rb.color >> seed; vector<float> px(n), py(n); for (int i = 0; i < n; i++) in >> px[i] >> py[i]; rb.b0 = boxes.size(); rb.L = 0;
      auto ang = [&](int i) { return atan2f(py[i + 1] - py[i], px[i + 1] - px[i]); };
      for (int i = 0; i + 1 < n; i++) { Box b; float dx = px[i + 1] - px[i], dy = py[i + 1] - py[i]; b.tilt = ang(i); b.hl = 0.5f * sqrtf(dx * dx + dy * dy); b.cx = (px[i] + px[i + 1]) / 2; b.cy = (py[i] + py[i + 1]) / 2; b.hh = hh; b.zc = zc; b.hd = hd; b.kind = WOOD; b.color = -1; b.seed = seed; b.ca = cosf(b.tilt); b.sa = sinf(b.tilt); b.rib = ribs.size(); b.u0 = rb.L; b.na = i ? (ang(i - 1) - b.tilt) / 2 : 0; b.nb = i + 2 < n ? (ang(i + 1) - b.tilt) / 2 : 0; b.e0 = !i; b.e1 = i + 2 == n; rb.L += 2 * b.hl; boxes.push_back(b); nb++; }
      rb.b1 = boxes.size(); ribs.push_back(move(rb)); }
    else if (tok == "ball") { float r; int c; in >> r >> c; brad.push_back(r); bcol.push_back(c); NB++; }
    else if (tok == "rod") { float r; int k; in >> r >> k; rrad.push_back(r); rkind.push_back(k); NR++; }
    else if (tok == "ink") { string f; in >> f >> inkDecay; auto r = readFile(dir + f); strokes.resize(r.size() / 28); vector<float> v(r.size() / 4); memcpy(v.data(), r.data(), r.size()); for (size_t i = 0; i < strokes.size(); i++) { const float* q = &v[i * 7]; strokes[i] = {q[0], q[1], q[2], q[3], q[4], q[5], (int)q[6]}; } hasInk = true; ink.assign(PW * PH * 4, 0); }
    else if (tok == "peg") { Peg p; in >> p.x >> p.y >> p.r >> p.z1; pegs.push_back(p); }
    else if (tok == "decal") { Decal d; string f; in >> f >> d.w >> d.h >> d.x0 >> d.y0 >> d.ww >> d.hh >> d.t0 >> d.t1 >> d.fade; auto r = readFile(dir + f); if ((int)r.size() != d.w * d.h * 4) { cerr << "decal 크기 불일치 " << f << "\n"; return 2; } d.px.resize(r.size()); for (size_t i = 0; i < r.size(); i += 4) { float a = r[i + 3] / 255.f; for (int k = 0; k < 3; k++) d.px[i + k] = a > 0 ? lin(min(1.f, r[i + k] / 255.f / a)) * a : 0; d.px[i + 3] = a; } decals.push_back(move(d)); }
    else if (tok == "tracks") { string f; in >> f; auto r = readFile(dir + f); size_t n = (size_t)FR * (ribs.size() + (SUB + 1) * (NB * 4 + NR * 6)); if (r.size() != n * 4 || SUB > 8) { cerr << "tracks 크기 불일치\n"; return 2; } track.resize(n); memcpy(track.data(), r.data(), n * 4); }
    else { cerr << "알 수 없는 토큰 " << tok << "\n"; return 2; }
  }
  if (to < 0 || to > FR) to = FR;
  TOP = 11.5f; BOT = -11.5f;
  GX = (int)(2 * XR / CELL); GY = (int)ceilf((TOP - BOT) / CELL); gridB.resize(GX * GY); gridBall.resize(GX * GY); gridShade.resize(GX * GY); gridP.resize(GX * GY);
  auto put = [&](vector<vector<int>>& g, int id, float x0, float x1, float y0, float y1) { for (int j = max(0, (int)floorf((TOP - y1) / CELL)); j <= min(GY - 1, (int)floorf((TOP - y0) / CELL)); j++) for (int i = max(0, (int)floorf((x0 + XR) / CELL)); i <= min(GX - 1, (int)floorf((x1 + XR) / CELL)); i++) g[j * GX + i].push_back(id); };
  for (int i = 0; i < nb; i++) { Box& b = boxes[i]; float ex = b.hl * fabsf(b.ca) + b.hh * fabsf(b.sa) + 0.07f, ey = b.hl * fabsf(b.sa) + b.hh * fabsf(b.ca) + 0.07f; put(gridB, i, b.cx - ex, b.cx + ex, b.cy - ey, b.cy + ey); }
  for (int i = 0; i < (int)pegs.size(); i++) { Peg& p = pegs[i]; put(gridP, i, p.x - p.r, p.x + p.r, p.y - p.r, p.y + p.r); }
  plaster.resize(PT * PT);
  parallel(PT, 16, [&](int j) { for (int i = 0; i < PT; i++) { auto n = [&](float f, int per, int s) { // 이어 붙는 노이즈
        float x = i * f, y = j * f; int ix = (int)floorf(x), iy = (int)floorf(y); float fx = x - ix, fy = y - iy; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
        return mixf(mixf(h3(ix % per, iy % per, s), h3((ix + 1) % per, iy % per, s), fx), mixf(h3(ix % per, (iy + 1) % per, s), h3((ix + 1) % per, (iy + 1) % per, s), fx), fy); };
      plaster[j * PT + i] = 0.34f * n(8.f / PT, 8, 1) + 0.24f * n(32.f / PT, 32, 2) + 0.22f * n(128.f / PT, 128, 3) + 0.20f * n(512.f / PT, 512, 4); } });
  WW = (int)(2 * XR * WR); WHH = (int)((TOP - BOT) * WR); wAmb.assign(WW * WHH, {0, 0, 0}); wKey.assign(WW * WHH, 0);
  bool lite = scale < 0.75f;
  bake(16, 4); bake(lite ? 40 : 72, lite ? 16 : 32);
  cerr << "  조명 굽기 완료 (바 " << nb << "개)\n";

  const int w = (int)(W * scale), h = (int)(H * scale); vector<uint8_t> out(w * h * 3);
  const float D = 30.f; // 건축 사진처럼 시프트 렌즈: 수직선은 곧고 바의 윗면이 보인다
  const size_t FS = ribs.size() + (SUB + 1) * (NB * 4 + NR * 6); size_t sk = 0; 
  auto draw = [&](float t) {
    while (sk < strokes.size() && strokes[sk].t <= t) { const Stroke& s = strokes[sk++]; float ax = s.x0 * PS + PW * 0.5f, ay = PH * 0.5f - s.y0 * PS, bx = s.x1 * PS + PW * 0.5f, by = PH * 0.5f - s.y1 * PS, w = s.w * PS;
      for (int j = max(0, (int)(min(ay, by) - w - 1)); j <= min(PH - 1, (int)(max(ay, by) + w + 2)); j++) for (int i = max(0, (int)(min(ax, bx) - w - 1)); i <= min(PW - 1, (int)(max(ax, bx) + w + 2)); i++) {
        float px = i + 0.5f - ax, py = j + 0.5f - ay, dx = bx - ax, dy = by - ay, m = clampf((px * dx + py * dy) / max(1e-6f, dx * dx + dy * dy), 0, 1), q = hypotf(px - m * dx, py - m * dy), a = clampf(w + 0.5f - q, 0, 1); if (a <= 0) continue;
        float* c = &ink[(j * PW + i) * 4]; const V T = PAINT[s.c]; const float C[4] = {T.x, T.y, T.z, 1}; for (int k = 0; k < 4; k++) c[k] = c[k] * (1 - a) + C[k] * a; } } };
  if (hasInk) for (int f = 0; f < from; f++) { if (inkDecay > 0) { float q = expf(-1 / (FPSV * inkDecay)); for (auto& v : ink) v *= q; } draw(f / FPSV); }
  for (int f = from; f < to; f++) {
    float t = f / FPSV;
    if (hasInk) { if (inkDecay > 0) { float q = expf(-1 / (FPSV * inkDecay)); parallel(PH, 64, [&](int j) { for (int i = 0; i < PW * 4; i++) ink[j * PW * 4 + i] *= q; }); } draw(t); } static Frame F; F.bl.resize(NB); for (auto& q : F.b) { q.c.resize(NB); q.ang.resize(NB); q.a.resize(NR); q.b.resize(NR); } const float* tv = &track[f * FS]; for (auto& r : ribs) r.fill = *tv++;
    for (int s = 0; s <= SUB; s++) { for (int k = 0; k < NB; k++, tv += 4) { F.b[s].c[k] = {tv[0], tv[1], tv[2]}; F.b[s].ang[k] = tv[3]; } for (int k = 0; k < NR; k++, tv += 6) { F.b[s].a[k] = {tv[0], tv[1], tv[2]}; F.b[s].b[k] = {tv[3], tv[4], tv[5]}; } }
    for (auto& g : gridBall) g.clear(); for (auto& g : gridShade) g.clear();
    for (int k = 0; k < NB; k++) { float x0 = 1e9f, x1 = -1e9f, y0 = 1e9f, y1 = -1e9f, z = 0, R = brad[k]; for (int s = 0; s <= SUB; s++) { V c = F.b[s].c[k]; x0 = min(x0, c.x); x1 = max(x1, c.x); y0 = min(y0, c.y); y1 = max(y1, c.y); z = max(z, c.z); }
      put(gridBall, k, x0 - R, x1 + R, y0 - R, y1 + R);
      float ao = R * 9, sh = R + z / KEY.z * KEY_ANG * 1.3f, sx = -KEY.x / KEY.z * z, sy = -KEY.y / KEY.z * z; put(gridShade, k, min(x0 - ao, x0 + min(0.f, sx) - sh), max(x1 + ao, x1 + max(0.f, sx) + sh), min(y0 - ao, y0 + min(0.f, sy) - sh), max(y1 + ao, y1 + max(0.f, sy) + sh)); }
    live.clear(); for (auto& d : decals) { d.a = fadeAt(t, d.t0, d.t1, d.fade); if (d.a > 0) live.push_back(&d); }
    parallel(NB, 1, [&](int k) {
      static const V ax[6] = {{1, 0, 0}, {-1, 0, 0}, {0, 1, 0}, {0, -1, 0}, {0, 0, 1}, {0, 0, -1}}; V c = F.b[SUB / 2].c[k]; const Balls none{&F.b[SUB / 2], &F.b[SUB / 2], 0};
      for (int a = 0; a < 6; a++) { V n = ax[a], u = norm(fabsf(n.x) > 0.7f ? cross(n, {0, 1, 0}) : cross(n, {1, 0, 0})), v = cross(n, u), s{0, 0, 0}; const int N = 96;
        for (int i = 0; i < N; i++) { float r = (i + 0.5f) / N, ph = i * 2.3999632f, q = sqrtf(r); V d = norm(u * (q * cosf(ph)) + v * (q * sinf(ph)) + n * sqrtf(1 - r)); Hit g = trace(c + d * (brad[k] * 0.9f), d, nullptr, -1); s = s + (g.type < 0 ? envLight(d, false, 0.3f) : g.type == 2 ? V{0.2f, 0.15f, 0.08f} : shadeDiffuse(g, none, false, nullptr, k)); }
        F.bl[k].cube[a] = s * (PI / N); }
      int ok = 0; for (int i = 0; i < 32; i++) { float a = sqrtf((i + 0.5f) / 32) * (KEY_ANG + 0.05f), ph = i * 2.3999632f; V d = norm(KEY + KU * (a * cosf(ph)) + KV2 * (a * sinf(ph))); if (trace(c + d * brad[k], d, nullptr, -1, true).type < 0) ok++; } F.bl[k].key = ok / 32.f;
    });
    const float cx = 0, cy = 0, vw = VX, sway = 0, ps = vw / w; const V O = {cx + sway, cy + LIFT, ZP + D};
    // 화면을 8px 타일로 나눠, 벽만 보이는 타일은 광선 추적을 건너뛴다. bit0 물체, bit1 벽 인쇄
    const int TS = 8, tw = (w + TS - 1) / TS, thh = (h + TS - 1) / TS; vector<uint8_t> tile(tw * thh, 0);
    auto mark = [&](float x0, float x1, float y0, float y1, float z0, float z1, int bit) {
      float a = 1e9f, b = -1e9f, c = 1e9f, d = -1e9f;
      for (float z : {z0, z1}) { float q = D / (O.z - z); for (float x : {x0, x1}) { float u = ((O.x + (x - O.x) * q) - cx) / ps + w * 0.5f; a = min(a, u); b = max(b, u); } for (float y : {y0, y1}) { float v = (cy - (O.y + (y - O.y) * q)) / ps + h * 0.5f; c = min(c, v); d = max(d, v); } }
      for (int j = max(0, (int)floorf((c - 2) / TS)); j <= min(thh - 1, (int)floorf((d + 2) / TS)); j++) for (int i = max(0, (int)floorf((a - 2) / TS)); i <= min(tw - 1, (int)floorf((b + 2) / TS)); i++) tile[j * tw + i] |= bit;
    };
    for (auto& b : boxes) { float ex = b.hl * fabsf(b.ca) + b.hh * fabsf(b.sa) + 0.07f, ey = b.hl * fabsf(b.sa) + b.hh * fabsf(b.ca) + 0.07f; mark(b.cx - ex, b.cx + ex, b.cy - ey, b.cy + ey, b.zc - b.hd, b.zc + b.hd, 1); }
    for (auto& p : pegs) mark(p.x - p.r, p.x + p.r, p.y - p.r, p.y + p.r, 0, p.z1, 1);
    for (int k = 0; k < NB; k++) for (int s = 0; s < SUB; s++) { V a = F.b[s].c[k], b = F.b[s + 1].c[k]; float R = brad[k]; mark(min(a.x, b.x) - R, max(a.x, b.x) + R, min(a.y, b.y) - R, max(a.y, b.y) + R, a.z - R, a.z + R, 1); }
    for (int k = 0; k < NR; k++) for (int q = 0; q < 40; q++) for (int s = 0; s < SUB; s += 2) { const Sub &A = F.b[s], &C = F.b[min(SUB, s + 2)]; float m0 = q / 40.f, m1 = (q + 1) / 40.f, x0 = 1e9f, x1 = -1e9f, y0 = 1e9f, y1 = -1e9f; for (V p : {mix(A.a[k], A.b[k], m0), mix(A.a[k], A.b[k], m1), mix(C.a[k], C.b[k], m0), mix(C.a[k], C.b[k], m1)}) { x0 = min(x0, p.x); x1 = max(x1, p.x); y0 = min(y0, p.y); y1 = max(y1, p.y); } float R = rrad[k], z = A.a[k].z; mark(x0 - R, x1 + R, y0 - R, y1 + R, z - R, z + R, 1); }
    for (auto& d : decals) if (d.a > 0) mark(d.x0, d.x0 + d.ww, d.y0 - d.hh, d.y0, 0, 0, 2);
    parallel(h, 4, [&](int y) {
      for (int x = 0; x < w; x++) {
        const uint8_t tl = tile[(y / TS) * tw + x / TS]; const bool wallOnly = !(tl & 1);
        Rng rng{hashi((uint32_t)(y * w + x) * 2654435761u ^ (uint32_t)f * 97531u)}; float jx = rng.f(), jy = rng.f(), jt = rng.f(); V acc{0, 0, 0}; int n = 0, want = min(tl == 0 && !hasInk ? 3 : 5, spp); bool any = false;
        for (; n < want; n++) {
          float a = jx + n * 0.7548777f, b = jy + n * 0.5698403f, s = jt + n * 0.6180340f; a -= floorf(a); b -= floorf(b); s -= floorf(s);
          float st = s * SUB; int si = min(SUB - 1, (int)st); float sf = st - si; const Balls B{&F.b[si], &F.b[si + 1], sf};
          V P = {cx + (x + a - w * 0.5f) * ps, cy - (y + b - h * 0.5f) * ps, ZP}; int cls; V c = radiance(O, norm(P - O), F, B, rng, cls, wallOnly);
          c = {min(c.x, 5.f), min(c.y, 5.f), min(c.z, 5.f)}; acc = acc + c;
          if (cls != 0 && !any) { any = true; want = max(want, spp); } if (cls == 3) want = max(want, spp * 2);
        }
        V c = tonemap(acc * (1.f / n)); float px[3] = {srgb(c.x), srgb(c.y), srgb(c.z)};
        // 8비트 계단 방지 디더
        float dt = (rng.f() + rng.f() - 1) * 0.9f / 255; uint8_t* o = &out[(y * w + x) * 3]; for (int k = 0; k < 3; k++) o[k] = (uint8_t)clampf((px[k] + dt) * 255 + 0.5f, 0, 255);
      }
    });
    if (fwrite(out.data(), 1, out.size(), stdout) != out.size()) return 3;
    if ((f - from) % 30 == 0) cerr << "\r  렌더링 " << f - from + 1 << "/" << to - from << flush;
  }
  cerr << "\r  렌더링 " << to - from << "/" << to - from << "\n"; return 0;
}
