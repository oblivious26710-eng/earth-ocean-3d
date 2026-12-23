"use strict";
/* 3D 地球 · 海洋温度/盐度/洋流 —— 零外部依赖 WebGL 实现。
   数据由 assets/data.js 内嵌（gzip+base64），解压后生成纹理；不请求任何境外资源。 */
const $ = id => document.getElementById(id);
const DEG = Math.PI / 180;
const state = {
  yaw: 155 * DEG, pitch: 18 * DEG, dist: 3.05,          // 初始面向太平洋
  targetYaw: null, targetPitch: null, targetDist: null,
  month: 1, playing: false, autoRotate: false,
  showTemp: true, showSal: false, showCurrents: true,
  showCurrentNames: true, showPlaces: true, showGraticule: true, showTerrain: true, baseMode: "satellite", showTiles: true, tileSource: "esri",
  opacityTemp: .88, opacitySal: .88,
  probe: null, ready: false
};

/* ---------- 数据解码 ---------- */
async function gunzipB64(b64) {
  const bin = atob(b64), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  if (typeof DecompressionStream !== "undefined") {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  throw new Error("浏览器版本过旧，无法解压内嵌数据。请使用较新的 Chrome / Edge / Safari / Firefox。");
}
let TEMP = null, SAL = null, LAND_POLYS = null, ELEV = null, TERRAIN_IMG = null, SAT_IMG = null;   // Int16Array 12*360*720
const GW = 720, GH = 360;
async function loadData() {
  const [t, s, l, e] = await Promise.all([
    gunzipB64(window.OCEAN_DATA.temp), gunzipB64(window.OCEAN_DATA.sal), gunzipB64(window.OCEAN_DATA.land),
    gunzipB64(window.ELEV_GZ)]);
  ELEV = new Int16Array(e.buffer, e.byteOffset, e.byteLength / 2);
  const loadImg = b64 => new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img); img.onerror = reject;
    img.src = "data:image/jpeg;base64," + b64;
  });
  TERRAIN_IMG = await loadImg(window.TERRAIN_JPG);
  TEMP = new Int16Array(t.buffer, t.byteOffset, t.byteLength / 2);
  SAL = new Int16Array(s.buffer, s.byteOffset, s.byteLength / 2);
  const dv = new DataView(l.buffer, l.byteOffset, l.byteLength);
  let o = 0; const nPoly = dv.getUint16(o, true); o += 2; LAND_POLYS = [];
  for (let p = 0; p < nPoly; p++) {
    const nRing = dv.getUint16(o, true); o += 2; const rings = [];
    for (let r = 0; r < nRing; r++) {
      const n = dv.getUint32(o, true); o += 4; const pts = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) { pts[i*2] = dv.getInt16(o, true) / 100; pts[i*2+1] = dv.getInt16(o+2, true) / 100; o += 4; }
      rings.push(pts);
    }
    LAND_POLYS.push(rings);
  }
}
function gridValue(arr, month, lat, lon) {           // 双线性插值，忽略缺测
  const fy = (lat + 89.75) / .5, fx = ((lon + 179.75) / .5 % GW + GW) % GW;
  const y0 = Math.max(0, Math.min(GH - 2, Math.floor(fy))), x0 = Math.floor(fx) % GW, x1 = (x0 + 1) % GW;
  const ty = Math.max(0, Math.min(1, fy - y0)), tx = fx - Math.floor(fx);
  const base = (month - 1) * GW * GH;
  const cells = [[arr[base + y0*GW + x0], (1-tx)*(1-ty)], [arr[base + y0*GW + x1], tx*(1-ty)],
                 [arr[base + (y0+1)*GW + x0], (1-tx)*ty], [arr[base + (y0+1)*GW + x1], tx*ty]];
  let sum = 0, w = 0;
  for (const [v, weight] of cells) if (v !== -9999) { sum += v * weight; w += weight; }
  return w > .35 ? sum / w : null;
}

function elevAt(lat, lon) {                            // ELEV: 1440x720, 北在上
  const fy = Math.max(0, Math.min(718.001, (90 - lat) / 180 * 720 - .5));
  const fx = ((lon + 180) / 360 * 1440 - .5 + 1440) % 1440;
  const y0 = Math.floor(fy), x0 = Math.floor(fx), x1 = (x0 + 1) % 1440;
  const ty = fy - y0, tx = fx - x0;
  const v00 = ELEV[y0*1440+x0], v10 = ELEV[y0*1440+x1], v01 = ELEV[(y0+1)*1440+x0], v11 = ELEV[(y0+1)*1440+x1];
  return (v00*(1-tx)+v10*tx)*(1-ty) + (v01*(1-tx)+v11*tx)*ty;
}
/* ---------- 色标 ---------- */
const TEMP_STOPS = [[-2,"#313695"],[0,"#4575b4"],[5,"#74add1"],[10,"#abd9e9"],[15,"#e0f3f8"],[20,"#fee090"],[24,"#fdae61"],[27,"#f46d43"],[30,"#d73027"],[33,"#a50026"]];
const SAL_STOPS  = [[5,"#ffffcc"],[20,"#c7e9b4"],[30,"#7fcdbb"],[33,"#41b6c4"],[35,"#1d91c0"],[36.5,"#225ea8"],[38,"#253494"],[40,"#081d58"]];
function hexRgb(h){return [parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16)];}
function ramp(stops, v) {
  if (v <= stops[0][0]) return hexRgb(stops[0][1]);
  for (let i = 1; i < stops.length; i++) if (v <= stops[i][0]) {
    const [v0,c0] = stops[i-1], [v1,c1] = stops[i], t = (v - v0) / (v1 - v0);
    const a = hexRgb(c0), b = hexRgb(c1);
    return a.map((x, k) => Math.round(x + (b[k] - x) * t));
  }
  return hexRgb(stops[stops.length-1][1]);
}
function cssGradient(stops){return "linear-gradient(90deg,"+stops.map(([v,c])=>`${c} ${(v-stops[0][0])/(stops[stops.length-1][0]-stops[0][0])*100}%`).join(",")+")";}

/* ---------- 纹理绘制 ---------- */
const TW = 2048, TH = 1024;
function makeCanvas(w,h){const c=document.createElement("canvas");c.width=w;c.height=h;return c;}
function drawLand(ctx, fill, stroke) {
  ctx.beginPath();
  for (const poly of LAND_POLYS) for (const ring of poly) {
    for (let i = 0; i < ring.length; i += 2) {
      const x = (ring[i] + 180) / 360 * TW, y = (90 - ring[i+1]) / 180 * TH;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }
  if (fill) { ctx.fillStyle = fill; ctx.fill("evenodd"); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.1; ctx.stroke(); }
}
function baseTexture() {
  const c = makeCanvas(TW, TH), ctx = c.getContext("2d");
  const g = ctx.createLinearGradient(0, 0, 0, TH);
  g.addColorStop(0, "#9fc6dd"); g.addColorStop(.16, "#2e7fb8"); g.addColorStop(.5, "#1663a6");
  g.addColorStop(.84, "#2e7fb8"); g.addColorStop(1, "#cfe3ee");
  ctx.fillStyle = g; ctx.fillRect(0, 0, TW, TH);
  drawLand(ctx, "#dfe8c8", "rgba(70,100,70,.85)");
  // 极地冰盖示意
  ctx.fillStyle = "rgba(245,250,252,.92)";
  ctx.fillRect(0, 0, TW, TH * (90 - 79) / 180);
  ctx.beginPath(); ctx.moveTo(0, TH);
  for (let x = 0; x <= TW; x += 16) ctx.lineTo(x, TH * (90 - (-69 - 3.5 * Math.sin(x / TW * Math.PI * 6))) / 180);
  ctx.lineTo(TW, TH); ctx.closePath(); ctx.fill();
  return c;
}
function dataTexture(arr, month, stops, scale) {
  const small = makeCanvas(GW, GH), sctx = small.getContext("2d");
  const img = sctx.createImageData(GW, GH), base = (month - 1) * GW * GH;
  for (let y = 0; y < GH; y++) {                       // 数据行 0 为南纬，纹理行 0 为北
    const srcRow = GH - 1 - y;
    for (let x = 0; x < GW; x++) {
      const v = arr[base + srcRow * GW + x], o = (y * GW + x) * 4;
      if (v === -9999) { img.data[o+3] = 0; continue; }
      const [r, g, b] = ramp(stops, v / scale);
      img.data[o] = r; img.data[o+1] = g; img.data[o+2] = b; img.data[o+3] = 255;
    }
  }
  sctx.putImageData(img, 0, 0);
  const c = makeCanvas(TW, TH), ctx = c.getContext("2d");
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
  ctx.drawImage(small, -2, 0, TW + 4, TH);
  drawLand(ctx, null, "rgba(60,90,60,.85)");  // 只描海岸线，陆地透出地貌纹理
  return c;
}
function graticuleTexture() {
  const c = makeCanvas(TW, TH), ctx = c.getContext("2d");
  ctx.lineWidth = 1;
  for (let lon = -180; lon < 180; lon += 15) {
    const x = (lon + 180) / 360 * TW;
    ctx.strokeStyle = lon === 0 ? "rgba(255,255,255,.55)" : "rgba(255,255,255,.28)";
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, TH); ctx.stroke();
  }
  for (let lat = -75; lat <= 75; lat += 15) {
    const y = (90 - lat) / 180 * TH;
    ctx.strokeStyle = lat === 0 ? "rgba(255,90,60,.75)" :
      Math.abs(lat) === 30 || Math.abs(lat) === 60 ? "rgba(255,255,255,.28)" : "rgba(255,255,255,.28)";
    ctx.lineWidth = lat === 0 ? 2 : 1;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(TW, y); ctx.stroke();
  }
  for (const lat of [23.44, -23.44, 66.56, -66.56]) {   // 回归线与极圈
    const y = (90 - lat) / 180 * TH;
    ctx.strokeStyle = "rgba(255,209,102,.6)"; ctx.setLineDash([7, 6]); ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(TW, y); ctx.stroke(); ctx.setLineDash([]);
  }
  return c;
}

/* ---------- 球面数学 ---------- */
function latLonToVec(lat, lon, r = 1) {
  const p = lat * DEG, l = lon * DEG;
  return [r * Math.cos(p) * Math.sin(l), r * Math.sin(p), r * Math.cos(p) * Math.cos(l)];
}
function rotateVec(v, yaw, pitch) {                    // Ry(yaw) 后 Rx(pitch)
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const x1 = v[0] * cy + v[2] * sy, z1 = -v[0] * sy + v[2] * cy, y1 = v[1];
  return [x1, y1 * cp - z1 * sp, y1 * sp + z1 * cp];
}
function unrotateVec(v, yaw, pitch) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const y1 = v[1] * cp + v[2] * sp, z1 = -v[1] * sp + v[2] * cp, x1 = v[0];
  return [x1 * cy - z1 * sy, y1, x1 * sy + z1 * cy];
}
const norm = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); };
const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
function slerp(a, b, t) {
  const d = Math.max(-1, Math.min(1, a[0]*b[0] + a[1]*b[1] + a[2]*b[2])), th = Math.acos(d);
  if (th < 1e-5) return a.slice();
  const s = Math.sin(th), wa = Math.sin((1-t)*th) / s, wb = Math.sin(t*th) / s;
  return [a[0]*wa + b[0]*wb, a[1]*wa + b[1]*wb, a[2]*wa + b[2]*wb];
}

/* ---------- WebGL ---------- */
const canvas = $("gl"), gl = canvas.getContext("webgl", { antialias: true, preserveDrawingBuffer: true });
if (!gl) { $("loading").innerHTML = "<p>无法启动 3D 地球：当前浏览器不支持 WebGL。请换用较新的 Chrome、Edge、Safari 或 Firefox 打开。</p>"; throw new Error("no webgl"); }
function shader(type, src) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }
function program(vs, fs) { const p = gl.createProgram(); gl.attachShader(p, shader(gl.VERTEX_SHADER, vs));
  gl.attachShader(p, shader(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); return p; }
const MAT4 = `
  mat4 rotYX(float yaw, float pitch){
    float cy=cos(yaw), sy=sin(yaw), cp=cos(pitch), sp=sin(pitch);
    return mat4(1.,0.,0.,0., 0.,cp,sp,0., 0.,-sp,cp,0., 0.,0.,0.,1.) *
           mat4(cy,0.,-sy,0., 0.,1.,0.,0., sy,0.,cy,0., 0.,0.,0.,1.);
  }`;
// 注意：上面矩阵按列主序书写，等价于先绕 Y 再绕 X（与 JS rotateVec 一致，见 project()）。
const globeProg = program(`
  attribute vec3 aPos; attribute vec2 aUv;
  uniform float uYaw,uPitch,uDist,uAspect;
  varying vec2 vUv; varying vec3 vNormal; varying vec3 vView;
  ${MAT4}
  void main(){
    vUv=aUv;
    vec4 world = rotYX(uYaw,uPitch) * vec4(aPos,1.0);
    vNormal = normalize(world.xyz);
    vec3 eye = vec3(0.0,0.0,uDist);
    vView = normalize(eye - world.xyz);
    float f = 2.35;
    gl_Position = vec4(world.x*f/uAspect, world.y*f, -world.z*0.5, uDist-world.z);
  }`, `
  precision mediump float;
  varying vec2 vUv; varying vec3 vNormal; varying vec3 vView;
  uniform sampler2D uBase,uTemp,uSal,uGrat,uTerrain,uSat;
  uniform float uShowTemp,uShowSal,uShowGrat,uOpTemp,uOpSal,uBaseMode;
  void main(){
    vec3 col = uBaseMode < 0.5 ? texture2D(uBase,vUv).rgb : uBaseMode < 1.5 ? texture2D(uTerrain,vUv).rgb : texture2D(uSat,vUv).rgb;
    vec4 t = texture2D(uTemp,vUv);
    col = mix(col, t.rgb, t.a * uShowTemp * uOpTemp);
    vec4 s = texture2D(uSal,vUv);
    col = mix(col, s.rgb, s.a * uShowSal * uOpSal);
    vec4 g = texture2D(uGrat,vUv);
    col = mix(col, g.rgb, g.a * uShowGrat);
    vec3 light = normalize(vec3(-0.55,0.45,0.75));
    float diff = 0.72 + 0.38 * max(dot(vNormal,light),0.0);
    float fres = pow(1.0 - max(dot(vNormal,vView),0.0), 2.6);
    col = col * diff + vec3(0.35,0.62,0.95) * fres * 0.55;
    gl_FragColor = vec4(col,1.0);
  }`);
const lineProg = program(`
  attribute vec3 aPos; attribute float aT; attribute float aType; attribute float aSpeed;
  uniform float uYaw,uPitch,uDist,uAspect;
  varying float vT; varying float vType; varying float vSpeed; varying float vZ;
  ${MAT4}
  void main(){
    vT=aT; vType=aType; vSpeed=aSpeed;
    vec4 world = rotYX(uYaw,uPitch) * vec4(aPos,1.0);
    vZ = world.z;
    float f = 2.35;
    gl_Position = vec4(world.x*f/uAspect, world.y*f, -world.z*0.5 - 0.002, uDist-world.z);
    gl_PointSize = 3.0;
  }`, `
  precision mediump float;
  varying float vT; varying float vType; varying float vSpeed; varying float vZ;
  uniform float uTime;
  void main(){
    if (vZ < 0.015) discard;
    vec3 col = vType < 0.5 ? vec3(1.0,0.35,0.22) : vType < 1.5 ? vec3(0.22,0.72,1.0) : vec3(1.0,0.82,0.40);
    float flow = 0.62 + 0.38 * sin((vT*46.0 - uTime*vSpeed*2.6) * 6.28318);
    float edge = smoothstep(0.015, 0.22, vZ);
    gl_FragColor = vec4(col * (0.85 + 0.45*flow), 0.92 * edge);
  }`);

function makeTexture(canvasEl) {
  const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvasEl);
  gl.generateMipmap(gl.TEXTURE_2D);
  return tex;
}
function updateTexture(tex, canvasEl) {
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvasEl);
  gl.generateMipmap(gl.TEXTURE_2D);
}
let texBase, texTemp, texSal, texGrat, texTerrain, texSat, sphereBuf, sphereIdx, sphereCount, sphereIdxType, currentBuf, currentCount;
function buildSphere() {
  const segLon = gl.getExtension("OES_element_index_uint") ? 512 : 320, segLat = segLon / 2, pos = [], uv = [], idx = [];
  for (let j = 0; j <= segLat; j++) {
    const lat = 90 - j / segLat * 180;
    for (let i = 0; i <= segLon; i++) {
      const lon = -180 + i / segLon * 360;
      const ev = state.showTerrain ? elevAt(lat, lon) : 0;
      const r = 1 + (ev >= 0 ? ev * 0.0000045 : ev * 0.0000018);
      pos.push(...latLonToVec(lat, lon, r)); uv.push(i / segLon, j / segLat);
    }
  }
  for (let j = 0; j < segLat; j++) for (let i = 0; i < segLon; i++) {
    const a = j * (segLon + 1) + i, b = a + 1, c = a + segLon + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  sphereBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, sphereBuf);
  const interleaved = new Float32Array(pos.length / 3 * 5);
  for (let i = 0; i < pos.length / 3; i++) interleaved.set([pos[i*3], pos[i*3+1], pos[i*3+2], uv[i*2], uv[i*2+1]], i * 5);
  gl.bufferData(gl.ARRAY_BUFFER, interleaved, gl.STATIC_DRAW);
  sphereIdx = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, sphereIdx);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, segLon > 320 ? new Uint32Array(idx) : new Uint16Array(idx), gl.STATIC_DRAW);
  sphereCount = idx.length; sphereIdxType = segLon > 320 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
}
const currentSamples = [];   // {vec, current} 供点击时找最近洋流
function buildCurrents() {
  const verts = [];          // x,y,z,t,type,speed
  const typeId = { warm: 0, cold: 1, neutral: 2 };
  for (const cur of window.CURRENTS) {
    const pts = cur.path.map(([lon, lat]) => latLonToVec(lat, lon, 1.006));
    const samples = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const ang = Math.acos(Math.max(-1, Math.min(1, pts[i][0]*pts[i+1][0] + pts[i][1]*pts[i+1][1] + pts[i][2]*pts[i+1][2])));
      const steps = Math.max(4, Math.ceil(ang / DEG / 1.6));
      for (let k = 0; k < steps; k++) samples.push(slerp(pts[i], pts[i+1], k / steps));
    }
    samples.push(pts[pts.length - 1]);
    cur._samples = samples;
    samples.forEach(v => currentSamples.push({ vec: norm(v), current: cur }));
    const width = 0.0055 + cur.speed * 0.0022;
    for (let i = 0; i < samples.length - 1; i++) {
      const a = samples[i], b = samples[i+1];
      const tan = norm([b[0]-a[0], b[1]-a[1], b[2]-a[2]]);
      const side = norm(cross(norm(a), tan)).map(x => x * width);
      const t0 = i / (samples.length - 1), t1 = (i + 1) / (samples.length - 1);
      const quad = [
        [a[0]+side[0], a[1]+side[1], a[2]+side[2], t0], [a[0]-side[0], a[1]-side[1], a[2]-side[2], t0],
        [b[0]+side[0], b[1]+side[1], b[2]+side[2], t1], [a[0]-side[0], a[1]-side[1], a[2]-side[2], t0],
        [b[0]-side[0], b[1]-side[1], b[2]-side[2], t1], [b[0]+side[0], b[1]+side[1], b[2]+side[2], t1]];
      for (const [x, y, z, t] of quad) verts.push(x, y, z, t, typeId[cur.type], cur.speed);
      // 箭头：每隔若干段放一个三角形
      if (i % 9 === 4) {
        const c = slerp(a, b, .5), tip = norm([c[0] + tan[0]*.045, c[1] + tan[1]*.045, c[2] + tan[2]*.045]).map(v => v * 1.012);
        const s2 = side.map(v => v * 2.1);
        const tri = [[tip[0], tip[1], tip[2], t1],
          [c[0]+s2[0], c[1]+s2[1], c[2]+s2[2], t0], [c[0]-s2[0], c[1]-s2[1], c[2]-s2[2], t0]];
        for (const [x, y, z, t] of tri) verts.push(x, y, z, t, typeId[cur.type], cur.speed);
      }
    }
  }
  currentBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, currentBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
  currentCount = verts.length / 6;
}

/* ---------- 标签 ---------- */
const labelLayer = $("labels"), labelEls = [];
function buildLabels() {
  for (const p of window.PLACE_LABELS) {
    const el = document.createElement("div");
    el.className = "label " + p.kind; el.textContent = p.name;
    labelLayer.appendChild(el);
    labelEls.push({ el, vec: latLonToVec(p.lat, p.lon), kind: "place" });
  }
  for (const cur of window.CURRENTS) {
    const mid = cur._samples[Math.floor(cur._samples.length / 2)];
    const el = document.createElement("div");
    el.className = "label current " + cur.type; el.textContent = cur.name;
    labelLayer.appendChild(el);
    labelEls.push({ el, vec: norm(mid), kind: "current" });
  }
}
function project(vec) {   // 与着色器相同的投影
  const w = rotateVec(vec, state.yaw, state.pitch);
  const aspect = canvas.clientWidth / canvas.clientHeight, f = 2.35;
  const ndcX = w[0] * f / aspect / (state.dist - w[2]), ndcY = w[1] * f / (state.dist - w[2]);
  return { x: (ndcX * .5 + .5) * canvas.clientWidth, y: (.5 - ndcY * .5) * canvas.clientHeight, z: w[2] };
}
function updateLabels() {
  for (const L of labelEls) {
    const show = state.dist > 1.5 && (L.kind === "place" ? state.showPlaces : (state.showCurrents && state.showCurrentNames));
    if (!show) { L.el.style.display = "none"; continue; }
    const p = project(L.vec);
    if (p.z < .28) { L.el.style.display = "none"; continue; }
    L.el.style.display = "block";
    L.el.style.left = p.x + "px"; L.el.style.top = p.y + "px";
    L.el.style.opacity = Math.min(1, (p.z - .28) * 3.2);
  }
  if (state.probe) {
    const p = project(latLonToVec(state.probe.lat, state.probe.lon, 1.01));
    const m = $("probe-marker");
    m.hidden = p.z < .02; m.style.left = p.x + "px"; m.style.top = p.y + "px";
  }
}


/* ---------- 影像瓦片（Esri / 天地图，放大时流式加载） ---------- */
const tileProg = program(`
  attribute vec3 aPos; attribute vec2 aUv;
  uniform float uYaw,uPitch,uDist,uAspect;
  varying vec2 vUv; varying float vZ;
  ${MAT4}
  void main(){
    vUv=aUv;
    vec4 world = rotYX(uYaw,uPitch) * vec4(aPos,1.0);
    vZ = world.z;
    float f = 2.35;
    gl_Position = vec4(world.x*f/uAspect, world.y*f, -world.z*0.5 - 0.004, uDist-world.z);
  }`, `
  precision mediump float;
  varying vec2 vUv; varying float vZ;
  uniform sampler2D uTile;
  void main(){
    if (vZ < 0.02) discard;
    gl_FragColor = vec4(texture2D(uTile,vUv).rgb, 1.0);
  }`);
const tileCache = new Map();
function tileUrl(z, x, y) {
  if (state.tileSource === "tianditu") {
    const tk = localStorage.getItem("tianditu_tk") || "";
    if (!tk) return null;
    return `https://t${(x + y) % 8}.tianditu.gov.cn/img_w/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=img&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles&TILEMATRIX=${z}&TILEROW=${y}&TILECOL=${x}&tk=${encodeURIComponent(tk)}`;
  }
  return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
}
function getTile(z, x, y) {
  const key = state.tileSource + "/" + z + "/" + x + "/" + y;
  let t = tileCache.get(key);
  if (t) return t;
  const url = tileUrl(z, x, y);
  if (!url) return null;
  t = { tex: null, buf: null, idx: null, count: 0 };
  tileCache.set(key, t);
  const img = new Image(); img.crossOrigin = "anonymous";
  img.onload = () => {
    t.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
  };
  img.onerror = () => tileCache.delete(key);
  img.src = url;
  // patch geometry (Web Mercator tile bounds)
  const n = Math.pow(2, z), seg = 16, pos = [], uv = [], idx = [];
  const lon0 = x / n * 360 - 180, lon1 = (x + 1) / n * 360 - 180;
  const latOf = yy => Math.atan(Math.sinh(Math.PI * (1 - 2 * yy / n))) / DEG;
  const lat1 = latOf(y), lat0 = latOf(y + 1);
  for (let j = 0; j <= seg; j++) for (let i = 0; i <= seg; i++) {
    const lon = lon0 + (lon1 - lon0) * i / seg;
    const lat = lat1 + (lat0 - lat1) * j / seg;
    pos.push(...latLonToVec(lat, lon, 1.02)); uv.push(i / seg, j / seg);
  }
  for (let j = 0; j < seg; j++) for (let i = 0; i < seg; i++) {
    const a0 = j * (seg + 1) + i, b0 = a0 + 1, c0 = a0 + seg + 1, d0 = c0 + 1;
    idx.push(a0, c0, b0, b0, c0, d0);
  }
  const interleaved = new Float32Array(pos.length / 3 * 5);
  for (let i = 0; i < pos.length / 3; i++) interleaved.set([pos[i*3], pos[i*3+1], pos[i*3+2], uv[i*2], uv[i*2+1]], i * 5);
  t.buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, t.buf);
  gl.bufferData(gl.ARRAY_BUFFER, interleaved, gl.STATIC_DRAW);
  t.idx = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, t.idx);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
  t.count = idx.length;
  return t;
}
function drawTiles(aspect) {
  if (!state.showTiles || state.dist > 2.7) { $("attribution").textContent = ""; return; }
  let z = Math.max(3, Math.min(18, Math.round(3 + 15 * Math.log(2.7 / state.dist) / Math.log(2.7 / 1.03))));
  const centerLon = -state.yaw / DEG, centerLat = state.pitch / DEG;
  const ang = Math.acos(Math.min(1, 1 / state.dist)) / DEG * 0.92;
  let x0, x1, y0, y1, n;
  do {
    n = Math.pow(2, z);
    const lonSpan = ang / Math.max(Math.cos(centerLat * DEG), 0.2);
    x0 = Math.floor((centerLon - lonSpan + 180) / 360 * n); x1 = Math.floor((centerLon + lonSpan + 180) / 360 * n);
    const yOf = lat => Math.floor((1 - Math.asinh(Math.tan(Math.max(-85, Math.min(85, lat)) * DEG)) / Math.PI) / 2 * n);
    y0 = yOf(centerLat + ang); y1 = yOf(centerLat - ang);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) <= 90 || z <= 3) break;
    z--;
  } while (true);
  $("attribution").textContent = state.tileSource === "tianditu" ? "影像 © 天地图" : "影像 © Esri, Maxar, Earthstar Geographics";
  gl.useProgram(tileProg);
  const aPos = gl.getAttribLocation(tileProg, "aPos"), aUv = gl.getAttribLocation(tileProg, "aUv");
  gl.enableVertexAttribArray(aPos); gl.enableVertexAttribArray(aUv);
  const U = name => gl.getUniformLocation(tileProg, name);
  gl.uniform1f(U("uYaw"), state.yaw); gl.uniform1f(U("uPitch"), state.pitch);
  gl.uniform1f(U("uDist"), state.dist); gl.uniform1f(U("uAspect"), aspect);
  gl.activeTexture(gl.TEXTURE0); gl.uniform1i(U("uTile"), 0);
  for (let y = Math.max(0, y0); y <= Math.min(n - 1, y1); y++)
    for (let x = x0; x <= x1; x++) {
      const t = getTile(z, ((x % n) + n) % n, y);
      if (!t || !t.tex) continue;
      gl.bindTexture(gl.TEXTURE_2D, t.tex);
      gl.bindBuffer(gl.ARRAY_BUFFER, t.buf); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, t.idx);
      gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 20, 0);
      gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 20, 12);
      gl.drawElements(gl.TRIANGLES, t.count, gl.UNSIGNED_SHORT, 0);
    }
  gl.disableVertexAttribArray(aPos); gl.disableVertexAttribArray(aUv);
}

/* ---------- 渲染 ---------- */
function resize() {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = canvas.clientWidth * dpr; canvas.height = canvas.clientHeight * dpr;
  gl.viewport(0, 0, canvas.width, canvas.height);
}
addEventListener("resize", resize);
function draw(now) {
  requestAnimationFrame(draw);
  if (!state.ready) return;
  // 视角动画
  for (const [key, target] of [["yaw","targetYaw"],["pitch","targetPitch"],["dist","targetDist"]]) {
    if (state[target] !== null) {
      let d = state[target] - state[key];
      if (key === "yaw") d = Math.atan2(Math.sin(d), Math.cos(d));
      state[key] += d * .07;
      if (Math.abs(d) < .0015) { state[key] = state[target]; state[target] = null; }
    }
  }
  if (state.autoRotate && state.targetYaw === null) state.yaw += .0016;
  const aspect = canvas.clientWidth / canvas.clientHeight;
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST);
  // 地球
  gl.useProgram(globeProg);
  gl.bindBuffer(gl.ARRAY_BUFFER, sphereBuf); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, sphereIdx);
  const aPos = gl.getAttribLocation(globeProg, "aPos"), aUv = gl.getAttribLocation(globeProg, "aUv");
  gl.enableVertexAttribArray(aPos); gl.enableVertexAttribArray(aUv);
  gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 20, 0);
  gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 20, 12);
  const U = n => gl.getUniformLocation(globeProg, n);
  gl.uniform1f(U("uYaw"), state.yaw); gl.uniform1f(U("uPitch"), state.pitch);
  gl.uniform1f(U("uDist"), state.dist); gl.uniform1f(U("uAspect"), aspect);
  [[texBase,"uBase"],[texTemp,"uTemp"],[texSal,"uSal"],[texGrat,"uGrat"],[texTerrain,"uTerrain"],[texSat,"uSat"]].forEach(([tex, name], i) => {
    gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(U(name), i);
  });
  gl.uniform1f(U("uShowTemp"), state.showTemp ? 1 : 0);
  gl.uniform1f(U("uShowSal"), state.showSal ? 1 : 0);
  gl.uniform1f(U("uShowGrat"), state.showGraticule ? 1 : 0);
  gl.uniform1f(U("uOpTemp"), state.opacityTemp);
  gl.uniform1f(U("uOpSal"), state.opacitySal);
  gl.uniform1f(U("uBaseMode"), state.baseMode === "plain" ? 0 : state.baseMode === "terrain" ? 1 : 2);
  gl.drawElements(gl.TRIANGLES, sphereCount, sphereIdxType, 0);
  gl.disableVertexAttribArray(aPos); gl.disableVertexAttribArray(aUv);
  drawTiles(aspect);
  // 洋流
  if (state.showCurrents && state.dist > 1.35) {
    gl.useProgram(lineProg);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.bindBuffer(gl.ARRAY_BUFFER, currentBuf);
    const attrs = [["aPos",3,0],["aT",1,12],["aType",1,16],["aSpeed",1,20]];
    for (const [name, size, off] of attrs) {
      const loc = gl.getAttribLocation(lineProg, name);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 24, off);
    }
    const V = n => gl.getUniformLocation(lineProg, n);
    gl.uniform1f(V("uYaw"), state.yaw); gl.uniform1f(V("uPitch"), state.pitch);
    gl.uniform1f(V("uDist"), state.dist); gl.uniform1f(V("uAspect"), aspect);
    gl.uniform1f(V("uTime"), now / 1000);
    gl.drawArrays(gl.TRIANGLES, 0, currentCount);
    for (const [name] of attrs) gl.disableVertexAttribArray(gl.getAttribLocation(lineProg, name));
    gl.depthMask(true); gl.disable(gl.BLEND);
  }
  updateLabels();
}

/* ---------- 交互 ---------- */
const pointers = new Map(); let dragMoved = 0, pinchDist = 0;
canvas.addEventListener("pointerdown", e => {
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY }); dragMoved = 0;
  state.targetYaw = state.targetPitch = null;
});
canvas.addEventListener("pointermove", e => {
  if (!pointers.has(e.pointerId)) return;
  const prev = pointers.get(e.pointerId);
  const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 1) {
    dragMoved += Math.abs(dx) + Math.abs(dy);
    const sens = .0052 * Math.max(.015, Math.min(1, (state.dist - 1) * 1.6));
    state.yaw += dx * sens;
    state.pitch = Math.max(-1.45, Math.min(1.45, state.pitch + dy * sens));
  } else if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinchDist) state.dist = Math.max(1.03, Math.min(4.6, 1 + (state.dist - 1) * pinchDist / d));
    pinchDist = d; dragMoved += 10;
  }
});
function endPointer(e) {
  const wasClick = pointers.size === 1 && dragMoved < 6;
  pointers.delete(e.pointerId); pinchDist = 0;
  if (wasClick && state.ready) pick(e.clientX, e.clientY);
}
canvas.addEventListener("pointerup", endPointer);
canvas.addEventListener("pointercancel", e => { pointers.delete(e.pointerId); pinchDist = 0; });
canvas.addEventListener("wheel", e => {
  e.preventDefault(); state.targetDist = null;
  state.dist = Math.max(1.03, Math.min(4.6, 1 + (state.dist - 1) * (e.deltaY > 0 ? 1.12 : .89)));
}, { passive: false });

function pick(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
  const ny = 1 - ((clientY - rect.top) / rect.height) * 2;
  const aspect = rect.width / rect.height, f = 2.35;
  // 射线：eye=(0,0,dist)，方向由投影反推
  const dir = norm([nx * aspect / f, ny / f, -1]);
  const eye = [0, 0, state.dist];
  const b = eye[0]*dir[0] + eye[1]*dir[1] + eye[2]*dir[2];
  const c = state.dist * state.dist - 1, disc = b * b - c;
  if (disc < 0) return;
  const t = -b - Math.sqrt(disc);
  const hit = [eye[0] + dir[0]*t, eye[1] + dir[1]*t, eye[2] + dir[2]*t];
  const local = unrotateVec(hit, state.yaw, state.pitch);
  const lat = Math.asin(Math.max(-1, Math.min(1, local[1]))) / DEG;
  const lon = Math.atan2(local[0], local[2]) / DEG;
  showProbe(lat, lon);
}
function fmtLat(lat){return Math.abs(lat).toFixed(1) + "°" + (lat >= 0 ? "N" : "S");}
function fmtLon(lon){return Math.abs(lon).toFixed(1) + "°" + (lon >= 0 ? "E" : "W");}
function showProbe(lat, lon) {
  state.probe = { lat, lon };
  const tRaw = gridValue(TEMP, state.month, lat, lon);
  const sRaw = gridValue(SAL, state.month, lat, lon);
  const vec = latLonToVec(lat, lon);
  let nearest = null, best = -1;
  for (const s of currentSamples) {
    const d = vec[0]*s.vec[0] + vec[1]*s.vec[1] + vec[2]*s.vec[2];
    if (d > best) { best = d; nearest = s.current; }
  }
  const angDeg = Math.acos(Math.max(-1, Math.min(1, best))) / DEG;
  const typeName = { warm: "暖流", cold: "寒流", neutral: "风漂流" };
  $("probe-body").innerHTML =
    `<h3>${fmtLat(lat)}，${fmtLon(lon)} · ${state.month} 月</h3>` +
    `<div class="row"><span>海表温度</span><b>${tRaw === null ? "陆地 / 无数据" : (tRaw/10).toFixed(1) + " ℃"}</b></div>` +
    `<div class="row"><span>海表盐度</span><b>${sRaw === null ? "陆地 / 无数据" : (sRaw/100).toFixed(2) + " PSU"}</b></div>` +
    `<div class="row"><span>${elevAt(lat, lon) >= 0 ? "海拔" : "水深"}</span><b>${Math.abs(Math.round(elevAt(lat, lon)))} m</b></div>` +
    (angDeg < 4.5 && nearest
      ? `<p>附近洋流：<b>${nearest.name}</b>（${typeName[nearest.type]}）<br>${nearest.desc}</p>`
      : `<p>附近无主要洋流标注。拖动地球换个海域再点一点。</p>`);
  $("probe").hidden = false;
}
$("probe-close").onclick = () => { $("probe").hidden = true; state.probe = null; $("probe-marker").hidden = true; };

/* ---------- 图例与控件 ---------- */
function renderLegend() {
  const cards = [];
  if (state.showTemp) cards.push(`<div class="legend-card"><h3>海表温度 ℃（${state.month} 月气候态）</h3>
    <div class="legend-bar" style="background:${cssGradient(TEMP_STOPS)}"></div>
    <div class="legend-scale"><span>-2</span><span>5</span><span>10</span><span>15</span><span>20</span><span>24</span><span>27</span><span>30+</span></div></div>`);
  if (state.showSal) cards.push(`<div class="legend-card"><h3>海表盐度 PSU（${state.month} 月气候态）</h3>
    <div class="legend-bar" style="background:${cssGradient(SAL_STOPS)}"></div>
    <div class="legend-scale"><span>5</span><span>20</span><span>30</span><span>33</span><span>35</span><span>36.5</span><span>38</span><span>40+</span></div>
    <div class="legend-note">颜色越深盐度越高；河口与高纬海域偏低，副热带与红海偏高。</div></div>`);
  if (state.showCurrents) cards.push(`<div class="legend-card"><h3>主要洋流</h3>
    <div class="legend-note"><span style="color:#ff8a70">━ 暖流</span>　<span style="color:#7cc7ff">━ 寒流</span>　<span style="color:#ffd166">━ 风漂流</span><br>箭头为流向，线条越粗流速等级越高（示意）。</div></div>`);
  $("legend").innerHTML = cards.join("");
}
function refreshMonthTextures() {
  updateTexture(texTemp, dataTexture(TEMP, state.month, TEMP_STOPS, 10));
  updateTexture(texSal, dataTexture(SAL, state.month, SAL_STOPS, 100));
  $("month-name").textContent = state.month + " 月";
  $("month").value = state.month;
  renderLegend();
  if (state.probe) showProbe(state.probe.lat, state.probe.lon);
}
function bindToggle(id, key) { $(id).addEventListener("change", e => { state[key] = e.target.checked; renderLegend(); }); }
bindToggle("layer-temp", "showTemp"); bindToggle("layer-sal", "showSal");
bindToggle("layer-currents", "showCurrents"); bindToggle("layer-current-names", "showCurrentNames");
bindToggle("layer-places", "showPlaces"); bindToggle("layer-graticule", "showGraticule");
bindToggle("layer-tiles", "showTiles");
document.querySelectorAll("#base-mode button").forEach(b => b.onclick = () => {
  state.baseMode = b.dataset.base;
  document.querySelectorAll("#base-mode button").forEach(x => x.classList.toggle("active", x === b));
});
$("tile-source").addEventListener("change", e => {
  state.tileSource = e.target.value;
  $("tk-row").hidden = state.tileSource !== "tianditu";
});
$("tianditu-tk").value = localStorage.getItem("tianditu_tk") || "";
$("tianditu-tk").addEventListener("change", e => localStorage.setItem("tianditu_tk", e.target.value.trim()));
$("layer-terrain").addEventListener("change", e => { state.showTerrain = e.target.checked; if (state.ready) buildSphere(); });
bindToggle("auto-rotate", "autoRotate");
$("opacity-temp").addEventListener("input", e => state.opacityTemp = e.target.value / 100);
$("opacity-sal").addEventListener("input", e => state.opacitySal = e.target.value / 100);
$("month").addEventListener("input", e => { state.month = +e.target.value; if (state.ready) refreshMonthTextures(); });
document.querySelectorAll(".season-btns button").forEach(b => b.onclick = () => {
  state.month = +b.dataset.month; refreshMonthTextures();
});
let playTimer = null;
$("month-play").onclick = () => {
  state.playing = !state.playing;
  $("month-play").textContent = state.playing ? "⏸" : "▶";
  if (state.playing) playTimer = setInterval(() => {
    state.month = state.month % 12 + 1; refreshMonthTextures();
  }, 1100);
  else clearInterval(playTimer);
};
const VIEWS = {  // [中心经度, 中心纬度, 距离]
  pacific: [-155, 12, 3.05], china: [124, 27, 2.25], atlantic: [-28, 18, 3.05],
  indian: [80, -12, 3.05], arctic: [100, 72, 3.2], antarctic: [90, -70, 3.2]
};
function goView(name) {
  const [lon, lat, dist] = VIEWS[name];
  state.targetYaw = -lon * DEG; state.targetPitch = lat * DEG; state.targetDist = dist;
}
document.querySelectorAll("#views button").forEach(b => b.onclick = () => goView(b.dataset.view));
$("btn-reset").onclick = () => goView("pacific");
$("btn-fullscreen").onclick = () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen().catch(() => {});
};
$("btn-screenshot").onclick = () => {
  const a = document.createElement("a");
  a.download = `earth-ocean-${state.month}月.png`;
  a.href = canvas.toDataURL("image/png"); a.click();
};
$("btn-about").onclick = () => $("about").showModal();
$("panel-toggle").onclick = () => {
  const p = $("panel"), hidden = p.classList.toggle("hidden");
  $("panel-toggle").setAttribute("aria-expanded", String(!hidden));
};
if (innerWidth <= 760) $("panel").classList.add("hidden");

const LESSONS = {
  "temp-lat": { month: 1, temp: true, sal: false, view: "pacific",
    text: "观察：赤道附近海温最高（约 27–29 ℃），向两极递减。点击同一经线不同纬度的海面读数，验证等温线大致与纬线平行；再注意南半球 1 月为夏季，中高纬海温高于北半球同纬度。" },
  "sal-pattern": { month: 7, temp: false, sal: true, view: "atlantic",
    text: "观察：盐度呈“双峰”格局——副热带海区（约 20°–30°）最高，赤道附近略低，高纬更低。原因：副热带蒸发旺盛、降水少；赤道降水多；高纬有融冰与河流淡水注入。红海（约 39–41 PSU）与波罗的海（约 7 PSU）是两个极端，点击对比。" },
  "warm-cold": { month: 1, temp: true, sal: false, view: "atlantic",
    text: "观察：北大西洋暖流使西欧、挪威沿岸海温明显高于同纬度北美东岸（拉布拉多寒流）。暖流增温增湿、寒流降温减湿；寒暖流交汇处（纽芬兰、北海道附近）多海雾与渔场。" },
  "season": { month: 1, temp: true, sal: false, view: "china",
    text: "操作：先看 1 月中国近海与北太平洋海温，再点下方“7 月”对比。注意黑潮区终年偏暖，而渤海、黄海冬季降温显著——浅海与大陆性气候的影响。用播放键可看全年逐月变化。" },
  "monsoon": { month: 7, temp: true, sal: false, view: "indian",
    text: "观察：夏季西南季风驱动索马里寒流沿非洲东岸北上，沿岸海温异常偏低（上升流）。冬季季风反向，该洋流随之逆转——北印度洋是世界典型的季风洋流区。图中索马里寒流按夏季流向绘制。" }
};
document.querySelectorAll("#lessons button").forEach(b => b.onclick = () => {
  const L = LESSONS[b.dataset.lesson];
  state.month = L.month; state.showTemp = L.temp; state.showSal = L.sal; state.showCurrents = true;
  $("layer-temp").checked = L.temp; $("layer-sal").checked = L.sal; $("layer-currents").checked = true;
  const el = $("lesson-text"); el.textContent = L.text; el.hidden = false;
  document.querySelectorAll("#lessons button").forEach(x => x.classList.toggle("active", x === b));
  refreshMonthTextures(); goView(L.view);
});


async function loadSatellite(fitTex) {
  try {
    for (let i = 1; i <= 8; i++) {
      await new Promise((resolve, reject) => {
        const sc = document.createElement("script");
        sc.src = `assets/data-sat-${i}.js?v=13`;
        sc.onload = resolve; sc.onerror = reject;
        document.head.appendChild(sc);
      });
    }
    const img = await new Promise((resolve, reject) => {
      const im = new Image(); im.onload = () => resolve(im); im.onerror = reject;
      im.src = "data:image/jpeg;base64," + window.SAT_JPG;
    });
    SAT_IMG = img;
    texSat = makeTexture(fitTex(img));
  } catch (e) { /* 卫星纹理加载失败时保留地貌底图 */ }
}

/* ---------- 启动 ---------- */
(async () => {
  try {
    await loadData();
    buildSphere(); buildCurrents(); buildLabels();
    texBase = makeTexture(baseTexture());
    texTemp = makeTexture(dataTexture(TEMP, state.month, TEMP_STOPS, 10));
    texSal = makeTexture(dataTexture(SAL, state.month, SAL_STOPS, 100));
    texGrat = makeTexture(graticuleTexture());
    const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    const fitTex = img => img.width <= maxTex ? img : (() => {
      const c = makeCanvas(maxTex, maxTex / 2); c.getContext("2d").drawImage(img, 0, 0, maxTex, maxTex / 2); return c;
    })();
    texTerrain = makeTexture(fitTex(TERRAIN_IMG));
    texSat = texTerrain; loadSatellite(fitTex);
    resize(); renderLegend();
    state.ready = true;
    $("loading").remove();
    requestAnimationFrame(draw);
  } catch (err) {
    $("loading").innerHTML = "<p>加载失败：" + err.message + "</p>";
    console.error(err);
  }
})();
