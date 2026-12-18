// ==== НАСТРОЙКИ ====
const S = 0.1;
const WORLD = { w: 220, h: 160 };
const MOUSE_SENS = 0.0022;

// ==== СЦЕНА ====
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x141009);
scene.fog = new THREE.Fog(0x141009, 25, 90);

const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 1000);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.getElementById('scene').appendChild(renderer.domElement);
const canvasEl = renderer.domElement;

function onResize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
}
addEventListener('resize', onResize);
onResize();

scene.add(new THREE.HemisphereLight(0x8a7a55, 0x2b2a1f, 0.55));
const hemi = scene.children[scene.children.length - 1];
const moon = new THREE.DirectionalLight(0xbfae7a, 0.45);
moon.position.set(60, 80, 40);
moon.castShadow = true;
moon.shadow.mapSize.set(2048, 2048);
moon.shadow.camera.left = -130; moon.shadow.camera.right = 130;
moon.shadow.camera.top = 120;  moon.shadow.camera.bottom = -120;
scene.add(moon);

// ============================================================
// GLSL-ШЕЙДЕРЫ
// ============================================================
const NOISE_GLSL = `
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
 return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*noise(p);p*=2.03;a*=.5;}return v;}
`;

const groundMat = new THREE.ShaderMaterial({
  uniforms: {
    uC1: { value: new THREE.Color(0x9a7a4a) },
    uC2: { value: new THREE.Color(0x4a3a22) },
    uFogColor: { value: new THREE.Color(0x8a6a44) },
    uNear: { value: 25 }, uFar: { value: 90 },
  },
  vertexShader: `
    varying vec3 vW;
    void main(){
      vec4 wp = modelMatrix * vec4(position,1.0);
      vW = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }`,
  fragmentShader: `
    uniform vec3 uC1,uC2,uFogColor;
    uniform float uNear,uFar;
    varying vec3 vW;
    ${NOISE_GLSL}
    void main(){
      vec2 p = vW.xz;
      float n = fbm(p*0.25);
      float d = fbm(p*2.2);
      vec3 col = mix(uC1, uC2, n) * (0.8 + 0.4*d);
      col += vec3(0.05) * step(0.985, hash(floor(p*4.0)));
      float dist = distance(vW, cameraPosition);
      col = mix(col, uFogColor, smoothstep(uNear, uFar, dist));
      gl_FragColor = vec4(col, 1.0);
    }`
});

const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false,
  uniforms: {
    uTop: { value: new THREE.Color(0x3a2a18) },
    uHor: { value: new THREE.Color(0xd4a05a) },
    uFogColor: { value: new THREE.Color(0x8a6a44) },
    uTime: { value: 0 }, uStars: { value: 0 },
  },
  vertexShader: `
    varying vec3 vDir;
    void main(){
      vDir = normalize(position);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: `
    uniform vec3 uTop,uHor,uFogColor;
    uniform float uTime,uStars;
    varying vec3 vDir;
    float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    void main(){
      float t = clamp(vDir.y*1.4 + 0.25, 0.0, 1.0);
      vec3 col = mix(uHor, uTop, pow(t, 0.8));
      if (vDir.y > 0.02) {
        vec2 uv = vDir.xz / (vDir.y + 0.9) * 30.0;
        float h = hash(floor(uv));
        float star = step(0.994, h) * (0.5 + 0.5*sin(uTime*2.0 + h*40.0));
        col += vec3(star) * uStars * smoothstep(0.02, 0.4, vDir.y);
      }
      col = mix(col, uFogColor, smoothstep(0.25, -0.1, vDir.y));
      gl_FragColor = vec4(col, 1.0);
    }`
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(500, 24, 16), skyMat);
scene.add(sky);

const dustGeo = new THREE.BufferGeometry();
{
  const N = 500, pos = new Float32Array(N*3), seed = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    pos[i*3]   = Math.random() * WORLD.w;
    pos[i*3+1] = Math.random() * 26;
    pos[i*3+2] = Math.random() * WORLD.h;
    seed[i] = Math.random();
  }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  dustGeo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
}
const dustMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(0xffd98a) }, uSize: { value: 1.6 } },
  vertexShader: `
    attribute float aSeed;
    uniform float uTime,uSize;
    varying float vA;
    void main(){
      vec3 p = position;
      p.y = mod(p.y + uTime*(0.3+aSeed*0.7), 26.0);
      p.x += sin(uTime*0.5 + aSeed*40.0) * 1.5;
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_PointSize = uSize * (2.0+aSeed*4.0) * (30.0 / max(1.0, -mv.z));
      vA = 1.0 - min(1.0, distance(p.xz, cameraPosition.xz) / 70.0);
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: `
    uniform vec3 uColor;
    varying float vA;
    void main(){
      float a = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5)) * vA * 0.7;
      gl_FragColor = vec4(uColor, a);
    }`
});
scene.add(new THREE.Points(dustGeo, dustMat));

function glowMaterial(color) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uFogColor: { value: new THREE.Color(0x8a6a44) },
      uTime: { value: 0 }, uSeed: { value: Math.random() * 10 },
      uNear: { value: 25 }, uFar: { value: 90 },
    },
    vertexShader: `
      varying vec3 vN,vW,vV;
      void main(){
        vec4 wp = modelMatrix * vec4(position,1.0);
        vW = wp.xyz;
        vN = normalize(mat3(modelMatrix) * normal);
        vV = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      uniform vec3 uColor,uFogColor;
      uniform float uTime,uSeed,uNear,uFar;
      varying vec3 vN,vW,vV;
      void main(){
        float fres = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.5);
        float pulse = 0.7 + 0.3*sin(uTime*3.0 + uSeed);
        vec3 col = uColor*(0.35 + 1.1*fres*pulse) + uColor*0.25;
        float dist = distance(vW, cameraPosition);
        col = mix(col, uFogColor, smoothstep(uNear, uFar, dist));
        gl_FragColor = vec4(col, 1.0);
      }`
  });
}

// ============================================================
// ПРОЦЕДУРНЫЕ ТЕКСТУРЫ
// ============================================================
function makeTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const wallTex = makeTexture(256, 128, (g, w, h) => {
  g.fillStyle = '#8a8a8a'; g.fillRect(0, 0, w, h);
  const bw = 64, bh = 32;
  for (let row = 0; row * bh < h; row++) {
    const off = (row % 2) * bw / 2;
    for (let col = -1; col * bw < w + bw; col++) {
      const v = 140 + Math.random() * 30 | 0;
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(col * bw + off + 2, row * bh + 2, bw - 4, bh - 4);
    }
  }
  for (let i = 0; i < 500; i++) {
    g.fillStyle = `rgba(0,0,0,${Math.random() * 0.15})`;
    g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
  }
  g.strokeStyle = 'rgba(20,20,20,.5)';
  for (let i = 0; i < 6; i++) {
    g.beginPath();
    let x = Math.random() * w, y = Math.random() * h;
    g.moveTo(x, y);
    for (let k = 0; k < 4; k++) { x += (Math.random()-.5)*40; y += Math.random()*20; g.lineTo(x, y); }
    g.stroke();
  }
});
const colTex = makeTexture(128, 256, (g, w, h) => {
  g.fillStyle = '#a0a0a0'; g.fillRect(0, 0, w, h);
  for (let x = 0; x < w; x += 16) {
    const grad = g.createLinearGradient(x, 0, x + 16, 0);
    grad.addColorStop(0, 'rgba(0,0,0,.4)');
    grad.addColorStop(0.5, 'rgba(255,255,255,.2)');
    grad.addColorStop(1, 'rgba(0,0,0,.4)');
    g.fillStyle = grad; g.fillRect(x, 0, 16, h);
  }
  for (let i = 0; i < 400; i++) {
    g.fillStyle = `rgba(0,0,0,${Math.random() * 0.15})`;
    g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
  }
});
// полоска «синее золото» — для головных уборов и юбок стражей
const stripeTex = makeTexture(64, 64, (g, w, h) => {
  for (let x = 0; x < w; x += 8) {
    g.fillStyle = (x / 8) % 2 ? '#c9a53e' : '#1e3a6a';
    g.fillRect(x, 0, 8, h);
  }
});
stripeTex.repeat.set(3, 1);

const wallMat   = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.9 });
const pillarMat = new THREE.MeshStandardMaterial({ map: colTex, roughness: 0.85 });
const gateMat   = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.8 });

// ============================================================
// ШЕСТЬ УРОВНЕЙ
// ============================================================
const BORDER = [
  {x:0,y:0,w:2200,h:40},{x:0,y:1560,w:2200,h:40},
  {x:0,y:0,w:40,h:1600},{x:2160,y:0,w:40,h:1600},
];
const LEVELS = [
  { name: 'Уровень 1 — Пески забвения', sub: 'Начало пути искателя',
    fog: 0x8a6a44, fogNear: 25, fogFar: 90,
    skyTop: 0x3a2a18, skyHor: 0xd4a05a, hemiSky: 0x8a7a55, hemiGnd: 0x4a3a22,
    groundC1: 0x9a7a4a, groundC2: 0x4a3a22, wallTint: 0xcdbb96,
    dust: 0xffd98a, stars: 0, moonI: 0.45,
    walls: [
      {x:300,y:80,w:220,h:40},{x:300,y:80,w:40,h:200},{x:480,y:80,w:40,h:120},
      {x:700,y:300,w:300,h:40},{x:700,y:300,w:40,h:160},{x:960,y:300,w:40,h:220},
      {x:120,y:600,w:40,h:260},{x:120,y:820,w:280,h:40},{x:1100,y:100,w:40,h:280},
      {x:1500,y:500,w:220,h:40},{x:1500,y:500,w:40,h:180},{x:1680,y:500,w:40,h:180},
      {x:900,y:1000,w:340,h:40},{x:400,y:1200,w:40,h:200},{x:1600,y:1000,w:40,h:220},
      {x:1300,y:1300,w:300,h:40}],
    pillars: [[220,400],[560,500],[840,620],[1240,400],[1420,900],[700,980],[300,1100],[1750,300]],
    items: [{t:'key',x:560,y:180},{t:'key',x:1650,y:700},{t:'key',x:1080,y:1150},
            {t:'art',x:950,y:420},{t:'art',x:200,y:930},{t:'art',x:1480,y:280},
            {t:'art',x:520,y:1330},{t:'art',x:1930,y:980}],
    guards: [[450,450,700,700,1.2],[1200,600,1500,750,1.4],[800,1150,1150,1300,1.3],[1700,400,1900,600,1.1]] },

  { name: 'Уровень 2 — Затопленный храм', sub: 'Вода по щиколотку, туман по грудь',
    fog: 0x1a4a5a, fogNear: 18, fogFar: 70,
    skyTop: 0x0a1a24, skyHor: 0x2a6a7a, hemiSky: 0x4a8a9a, hemiGnd: 0x1a3a3a,
    groundC1: 0x2a5a5a, groundC2: 0x14343a, wallTint: 0x9ec4c4,
    dust: 0x8ad8d8, stars: 0.4, moonI: 0.35,
    walls: [
      {x:400,y:200,w:300,h:40},{x:900,y:150,w:40,h:300},{x:1400,y:250,w:300,h:40},
      {x:300,y:700,w:40,h:300},{x:1600,y:600,w:40,h:300},{x:700,y:900,w:300,h:40},
      {x:1200,y:1000,w:300,h:40},{x:500,y:1250,w:40,h:250},{x:1700,y:1150,w:300,h:40},
      {x:1000,y:500,w:200,h:40}],
    pillars: [[600,450],[1500,900],[350,1200],[1100,350],[1850,850],[800,1100],[1400,1400],[200,800]],
    items: [{t:'key',x:250,y:350},{t:'key',x:1950,y:1400},{t:'key',x:1050,y:1220},
            {t:'art',x:1000,y:600},{t:'art',x:350,y:1050},{t:'art',x:1250,y:600},{t:'art',x:1850,y:300}],
    guards: [[500,600,800,600,1.2],[1200,300,1200,700,1.3],[1600,1000,1900,1000,1.4],[400,1300,800,1350,1.1]] },

  { name: 'Уровень 3 — Логово пепла', sub: 'Вулканические руины дышат жаром',
    fog: 0x3a1a12, fogNear: 15, fogFar: 60,
    skyTop: 0x1a0a0a, skyHor: 0x6a2a1a, hemiSky: 0x8a4a3a, hemiGnd: 0x2a120c,
    groundC1: 0x4a2a1c, groundC2: 0x1c0e0a, wallTint: 0xb08470,
    dust: 0xff6a3a, stars: 0, moonI: 0.3,
    walls: [
      {x:600,y:300,w:400,h:40},{x:600,y:300,w:40,h:300},{x:1500,y:300,w:400,h:40},
      {x:1860,y:300,w:40,h:300},{x:1000,y:800,w:300,h:40},{x:400,y:1100,w:300,h:40},
      {x:1500,y:1100,w:300,h:40},{x:900,y:600,w:40,h:250},{x:1300,y:600,w:40,h:250}],
    pillars: [[300,300],[1200,300],[500,950],[1700,650],[300,1450],[1100,1350],[1900,1350],[750,700]],
    items: [{t:'key',x:250,y:500},{t:'key',x:1000,y:950},{t:'key',x:1950,y:1200},
            {t:'art',x:300,y:800},{t:'art',x:1250,y:450},{t:'art',x:1750,y:900},{t:'art',x:800,y:1400}],
    guards: [[300,600,500,900,1.3],[1250,450,1250,700,1.4],[1050,950,1400,950,1.5],[600,1250,900,1250,1.3],[1850,700,1950,1000,1.4]] },

  { name: 'Уровень 4 — Ледяные чертоги', sub: 'Дыхание пара, камень в инее',
    fog: 0x3a5a7a, fogNear: 16, fogFar: 65,
    skyTop: 0x0a1428, skyHor: 0x4a7aa8, hemiSky: 0x7aa8c8, hemiGnd: 0x2a3a4a,
    groundC1: 0x7a94ac, groundC2: 0x30465c, wallTint: 0xcfe0ee,
    dust: 0xbfe4ff, stars: 0.7, moonI: 0.55,
    walls: [
      {x:300,y:300,w:500,h:40},{x:300,y:300,w:40,h:400},{x:300,y:900,w:40,h:400},
      {x:1400,y:300,w:500,h:40},{x:1860,y:300,w:40,h:400},{x:1860,y:900,w:40,h:400},
      {x:800,y:700,w:600,h:40},{x:1050,y:700,w:40,h:300},
      {x:600,y:1200,w:400,h:40},{x:1200,y:1200,w:400,h:40}],
    pillars: [[550,500],[1650,500],[550,1100],[1650,1100],[950,350],[1250,350],[300,1400],[1900,1450]],
    items: [{t:'key',x:250,y:650},{t:'key',x:1050,y:500},{t:'key',x:1950,y:1400},
            {t:'art',x:700,y:950},{t:'art',x:1500,y:750},{t:'art',x:450,y:1450},{t:'art',x:1250,y:250}],
    guards: [[500,550,900,550,1.4],[1100,900,1300,1100,1.4],[700,1250,500,1350,1.3],[1700,700,1700,1000,1.5],[950,850,1150,850,1.6]] },

  { name: 'Уровень 5 — Лунный лес руин', sub: 'Мох, светляки и молчаливые стражи',
    fog: 0x1a2a3a, fogNear: 20, fogFar: 75,
    skyTop: 0x0a0a1e, skyHor: 0x2a3a5a, hemiSky: 0x5a6a9a, hemiGnd: 0x1a2a20,
    groundC1: 0x3a5a3a, groundC2: 0x16261c, wallTint: 0x9ab49a,
    dust: 0x9ad8a8, stars: 1.0, moonI: 0.5,
    walls: [
      {x:500,y:500,w:40,h:400},{x:1650,y:500,w:40,h:400},{x:900,y:300,w:400,h:40},
      {x:900,y:1250,w:400,h:40},{x:300,y:850,w:300,h:40},{x:1600,y:850,w:300,h:40},
      {x:1100,y:600,w:40,h:250},{x:1100,y:900,w:40,h:250}],
    pillars: [[700,400],[1500,400],[700,1100],[1500,1100],[250,600],[1950,600],[250,1200],[1950,1200],[1100,300],[1100,1450]],
    items: [{t:'key',x:250,y:300},{t:'key',x:1950,y:300},{t:'key',x:1000,y:750},
            {t:'art',x:700,y:1100},{t:'art',x:1500,y:600},{t:'art',x:200,y:1400},{t:'art',x:1800,y:1000}],
    guards: [[520,600,520,800,1.4],[1630,600,1630,800,1.4],[1000,350,1200,350,1.5],[1000,1300,1200,1300,1.5],[400,900,600,900,1.4],[1650,900,1850,900,1.4]] },

  { name: 'Уровень 6 — Сердце храма', sub: 'Финал: золото и полчище стражей',
    fog: 0x4a3814, fogNear: 18, fogFar: 70,
    skyTop: 0x1a1206, skyHor: 0x8a6a2a, hemiSky: 0xc8a85a, hemiGnd: 0x3a2a10,
    groundC1: 0x8a6a2e, groundC2: 0x3a2a10, wallTint: 0xe8d09a,
    dust: 0xffe08a, stars: 0.5, moonI: 0.6,
    walls: [
      {x:400,y:400,w:300,h:40},{x:1500,y:400,w:300,h:40},{x:400,y:400,w:40,h:300},
      {x:1760,y:400,w:40,h:300},{x:950,y:800,w:300,h:40},{x:700,y:1100,w:300,h:40},
      {x:1200,y:1100,w:300,h:40},{x:1000,y:300,w:200,h:40},{x:400,y:1300,w:300,h:40},
      {x:1500,y:1300,w:300,h:40}],
    pillars: [[250,700],[1950,700],[250,1100],[1950,1100],[900,650],[1300,650],[900,1000],[1300,1000],[1050,250],[1150,1450]],
    items: [{t:'key',x:250,y:250},{t:'key',x:1950,y:250},{t:'key',x:1050,y:600},
            {t:'art',x:300,y:900},{t:'art',x:1900,y:900},{t:'art',x:1050,y:1450},{t:'art',x:1800,y:1400}],
    guards: [[500,600,900,600,1.6],[1300,600,1700,600,1.6],[500,1000,900,1000,1.5],[1300,1000,1700,1000,1.5],[1050,900,1150,1100,1.7],[300,1400,700,1450,1.5],[1500,1400,1900,1450,1.5]] },
];

// ============================================================
// ЗЕМЛЯ И ВРАТА
// ============================================================
const ground = new THREE.Mesh(new THREE.PlaneGeometry(WORLD.w, WORLD.h), groundMat);
ground.rotation.x = -Math.PI / 2;
ground.position.set(WORLD.w / 2, 0, WORLD.h / 2);
scene.add(ground);

const gate = new THREE.Group();
const leftJamb  = new THREE.Mesh(new THREE.BoxGeometry(1.2, 8, 1.2), gateMat);
const rightJamb = leftJamb.clone();
leftJamb.position.set(-3.2, 4, 0);
rightJamb.position.set(3.2, 4, 0);
const lintel = new THREE.Mesh(new THREE.BoxGeometry(8, 1.4, 1.6), gateMat);
lintel.position.set(0, 8.4, 0);
const doorPivot = new THREE.Group();
doorPivot.position.set(-2.6, 0, 0);
const doorMat = new THREE.MeshStandardMaterial({
  color: 0x6a5220, roughness: 0.6, metalness: 0.2, emissive: 0x000000
});
const door = new THREE.Mesh(new THREE.BoxGeometry(5, 7, 0.35), doorMat);
door.position.set(2.5, 3.5, 0);
doorPivot.add(door);
gate.add(leftJamb, rightJamb, lintel, doorPivot);
gate.traverse(o => { if (o.isMesh) o.castShadow = true; });
scene.add(gate);

// ============================================================
// ПРЕДМЕТЫ
// ============================================================
function makeKeyMesh() {
  const g = new THREE.Group();
  const mat = glowMaterial(0xffd94e);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.15, 10, 22), mat);
  ring.position.y = 0.85;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.1, 8), mat);
  const t1 = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.14), mat);
  t1.position.set(0.2, -0.5, 0);
  const t2 = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.16, 0.14), mat);
  t2.position.set(0.14, -0.3, 0);
  g.add(ring, shaft, t1, t2);
  return g;
}
function makeVaseMesh() {
  const pts = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    pts.push(new THREE.Vector2(
      0.22 + Math.sin(t * Math.PI) * 0.42 + (t > 0.92 ? 0.18 : 0), t * 1.7));
  }
  return new THREE.Mesh(new THREE.LatheGeometry(pts, 16), glowMaterial(0xd88a4a));
}

// ============================================================
// СТРАЖИ-ЖРЕЦЫ: костюм древнего храмового стража
// ============================================================
const boneMat = new THREE.MeshLambertMaterial({ color: 0xd8d2be });
const darkMat = new THREE.MeshLambertMaterial({ color: 0x2e2a20 });
const eyeMat  = new THREE.MeshBasicMaterial({ color: 0xff3311 });
const goldMat = new THREE.MeshStandardMaterial({
  color: 0xd4a94e, metalness: 0.8, roughness: 0.35
});
const nemesMat = new THREE.MeshStandardMaterial({ map: stripeTex, roughness: 0.6 });
const bronzeMat = new THREE.MeshStandardMaterial({
  color: 0x8a6a3a, metalness: 0.7, roughness: 0.4
});

function makeGuard(parent) {
  const g = new THREE.Group();

  // тело
  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.5, 0.45), boneMat);
  pelvis.position.y = 2.0;
  const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 1.1, 6), boneMat);
  spine.position.y = 2.8;
  for (let i = 0; i < 3; i++) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.07, 6, 14), boneMat);
    rib.rotation.x = Math.PI / 2; rib.scale.set(1, 1, 1.15);
    rib.position.y = 2.65 + i * 0.3;
    g.add(rib);
  }

  // КОСТЮМ: юбка-шендет в полоску поверх таза
  const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.62, 0.7, 12), nemesMat);
  skirt.position.y = 1.75;
  g.add(skirt);

  // КОСТЮМ: золотой воротник-ожерелье
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.52, 0.22, 14), goldMat);
  collar.position.y = 3.28;
  g.add(collar);

  // КОСТЮМ: пояс с пряжкой
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.05, 6, 14), goldMat);
  belt.rotation.x = Math.PI / 2;
  belt.position.y = 2.05;
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.06), bronzeMat);
  buckle.position.set(0, 2.05, 0.36);
  g.add(belt, buckle);

  const shoulderL = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), boneMat);
  shoulderL.position.set(-0.55, 3.35, 0);
  const shoulderR = shoulderL.clone(); shoulderR.position.x = 0.55;

  function makeArm(side) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.55, 3.35, 0);
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.9, 6), boneMat);
    upper.position.y = -0.45;
    const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.8, 6), boneMat);
    lower.position.y = -1.25;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.13, 6, 6), boneMat);
    hand.position.y = -1.7;
    // КОСТЮМ: бронзовый наруч на предплечье
    const bracer = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.11, 0.34, 8), bronzeMat);
    bracer.position.y = -1.2;
    arm.add(upper, lower, hand, bracer);
    arm.traverse(o => { if (o.isMesh) o.castShadow = true; });
    return arm;
  }
  const armL = makeArm(-1), armR = makeArm(1);

  // КОСТЮМ: копьё со светящимся навершием — в правой руке
  const staff = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 2.4, 6),
    new THREE.MeshLambertMaterial({ color: 0x4a3220 }));
  shaft.position.y = -0.6;
  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), eyeMat);
  orb.position.y = 0.65;
  const orbFrame = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.03, 6, 12), goldMat);
  orbFrame.position.y = 0.65;
  const tipSpike = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.28, 6), goldMat);
  tipSpike.position.y = 0.92;
  staff.add(shaft, orb, orbFrame, tipSpike);
  staff.position.set(0, -1.65, 0.05);
  armR.add(staff);

  function makeLeg(side) {
    const leg = new THREE.Group();
    leg.position.set(side * 0.25, 2.0, 0);
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 1.0, 6), boneMat);
    thigh.position.y = -0.5;
    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 1.0, 6), boneMat);
    shin.position.y = -1.5;
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.4), boneMat);
    foot.position.set(0, -2.02, 0.1);
    leg.add(thigh, shin, foot);
    leg.traverse(o => { if (o.isMesh) o.castShadow = true; });
    return leg;
  }
  const legL = makeLeg(-1), legR = makeLeg(1);

  // ГОЛОВА: череп + головной убор-немес с полосками
  const skullGrp = new THREE.Group();
  skullGrp.position.y = 3.95;
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), boneMat);
  skull.scale.set(1, 1.1, 1);
  const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.22, 0.36), boneMat);
  jaw.position.set(0, -0.38, 0.05);
  skullGrp.add(skull, jaw);

  const nemes = new THREE.Group();
  const nemesTop = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), nemesMat);
  nemesTop.position.y = 0.06;
  nemesTop.scale.set(1.08, 0.95, 1.08);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.52, 0.14, 14), goldMat);
  band.position.y = 0.24;
  const flapL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.75, 0.42), nemesMat);
  flapL.position.set(-0.5, -0.28, 0);
  const flapR = flapL.clone(); flapR.position.x = 0.5;
  nemes.add(nemesTop, band, flapL, flapR);
  nemes.traverse(o => { if (o.isMesh) o.castShadow = true; });
  skullGrp.add(nemes);

  for (const s of [-1, 1]) {
    const socket = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), darkMat);
    socket.position.set(s * 0.16, 0.02, 0.3);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 6), eyeMat);
    eye.position.set(s * 0.16, 0.02, 0.38);
    skullGrp.add(socket, eye);
  }
  skullGrp.traverse(o => { if (o.isMesh) o.castShadow = true; });

  g.add(pelvis, spine, shoulderL, shoulderR, armL, armR, legL, legR, skullGrp,
        skirt, collar, belt, buckle);
  parent.add(g);
  return { grp: g, armL, armR, legL, legR, skullGrp, jaw, staff, orb };
}

// ============================================================
// ИГРОК: костюм искателя древностей
// ============================================================
const player = { grp: new THREE.Group(), x: 15, z: 15, r: 1.4,
                 speed: 6, runMult: 1.8, hp: 100, step: 0 };
(function buildPlayer() {
  const skin  = new THREE.MeshLambertMaterial({ color: 0xe8c39a });
  const cloth = new THREE.MeshLambertMaterial({ color: 0x7a5c30 });
  const hatM  = new THREE.MeshLambertMaterial({ color: 0x5a4425 });
  const leather = new THREE.MeshLambertMaterial({ color: 0x3e2c1a });

  // ноги: высокие сапоги с манжетами
  function makeLeg(side) {
    const leg = new THREE.Group();
    leg.position.set(side * 0.26, 1.05, 0);
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.6, 8), leather);
    thigh.position.y = -0.3;
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.2, 0.5), hatM);
    boot.position.set(0, -0.68, 0.08);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.12, 8), hatM);
    cuff.position.y = 0.04;
    leg.add(thigh, boot, cuff);
    leg.traverse(o => { if (o.isMesh) o.castShadow = true; });
    return leg;
  }
  player.legL = makeLeg(-1); player.legR = makeLeg(1);

  // плащ с высоким воротником
  const cloak = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.85, 2.2, 12), cloth);
  cloak.position.y = 2.1;
  cloak.castShadow = true;
  const collarC = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.56, 0.4, 12), cloth);
  collarC.position.y = 3.1;
  collarC.castShadow = true;

  // голова + шляпа с золотой лентой
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.48, 14, 12), skin);
  head.position.y = 3.55;
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.12, 14), hatM);
  brim.position.y = 3.9;
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.5, 0.5, 14), hatM);
  crown.position.y = 4.15;
  const hatBand = new THREE.Mesh(new THREE.CylinderGeometry(0.51, 0.51, 0.12, 14), goldMat);
  hatBand.position.y = 4.0;

  // руки с перчатками
  function makeArm(side) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.6, 2.9, 0);
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 1.0, 8), skin);
    upper.position.y = -0.5;
    const glove = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), leather);
    glove.position.y = -1.05;
    arm.add(upper, glove);
    arm.traverse(o => { if (o.isMesh) o.castShadow = true; });
    return arm;
  }
  player.armL = makeArm(-1);
  player.armR = makeArm(1);

  // пояс с пряжкой
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.06, 8, 16), leather);
  belt.rotation.x = Math.PI / 2;
  belt.position.y = 1.6;
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.18, 0.08), goldMat);
  buckle.position.set(0, 1.6, 0.6);

  // плечевые накладки
  const padL = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), leather);
  padL.position.set(-0.6, 3.05, 0);
  const padR = padL.clone(); padR.position.x = 0.6;

  // вещмешок за спиной
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.6, 0.3), leather);
  pack.position.set(0, 2.6, -0.45);
  const packFlap = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.2, 0.32), hatM);
  packFlap.position.set(0, 2.85, -0.45);
  const strapL = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.9, 0.05), hatM);
  strapL.position.set(-0.2, 2.75, -0.28);
  strapL.rotation.x = 0.15;
  const strapR = strapL.clone(); strapR.position.x = 0.2;

  // факел
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.1, 6), darkMat);
  handle.position.set(0.1, -1.15, 0.15);
  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xffa32e }));
  flame.position.set(0.1, -1.8, 0.15);
  const torchLight = new THREE.PointLight(0xff9d2e, 1.6, 26, 2);
  torchLight.position.set(0.1, -1.7, 0.15);
  player.armR.add(handle, flame, torchLight);
  player.flame = flame; player.torchLight = torchLight;

  player.grp.add(player.legL, player.legR, cloak, collarC, head, brim, crown,
                 hatBand, belt, buckle, padL, padR, pack, packFlap,
                 strapL, strapR, player.armL, player.armR);
  scene.add(player.grp);
})();

// ============================================================
// СОСТОЯНИЕ
// ============================================================
const keys = {};
let levelGroup = null;
let walls2D = [], pillars2D = [], items = [], guards = [];
let currentLevel = 0;
let gameKeys = 0, arts = 0, over = false, dead = false, msgTimer = 0;
let transitioning = false;
const clock = new THREE.Clock();

// ============================================================
// ИНТЕРФЕЙС
// ============================================================
function showMsg(text) {
  document.getElementById('msg').textContent = text;
  msgTimer = 3;
}

const pickupEl = document.getElementById('pickup');
let pickupTimer = null;
function showPickup(name) {
  pickupEl.innerHTML = '✨ Вы нашли новый предмет! <span>' + name + '</span>';
  pickupEl.classList.remove('show');
  void pickupEl.offsetWidth;
  pickupEl.classList.add('show');
  clearTimeout(pickupTimer);
  pickupTimer = setTimeout(() => pickupEl.classList.remove('show'), 2200);
}

const levelEl = document.getElementById('level');
function showLevelCard(title, sub, stats, press) {
  levelEl.querySelector('.t').textContent = title;
  levelEl.querySelector('.s').textContent = sub;
  levelEl.querySelector('.stats').textContent = stats || '';
  levelEl.querySelector('.press').textContent = press || '';
  levelEl.classList.remove('show');
  void levelEl.offsetWidth;
  levelEl.classList.add('show');
  setTimeout(() => levelEl.classList.remove('show'), 3200);
}

const fadeEl = document.getElementById('fade');

// ============================================================
// КРАСИВЫЙ ПЕРЕХОД МЕЖДУ УРОВНЯМИ
// ============================================================
function nextLevel() {
  if (transitioning) return;
  transitioning = true;
  over = true;

  const stats = '🗝️ Ключи: 3/3 · 🏺 Амфоры: ' + arts + '/2 · 🔥 Здоровье: '
    + Math.max(0, player.hp);
  const isFinal = currentLevel + 1 >= LEVELS.length;

  showLevelCard(
    'Уровень ' + (currentLevel + 1) + ' пройден!',
    isFinal ? 'Тайна древних руин раскрыта' : 'Врата открыты — впереди новые тайны',
    stats,
    isFinal ? '' : 'Собираемся в путь...'
  );

  setTimeout(() => {
    if (isFinal) { transitioning = false; return; }
    const next = LEVELS[currentLevel + 1];
    fadeEl.style.background = '#' + next.fog.toString(16).padStart(6, '0');
    fadeEl.classList.add('show');
    setTimeout(() => {
      startLevel(currentLevel + 1);
      setTimeout(() => {
        fadeEl.classList.remove('show');
        transitioning = false;
      }, 1500);
    }, 900);
  }, 2200);
}

// ============================================================
// СИСТЕМА УРОВНЕЙ
// ============================================================
function disposeGroup(g) {
  g.traverse(o => { if (o.geometry) o.geometry.dispose(); });
  scene.remove(g);
}

function applyTheme(L) {
  scene.fog.color.set(L.fog);
  scene.fog.near = L.fogNear; scene.fog.far = L.fogFar;
  hemi.color.set(L.hemiSky); hemi.groundColor.set(L.hemiGnd);
  moon.intensity = L.moonI;
  wallMat.color.set(L.wallTint);
  pillarMat.color.set(L.wallTint);
  gateMat.color.set(L.wallTint);
  doorMat.color.set(L.wallTint);
  groundMat.uniforms.uC1.value.set(L.groundC1);
  groundMat.uniforms.uC2.value.set(L.groundC2);
  groundMat.uniforms.uFogColor.value.set(L.fog);
  groundMat.uniforms.uNear.value = L.fogNear;
  groundMat.uniforms.uFar.value = L.fogFar;
  skyMat.uniforms.uTop.value.set(L.skyTop);
  skyMat.uniforms.uHor.value.set(L.skyHor);
  skyMat.uniforms.uFogColor.value.set(L.fog);
  skyMat.uniforms.uStars.value = L.stars;
  dustMat.uniforms.uColor.value.set(L.dust);
}

function startLevel(i) {
  currentLevel = i;
  if (levelGroup) disposeGroup(levelGroup);
  levelGroup = new THREE.Group();
  scene.add(levelGroup);

  const L = LEVELS[i];
  walls2D = BORDER.concat(L.walls);
  pillars2D = L.pillars;
  applyTheme(L);

  for (const w of walls2D) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w.w * S, 4, w.h * S), wallMat);
    mesh.position.set(w.x * S + w.w * S / 2, 2, w.y * S + w.h * S / 2);
    mesh.castShadow = true; mesh.receiveShadow = true;
    levelGroup.add(mesh);
  }
  for (const [px, py] of pillars2D) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.6, 9, 14), pillarMat);
    col.position.set(px * S, 4.5, py * S);
    col.castShadow = true; col.receiveShadow = true;
    levelGroup.add(col);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.8, 5.8), pillarMat);
    cap.position.set(px * S, 9.4, py * S);
    cap.castShadow = true;
    levelGroup.add(cap);
  }
  items = L.items.map(it => {
    const mesh = it.t === 'key' ? makeKeyMesh() : makeVaseMesh();
    mesh.position.set(it.x * S, 1.6, it.y * S);
    levelGroup.add(mesh);
    return { type: it.t, mesh, x: it.x * S, z: it.y * S, got: false };
  });

  guards = L.guards.map(gd => {
    const m = makeGuard(levelGroup);
    return {
      ...m,
      a: { x: gd[0] * S, z: gd[1] * S },
      b: { x: gd[2] * S, z: gd[3] * S },
      x: gd[0] * S, z: gd[1] * S,
      t: Math.random() * 6, sp: gd[4], ph: Math.random() * 6
    };
  });

  gate.position.set(200, 0, 138);
  doorPivot.rotation.y = 0;

  gameKeys = 0; arts = 0; over = false; dead = false;
  player.x = 15; player.z = 15; player.hp = 100; player.step = 0;
  yaw = 0; pitch = 0.45;
  document.getElementById('hp').textContent = '100';
  document.getElementById('keys').textContent = '0';
  document.getElementById('arts').textContent = '0';
  document.getElementById('lvl').textContent = (i + 1);
  showLevelCard(L.name, L.sub, '🗝️ Собери 3 ключа, чтобы открыть врата');
  showMsg('Найди 3 ключа и открой врата храма!');
}

// ============================================================
// МЫШЬ И КЛАВИАТУРА
// ============================================================
let yaw = 0, pitch = 0.45;

let dragging = false, lastX = 0, lastY = 0;

canvasEl.addEventListener('mousedown', e => {
  if (e.button !== 0) return;
  if (dead) startLevel(currentLevel);
  dragging = true;
  lastX = e.clientX; lastY = e.clientY;
});
addEventListener('mouseup', e => {
  if (e.button !== 0) return;
  dragging = false;
});
addEventListener('mousemove', e => {
  if (!dragging) return;
  const dx = e.clientX - lastX, dy = e.clientY - lastY;
  lastX = e.clientX; lastY = e.clientY;
  yaw   -= dx * MOUSE_SENS * 1.6;
  pitch += dy * MOUSE_SENS * 1.6;
  pitch = Math.max(-0.35, Math.min(1.25, pitch));
});

addEventListener('keydown', e => {
  keys[e.code] = true;
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') keys['Shift'] = true;
});
addEventListener('keyup', e => {
  keys[e.code] = false;
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') keys['Shift'] = false;
});

// ============================================================
// СТОЛКНОВЕНИЯ
// ============================================================
function collide(x, z) {
  for (const w of walls2D) {
    const wx = w.x * S, wz = w.y * S;
    if (x > wx - player.r && x < wx + w.w * S + player.r &&
        z > wz - player.r && z < wz + w.h * S + player.r) return true;
  }
  for (const [px, py] of pillars2D)
    if (Math.hypot(x - px * S, z - py * S) < 2.6 + player.r) return true;
  return false;
}

// ============================================================
// ЛОГИКА
// ============================================================
function update(dt) {
  const t = clock.elapsedTime;
  skyMat.uniforms.uTime.value = t;
  dustMat.uniforms.uTime.value = t;
  for (const it of items) it.mesh.children.forEach(c => {
    if (c.material.uniforms) c.material.uniforms.uTime.value = t;
  });

  if (over) {
    if (gameKeys >= 3 && doorPivot.rotation.y > -1.5)
      doorPivot.rotation.y = Math.max(-1.5, doorPivot.rotation.y - dt * 1.2);
    return;
  }

  const running = !!keys['Shift'];
  const speed = player.speed * (running ? player.runMult : 1);
  const fwd = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
  const right = new THREE.Vector3(-Math.cos(yaw), 0, Math.sin(yaw));
  let mx = 0, mz = 0;
  if (keys['KeyW'] || keys['ArrowUp'])    { mx += fwd.x; mz += fwd.z; }
  if (keys['KeyS'] || keys['ArrowDown'])  { mx -= fwd.x; mz -= fwd.z; }
  if (keys['KeyD'] || keys['ArrowRight']) { mx += right.x; mz += right.z; }
  if (keys['KeyA'] || keys['ArrowLeft'])  { mx -= right.x; mz -= right.z; }

  if (mx || mz) {
    const len = Math.hypot(mx, mz); mx /= len; mz /= len;
    player.step += dt * (running ? 16 : 10);
    const nx = player.x + mx * speed * dt;
    const nz = player.z + mz * speed * dt;
    if (!collide(nx, player.z)) player.x = nx;
    if (!collide(player.x, nz)) player.z = nz;
    player.grp.rotation.y = Math.atan2(mx, mz);
    const sw = Math.sin(player.step);
    player.legL.rotation.x =  sw * (running ? 0.95 : 0.7);
    player.legR.rotation.x = -sw * (running ? 0.95 : 0.7);
    player.armL.rotation.x = -sw * (running ? 0.7 : 0.5);
    player.armR.rotation.x =  sw * 0.25;
  } else {
    for (const l of [player.legL, player.legR, player.armL, player.armR])
      l.rotation.x *= 0.85;
  }
  player.x = Math.max(1.5, Math.min(WORLD.w - 1.5, player.x));
  player.z = Math.max(1.5, Math.min(WORLD.h - 1.5, player.z));
  player.grp.position.set(player.x, Math.abs(Math.sin(player.step)) * 0.12, player.z);

  player.torchLight.intensity =
    1.4 + Math.sin(t * 14) * 0.25 + Math.random() * 0.25;
  player.flame.scale.setScalar(0.85 + Math.random() * 0.35);

  for (const it of items) {
    if (it.got) continue;
    it.mesh.rotation.y += dt * 2;
    it.mesh.position.y = 1.6 + Math.sin(t * 3 + it.x) * 0.25;
    if (Math.hypot(player.x - it.x, player.z - it.z) < 2.6) {
      it.got = true;
      levelGroup.remove(it.mesh);
      if (it.type === 'key') { gameKeys++; showPickup('🗝️ Золотой ключ (' + gameKeys + '/3)'); }
      else { arts++; showPickup('🏺 Древняя амфора (' + arts + '/2)'); }
    }
  }

  for (const g of guards) {
    g.t += g.sp * dt / 8;
    const k = (Math.sin(g.t) + 1) / 2;
    const nx = g.a.x + (g.b.x - g.a.x) * k;
    const nz = g.a.z + (g.b.z - g.a.z) * k;
    const dx = nx - g.x, dz = nz - g.z;
    if (Math.abs(dx) + Math.abs(dz) > 0.001)
      g.grp.rotation.y = Math.atan2(dx, dz);
    g.x = nx; g.z = nz;
    g.ph += dt * g.sp * 4;
    const sw = Math.sin(g.ph);
    g.legL.rotation.x =  sw * 0.8;
    g.legR.rotation.x = -sw * 0.8;
    g.armL.rotation.x = -sw * 0.6;
    g.armR.rotation.x =  sw * 0.6;
    g.jaw.position.y = -0.38 + Math.abs(sw) * 0.06;
    const glowPulse = 0.7 + Math.sin(t * 5 + g.ph) * 0.3;
    if (g.orb) g.orb.scale.setScalar(glowPulse);
    g.skullGrp.children.forEach(c => {
      if (c.material === eyeMat) c.scale.setScalar(glowPulse);
    });
    g.grp.position.set(g.x, Math.abs(Math.sin(g.ph)) * 0.12, g.z);

    if (Math.hypot(player.x - g.x, player.z - g.z) < 2.6) {
      player.hp -= 10;
      const ang = Math.atan2(player.z - g.z, player.x - g.x);
      for (let i = 0; i < 20; i++) {
        const px = player.x + Math.cos(ang) * i * 0.5;
        const pz = player.z + Math.sin(ang) * i * 0.5;
        if (!collide(px, pz)) { player.x = px; player.z = pz; }
      }
      showMsg('💀 Страж ударил тебя! Здоровье: ' + Math.max(0, player.hp));
      if (player.hp <= 0) {
        dead = true; over = true;
        showMsg('☠️ Ты пал... Кликни по экрану, чтобы попробовать снова.');
      }
    }
  }

  const gdx = player.x - gate.position.x, gdz = player.z - gate.position.z;
  if (Math.hypot(gdx, gdz) < 6) {
    if (gameKeys >= 3) {
      if (currentLevel < LEVELS.length - 1) {
        nextLevel();
      } else {
        over = true;
        showMsg('👑 Храм покорён! Все 6 уровней пройдены. Ты — легенда руин!');
        showLevelCard('ПОБЕДА!', 'Все 6 уровней пройдены. Обнови страницу для новой игры.');
      }
    } else if (msgTimer <= 0) {
      showMsg('🔒 Врата заперты. Нужно ключей: ' + (3 - gameKeys));
    }
  }
  doorMat.emissive.setHex(gameKeys >= 3 ? 0x6a4a00 : 0x000000);

  document.getElementById('hp').textContent = Math.max(0, player.hp);
  document.getElementById('keys').textContent = gameKeys;
  document.getElementById('arts').textContent = arts;
  if (msgTimer > 0) msgTimer -= dt;
}

// ============================================================
// КАМЕРА И ЦИКЛ
// ============================================================
function followCamera(dt) {
  if (transitioning) yaw += dt * 0.25;
  sky.position.copy(camera.position);
  const dist = 11;
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const cx = player.x - Math.sin(yaw) * cp * dist;
  const cz = player.z - Math.cos(yaw) * cp * dist;
  const cy = 2.5 + sp * dist;
  camera.position.lerp(new THREE.Vector3(cx, cy, cz), 1 - Math.pow(0.001, dt));
  camera.lookAt(player.x, 2.5, player.z);
}

let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  update(dt);
  followCamera(dt);
  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}
startLevel(0);
requestAnimationFrame(loop);
