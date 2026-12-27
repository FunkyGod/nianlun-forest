// Offline exporter. From project root, with @napi-rs/canvas 1.2.1 on NODE_PATH.
// sky.webp is the authored source for the far layer.
const { createCanvas, loadImage, Path2D } = require('@napi-rs/canvas')
const fs = require('node:fs')
const dir = 'public/assets/art/',
  art = {},
  manifest = {}
let seed = 7671,
  c,
  ctx
const rnd = () => (seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296
const rand = (a, b) => a + rnd() * (b - a),
  pick = (a) => a[Math.floor(rnd() * a.length)]
const ink = '#513926',
  pine = '#284b3d',
  gold = '#ffcf65',
  cream = '#fff3c9',
  ivory = '#fffbe7'
function begin(w = 128, h = w) {
  c = createCanvas(w, h)
  ctx = c.getContext('2d')
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.imageSmoothingQuality = 'high'
}
function save(name) {
  const path = name + (name.startsWith('bg/') ? '.webp' : '.png')
  art[name] = c
  fs.mkdirSync(dir + name.split('/')[0], { recursive: true })
  fs.writeFileSync(dir + path, path.endsWith('webp') ? c.toBuffer('image/webp', 88) : c.toBuffer('image/png'))
  register(path, c)
}
function register(path, im) {
  manifest[path] = { w: im.width, h: im.height, bytes: fs.statSync(dir + path).size }
}
function group(x, y, s, angle, fn, sy = s) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.scale(s, sy)
  fn()
  ctx.restore()
}
function grad(y, h, ...colors) {
  const g = ctx.createLinearGradient(0, y, 0, y + h)
  colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v))
  return g
}
function paint(p, f, l, w = 3) {
  if (f) {
    ctx.fillStyle = f
    ctx.fill(p)
  }
  if (l) {
    ctx.strokeStyle = l
    ctx.lineWidth = w
    ctx.stroke(p)
  }
}
function line(d, l, w = 3) {
  paint(new Path2D(d), null, l, w)
}
function shape(d, ...a) {
  paint(new Path2D(d), ...a)
}
function box(x, y, w, h, r, ...a) {
  const p = new Path2D()
  p.roundRect(x, y, w, h, r)
  paint(p, ...a)
}
function oval(x, y, w, h, f, l, width, angle = 0) {
  const p = new Path2D()
  p.ellipse(x, y, w, h, angle, 0, Math.PI * 2)
  paint(p, f, l, width)
}
function dot(x, y, r, ...a) {
  oval(x, y, r, r, ...a)
}
function sprite(name, x, y, w, h = w, alpha = 1) {
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.drawImage(art[name], x, y, w, h)
  ctx.restore()
}
// Leaf starts at stem and points up
function leaf(x, y, s, angle, light = '#bddb6c', dark = '#6fa74c', rim = pine) {
  group(x, y, s, angle, () => {
    shape('M0 0Q-39 -10 -4 -57Q33 -24 0 0Z', light, rim, 3)
    shape('M0 -2Q-14 -24 -4 -55Q29 -21 0 -2Z', dark)
    line('M0 3Q-8 -22 -4 -42', rim || light, 2.6)
  })
}
function flower(x, y, s, angle = 0, petal = '#fff0e4') {
  group(x, y, s, angle, () => {
    for (let i = 0; i < 5; i++)
      group(0, 0, 1, i * 1.2566, () => {
        shape('M0 0 C-14 -6 -9 -24 -1 -17 C6 -25 14 -7 0 0', petal, '#d37a5e', 1.1)
        line('M0 -2L-1 -9', '#ed9a87', 1.8)
      })
    dot(0, 0, 4.7, gold, '#c8773a', 1)
  })
}
function star(x, y, s, color = cream) {
  group(x, y, s, 0, () => shape('M0 -22Q2 -2 16 0Q2 2 0 22Q-2 2 -16 0Q-2 -2 0 -22', color))
}
function tint(hex, a) {
  return (
    '#' +
    hex
      .slice(1)
      .match(/../g)
      .map((pair) =>
        Math.max(0, Math.min(255, parseInt(pair, 16) + a))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  )
}
function luminance(hex) {
  const rgb = hex
    .slice(1)
    .match(/../g)
    .map((v) => parseInt(v, 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722
}
const palette = {}
function tiles() {
  const colors = [
    'F5F1DC 26301F',
    'E3EFC7 26301F',
    'C8E6A6 1F2A18',
    'A6D68F 1A2614',
    'F4D98F 33270F',
    'EDB866 33240D',
    'E09A52 2A1C0A',
    'B5523A FFF7E2',
    'A65468 FFF7E2',
    '7A4E86 FFF7E2',
    'F2DE9A 3A2A10',
    '2F4A44 FFF7E2',
  ]
  colors.forEach((pair, i) => {
    const val = 2 ** (i + 1),
      [fill, text] = pair.split(' ').map((s) => '#' + s)
    const dark = text === '#FFF7E2',
      stroke = { 256: '#3A1F12', 512: '#33151F', 1024: '#2A1833', 4096: '#16231F' }[val] || null
    let ratio = (luminance(fill) + 0.05) / (luminance(text) + 0.05)
    ratio = +Math.max(ratio, 1 / ratio).toFixed(2)
    if (ratio < 4.5) throw Error(val + ' contrast ' + ratio)
    palette[val] = { fill, text, stroke, ratio }
    begin(160)
    box(3, 5, 154, 154, 25, '#202c21')
    box(4, 4, 152, 151, 23, tint(fill, -68))
    box(
      4,
      3,
      152,
      146,
      23,
      grad(
        3,
        145,
        i === 10 ? '#fff4bc' : tint(fill, 32),
        tint(fill, -22),
        i === 10 ? '#e3942e' : tint(fill, -42),
      ),
    )
    box(9, 9, 142, 134, 18, fill, i === 10 ? '#f5ab30' : tint(fill, -27), 2)
    line('M17 9Q20 6 31 6H105M114 6H130Q151 5 152 26', dark ? '#ffebc591' : ivory, 3)
    line('M14 147Q35 152 72 149T145 146M28 146Q55 149 87 146', tint(fill, -58), 1.8)
    group(27, 26, 0.66, 0, () => mark(i, dark ? cream : tint(text, 42)))
    if (val === 2048) {
      star(136, 27, 0.67, '#b97322')
      star(24, 126, 0.45, '#b97322')
    }
    const data = ctx.getImageData(17, 48, 126, 61).data
    for (let k = 0; k < data.length; k += 4)
      if (
        data[k + 3] !== 255 ||
        [0, 1, 2].some((j) => data[k + j] !== parseInt(fill.slice(1 + 2 * j, 3 + 2 * j), 16))
      )
        throw Error('plate ' + val)
    save('tiles/' + val)
    if (i >= 6 && i <= 10) {
      begin()
      dot(64, 67, 56, '#604630')
      dot(64, 63, 55, grad(10, 100, ivory, gold, '#ce7337'), ink, 3)
      dot(64, 63, 45, fill, ink, 3)
      group(64, 63, 1.68, 0, () => mark(i, text))
      star(101, 25, 0.65)
      star(22, 91, 0.42)
      save('icons/' + val)
    }
  })
  fs.writeFileSync(dir + 'palette.json', JSON.stringify(palette, null, 2) + '\n')
}
function mark(i, col) {
  const stroke = (d, w = 5) => line(d, col, w)
  const glyph = (d) => shape(d, col)
  switch (i) {
    case 0:
      glyph('M0 -18 Q33 17 0 19 Q-28 17 0 -18')
      break
    case 1:
      glyph('M-11 11Q-23 -15 17 -16Q17 19 -9 12L6 -7Z')
      break
    case 2:
      glyph('M0 6Q-19 9 -20 -12Q0 -13 0 3Q0 -17 21 -18Q17 6 0 6')
      stroke('M0 3V18')
      break
    case 3:
      glyph('M0 -21L15 0H9L20 13H-20L-9 0H-15Z')
      stroke('M0 9V19')
      break
    case 4:
      dot(0, -6, 13, col)
      dot(-10, 0, 10, col)
      dot(10, 0, 10, col)
      stroke('M0 5V19', 7)
      break
    case 5:
      glyph('M0 18Q-29 2 -2 -21Q26 -4 5 17L0 -8Z')
      break
    case 6:
      dot(0, 6, 14, col)
      glyph('M0 -7Q-3 -21 17 -21Q13 -5 0 -7')
      stroke('M-1 -6L-8 -15')
      break
    case 7:
      glyph('M0 -22L6 -8L17 -15L14 -3L22 -2L12 12H3L0 22L-3 12H-12L-22 -2L-14 -3L-17 -15L-6 -8Z')
      break
    case 8:
      dot(0, 0, 17, null, col, 5)
      dot(0, 0, 7, null, col, 5)
      break
    case 9:
      star(-3, 0, 1.1, col)
      star(14, -14, 0.41, col)
      break
    case 10:
      for (let j = 0; j < 5; j++) group(0, 0, 1, j * 1.257, () => oval(0, -13, 6, 8, col))
      dot(0, 0, 3, col)
      break
    default:
      stroke('M0 18V-16M-14 -10L0 5L14 -10M-12 18H12')
      dot(0, -15, 6, col)
      dot(-14, -8, 6, col)
      dot(14, -8, 6, col)
  }
}
tiles()
function actors() {
  for (const state of ['idle', 'cheer', 'sleep']) {
    begin(256)
    const up = state === 'cheer',
      sleep = state === 'sleep'
    oval(125, 234, 85, 13, '#1e30284f')
    for (const x of [80, 158]) oval(x, 223, 23, 15, '#aa6837', ink, 5, x === 80 ? -0.42 : 0.42)
    line('M175 205Q225 229 225 172', ink, 10)
    line('M175 205Q225 229 225 172', '#e39743', 5)
    leaf(220, 193, 0.92, 0.53, '#dcdd5f', '#8eaa44', ink)
    group(116, sleep ? 165 : 156, 1, sleep ? -0.16 : 0, () => {
      leaf(0, -68, up ? 1.34 : 1.77, sleep ? -1.43 : up ? -0.41 : -0.89, '#dcdf66', '#87b041', ink)
      leaf(0, -68, up ? 1.56 : 1.99, sleep ? 1.13 : up ? 0.54 : 0.87, '#c4e678', '#72aa52', ink)
      shape(
        'M-86 11C-88 -38 -45 -70 -8 -89Q0 -94 12 -86C62 -62 94 -15 84 32C76 82 -38 96 -74 51Q-85 37 -86 11Z',
        grad(-77, 140, ivory, '#ffe195', '#de8e43'),
        ink,
        6,
      )
      shape(
        'M-73 14C-74 -22 -52 -54 -23 -47Q-6 -41 8 -47C60 -63 83 35 38 51C-22 78 -76 49 -73 14',
        grad(-48, 109, ivory, '#fff2c2'),
      )
      line('M-53 -42Q-37 -60 -18 -65', ivory, 6)
      for (const x of [-42, 24]) {
        if (sleep || up) group(x, 2, 1, 0, () => line(up ? 'M-11 0Q-1 -19 11 0' : 'M-12 0Q-1 14 11 0', ink, 6))
        else {
          oval(x, 0, 8, 13, '#43291c')
          dot(x - 2, -5, 3, ivory)
        }
        oval(x + (x < 0 ? -9 : 10), 19, 13, 7, '#fcad7f')
        dot(x + (x < 0 ? -11 : 9), 17, 2.7, cream)
      }
      if (up) shape('M-20 12Q-8 17 4 12Q0 45 -15 29Z', '#bb583c', ink, 4)
      else if (sleep) oval(-9, 19, 5, 7, '#ac5735')
      else line('M-18 14Q-10 25 0 14', ink, 4)
      for (const side of [-1, 1]) {
        if (up && side === 1) {
          line('M82 16L100 -36', ink, 6)
          leaf(99, -33, 1.16, 0.31, '#c0e681', '#6cb977', ink)
        }
        oval(side * (up ? 86 : 62), up ? 13 : 45, 14, 21, '#f9ca76', ink, 4, side * (up ? 0.62 : -0.85))
      }
    })
    if (up) {
      star(38, 65, 1.2, gold)
      star(16, 92, 0.61, ivory)
    }
    if (sleep) {
      dot(197, 126, 17, '#daf4ffad', '#74b2ba', 3)
      dot(192, 120, 5, ivory)
    }
    save('actors/sprout-' + state)
  }
  begin(256)
  shape('M159 152Q213 107 243 112L213 144L244 146Q228 170 182 176', pine, ink, 5)
  shape(
    'M35 135Q32 75 76 52C89 33 117 22 138 24L121 46L156 40L142 60Q198 91 192 169C163 216 29 201 35 135',
    grad(45, 132, '#8ed0b8', '#30646b'),
    ink,
    6,
  )
  shape('M41 129Q53 73 91 89Q116 106 112 131L157 181Q45 212 41 129', cream)
  shape('M36 113L8 128L39 136Z', gold, ink, 5)
  oval(72, 115, 9, 12, ink)
  dot(69, 110, 3, ivory)
  oval(84, 136, 12, 6, '#ed9765')
  shape('M115 129Q128 99 181 102Q170 117 142 122Q175 122 179 118Q144 174 115 129', '#a9dcd3', pine, 4)
  line('M125 137L149 125', pine)
  line('M67 172Q101 193 144 177', '#ba5d36', 11)
  group(98, 207, 0.5, 0.23, bell)
  save('actors/bird')
  begin()
  shape(
    'M14 78Q12 51 54 33C84 26 119 60 111 92Q97 125 53 118Q12 112 14 78',
    grad(37, 80, '#fff1aa', '#da8541', '#a05632'),
    ink,
    5,
  )
  line('M31 71Q37 49 59 48', cream, 6)
  line('M60 101Q75 111 95 93M78 101Q110 84 89 62', '#863e21', 4)
  leaf(57, 40, 0.77, 1.02)
  leaf(55, 40, 0.66, -0.84)
  save('fx/seed')
  begin()
  line('M60 115Q53 76 70 57', cream, 20)
  line('M60 115Q53 76 70 57', pine, 10)
  leaf(59, 78, 1.11, -0.89, cream, '#84b441', ivory)
  leaf(63, 68, 1.3, 0.74, '#ddeb64', '#75b948', ivory)
  save('fx/bud')
  begin()
  leaf(29, 111, 2, 0.7, '#d3e872', '#73ab53', '#477839')
  save('fx/leaf')
  begin()
  shape(
    'M20 112Q-1 31 72 12L77 34L103 20C124 70 87 114 20 112',
    grad(12, 102, '#fff5e8', '#ffabab', '#e66a67'),
    '#e18170',
    3,
  )
  line('M30 103Q51 92 72 49', '#ffded3', 6)
  save('fx/petal')
  begin()
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 63)
  ;[ivory, '#ffdb6b8f', '#ffd97200'].forEach((v, i) => g.addColorStop(i / 2, v))
  dot(64, 64, 63, g)
  star(64, 64, 1.85)
  save('fx/dust')
}
function bell() {
  line('M0 -57V51', ink, 8)
  dot(0, 41, 13, gold, ink, 5)
  shape('M-50 23Q-35 12 -33 -8C-29 -62 29 -62 33 -8Q35 12 50 23Z', grad(-35, 63, cream, '#ec9c38'), ink, 6)
  line('M-37 10Q0 4 37 10M-21 -7L-17 -17', '#ad5d2c', 5)
}
actors()
function board() {
  for (let b = 0; b < 2; b++) {
    begin()
    box(0, 0, 128, 128, 0, b ? '#2F4236' : '#33473A', '#3C5243', 3)
    save('board/cell-' + (b ? 'b' : 'a'))
  }
  begin(768, 1152)
  for (let y = 0; y < 9; y++)
    for (let x = 0; x < 6; x++) sprite('board/cell-' + ((x + y) % 2 ? 'b' : 'a'), x * 128, y * 128, 128)
  save('board/base')
  begin(832, 1216)
  box(6, 8, 820, 1203, 41, '#493222', '#2c3524', 7)
  box(12, 9, 808, 1191, 29, grad(0, 1200, '#d8995f', '#a1693e', '#784931'), cream, 3)
  box(26, 26, 780, 1164, 12, '#362c20')
  for (let i = 0; i < 95; i++) {
    const x = pick([18, 813]) + rand(-4, 4),
      y = rand(40, 1120)
    line(`M${x} ${y} q${rand(-7, 7)} 36 0 53`, pick(['#57332488', '#ffdda75e']), rand(1, 3))
  }
  ctx.clearRect(32, 32, 768, 1152)
  for (const x of [28, 804])
    for (const y of [30, 1184]) {
      group(x, y, 0.87, x < 40 ? 0 : Math.PI, () => {
        dot(0, 0, 28, '#d69d5b', ink, 5)
        for (let r = 5; r < 26; r += 8) oval(0, -1, r, r * 0.88, null, '#935131', 2.8)
      })
    }
  for (const [x, y, side] of [
    [16, 32, 1],
    [816, 1190, -1],
    [16, 1188, -1],
    [816, 30, 1],
    [16, 670, 1],
    [816, 327, 1],
  ]) {
    for (let j = 0; j < 48; j++)
      dot(
        x + rand(-6, 6),
        y + side * rand(0, 135),
        rand(3, 9),
        pick(['#456b35', '#68853f', '#abac53', '#729438']),
      )
    for (let j = 0; j < 7; j++) leaf(x, y + side * rand(0, 110), rand(0.32, 0.51), 3.15 + rand(-0.26, 0.26))
    flower(x, y + side * 45, 0.57)
  }
  ctx.clearRect(32, 32, 768, 1152)
  save('board/frame')
}
board()
function hud() {
  begin(768, 144)
  for (const x of [64, 704]) {
    line('M' + x + ' -2v65', ink, 18)
    line('M' + x + ' -2v65', '#c59356', 10)
  }
  box(6, 23, 756, 116, 30, '#915735', ink, 7)
  box(6, 18, 756, 112, 26, '#ecbc7b', ink, 6)
  box(17, 27, 734, 93, 19, grad(28, 90, ivory, '#f9e4b5'), '#ffdb8b', 4)
  line('M46 25H721', ivory, 5)
  for (const x of [64, 704]) {
    dot(x, 48, 12, '#7e4c2b', ink, 4)
    line('M' + x + ' 0v46', ink, 17)
    line('M' + x + ' 0v46', '#c89452', 9)
    for (let y = 7; y < 45; y += 10) line('M' + (x - 5) + ' ' + y + 'l10 -4', '#906036', 2)
  }
  leaf(47, 110, 0.95, 0.67)
  leaf(44, 110, 0.7, -0.42)
  flower(713, 96, 0.93)
  leaf(719, 91, 0.72, 0.57)
  save('hud/score')
  for (const hold of [true, false]) {
    const w = hold ? 256 : 576
    begin(w, 192)
    const bg = hold ? '#80a358' : '#d79d5c',
      rim = hold ? pine : ink
    box(8, 22, w - 16, 163, 49, bg, rim, 7)
    box(19, 31, w - 38, 139, 40, hold ? '#bacf7c' : '#f7d491', rim, 4)
    for (let i = 0; i < (hold ? 1 : 3); i++) {
      const x = hold ? 38 : 20 + 182 * i
      box(x, 41, hold ? 180 : 171, 115, 24, hold ? '#46684e' : '#745638', cream, 5)
    }
    if (hold) {
      leaf(39, 66, 1, -0.48, '#d4e272', '#8cac4c')
      leaf(36, 57, 1.05, 0.9)
      line('M21 135Q50 164 95 166', pine, 5)
      for (let i = 0; i < 3; i++) line('M' + (42 + i * 16) + ' ' + (151 + i * 5) + 'l-7 10', ivory, 3)
    } else {
      line('M22 38Q270 24 553 38', '#906238', 10)
      ctx.setLineDash([8, 12])
      line('M24 37Q270 23 551 37M49 166H528', cream, 4)
      ctx.setLineDash([])
      sprite('fx/seed', 508, 8, 64)
    }
    save(hold ? 'hud/hold' : 'hud/next')
  }
  begin(160)
  line('M80 68L80 146', ink, 15)
  line('M78 70L78 145', '#d58a4f', 7)
  for (let i = 0; i < 4; i++)
    group(80, 70, 1, (i * Math.PI) / 2, () => {
      shape('M0 0L-49 -46Q-16 -67 16 -60Z', ['#ffbe5f', '#8fcaaf', '#fc9768', '#c3d96e'][i], ink, 5)
      shape('M0 0L-49 -46L-10 -32Z', '#663d2c58')
      line('M-32 -49Q-9 -56 6 -55', cream, 3)
    })
  dot(80, 70, 13, cream, ink, 5)
  save('hud/wind')
  begin(160)
  group(81, 82, 1.19, 0, bell)
  save('hud/bell')
  begin(160)
  dot(80, 85, 70, '#ac683f', ink, 5)
  dot(80, 76, 68, '#eab066', ink, 5)
  dot(80, 76, 59, grad(18, 115, ivory, '#f6d292'), cream, 4)
  for (const x of [49, 91]) box(x, 42, 21, 68, 8, ink)
  save('hud/pause')
  for (const danger of [false, true]) {
    begin(768, 56)
    const col = danger ? '#ffdb87' : '#edf7e8',
      edge = danger ? '#c87736' : '#8aaea3'
    if (danger) box(0, 0, 768, 56, 0, grad(0, 56, '#ffc96300', '#ffbd608c', '#ffc96300'))
    for (const side of [1, -1])
      group(
        side === 1 ? 0 : 768,
        0,
        side,
        0,
        () => {
          const d = 'M0 37Q11 27 32 29Q48 5 71 21Q105 -10 136 26Q182 16 179 37L222 38Q234 38 236 43H0Z'
          group(
            0,
            danger ? 2 : 13,
            1,
            0,
            () => {
              shape(d, col, edge, 3)
              line('M75 34C103 35 117 35 111 23Q104 12 96 27M35 36H62', edge, 3)
            },
            danger ? 1 : 0.69,
          )
        },
        1,
      )
    ctx.setLineDash(danger ? [27, 12] : [12, 13])
    line('M234 38H534', col, danger ? 6 : 3)
    ctx.setLineDash([])
    if (danger) for (let x = 294; x <= 475; x += 90) line('M' + x + ' 10l10 9 10 -9', cream, 6)
    save(danger ? 'hud/danger' : 'hud/cloud')
  }
  const controls = {
    left: 'M88 34L49 70L88 105M49 70H117',
    right: 'M72 34L111 70L72 105M111 70H43',
    rotate: 'M104 98A36 36 0 1 1 114 61L91 46M114 61L122 34',
    soft: 'M46 68L80 100L114 68M80 100V32',
    hard: 'M46 42L80 69L114 42M46 78L80 105L114 78',
    hold: 'M43 87L80 53L117 87M80 53V111M46 30H114',
  }
  for (const [key, d] of Object.entries(controls)) {
    begin(160)
    box(8, 13, 144, 141, 36, '#a46435', ink, 6)
    box(8, 7, 144, 131, 36, '#ebbb73', ink, 6)
    box(17, 16, 126, 112, 27, grad(16, 116, ivory, '#f5d798'), cream, 4)
    line(d, ink, 14)
    save('hud/key-' + key)
  }
  for (const icon of ['volume', 'mute', 'settings']) {
    begin()
    if (icon === 'settings') {
      for (let i = 0; i < 8; i++) group(64, 64, 1, (i * Math.PI) / 4, () => box(-10, -55, 20, 24, 5, pine))
      dot(64, 64, 35, null, pine, 19)
    } else {
      shape('M14 46H34L62 21V107L34 82H14Z', pine, pine, 7)
      if (icon === 'mute') line('M82 49L112 79M112 49L82 79', pine, 11)
      else line('M82 44Q99 63 82 84M98 30Q128 63 98 98', pine, 9)
    }
    save('icons/' + icon)
  }
}
hud()
// Dappled foliage, drawn from shadow to sunlit tips.
const green = ['#335447', '#456549', '#5f8045', '#85a54d', '#acca63', '#d9de81']
function crown(x, y, r, colors = green, n = 250) {
  group(x, y, r / 100, rand(-0.3, 0.3), () => {
    for (let j = 0; j < 6; j++) {
      let radius = 96 - 9 * j,
        cy = 16 - j * 11
      for (let k = 0; k < n / 6; k++) {
        const d = Math.sqrt(rnd()) * radius,
          a = rand(-3.14, 3.14),
          w = rand(7, 25) - j
        oval(
          d * Math.cos(a) - j * 6,
          d * 0.65 * Math.sin(a) + cy,
          w,
          w * rand(0.35, 0.9),
          tint(colors[j], Math.floor(rand(-8, 9))) + 'de',
          null,
          0,
          rand(-1, 1),
        )
      }
    }
  })
}
function wash() {
  const old = seed
  seed = 8260
  ctx.save()
  ctx.globalCompositeOperation = 'source-atop'
  const g = ctx.createLinearGradient(250, 0, 600, 760)
  g.addColorStop(0, '#fff5ce33')
  g.addColorStop(0.24, '#ffffcd13')
  g.addColorStop(0.75, '#003f450d')
  g.addColorStop(1, '#29354309')
  box(0, 0, c.width, c.height, 0, g)
  for (let j = 0; j < 9000; j++) {
    const x = rand(0, c.width),
      y = rand(0, c.height),
      w = rand(1, 10)
    oval(
      x,
      y,
      w,
      w * 0.43,
      pick(['#fffce521', '#e2f07123', '#083f4412', '#5e6d2421']),
      null,
      0,
      rand(-1.5, 1.5),
    )
  }
  ctx.restore()
  seed = old
}
function environment() {
  seed = 381
  begin(864, 1536)
  for (const side of [1, -1])
    group(
      side === 1 ? 0 : 864,
      0,
      side,
      0,
      () => {
        for (let row = 0; row < 3; row++) {
          let y = 560 + 230 * row
          for (let j = 0; j < 14; j++) {
            const x = j * 41,
              h = y + x * 0.62 + rand(-55, 38)
            line(`M${x} ${h}v500`, '#4b6448', 22)
            crown(
              x,
              h,
              rand(90, 140),
              row ? green : ['#496b59', '#568575', '#68977d', '#79a478', '#a5bf86', '#ccda99'],
            )
          }
        }
        shape(
          'M0 390Q97 611 67 893T101 1237Q164 1386 521 1447L520 1536H0Z',
          grad(640, 890, '#5a684c', '#343f2c', '#253931'),
        )
        for (let j = 0; j < 14; j++) {
          const y = rand(402, 1298)
          crown(rand(-100, 6), y, rand(95, 170))
        }
        for (let i = 0; i < 22; i++) {
          const x = rand(-80, 450),
            y = rand(1378, 1548),
            w = rand(37, 128)
          oval(x, y, w, w * 0.65, grad(y - w * 0.65, w, '#87905d', '#405d49', '#304639'))
          crown(x - w * 0.1, y - w * 0.46, w * 0.6, green, 100)
        }
        for (let j = 0; j < 6; j++)
          group(5, rand(1090, 1290), rand(0.68, 1.2), rand(0.01, 0.55), () => {
            shape(
              'M-15 -83Q77 37 256 29T490 103Q400 51 235 79T-18 57Z',
              grad(0, 80, '#8d7146', '#584b37', '#29392f'),
            )
            for (let k = 0; k < 5; k++)
              line(`M0 ${rand(-30, 42)}Q80 68 224 ${rand(35, 70)}T378 53`, '#b89c6559', rand(2, 7))
            crown(55, 5, 64)
          })
      },
      1,
    )
  wash()
  save('bg/forest')
  begin(864, 1536)
  for (let i = 0; i < 1750; i++) {
    const x = rand(-10, 876),
      y = rand(1495, 1576) - Math.pow(Math.abs(x - 432) / 432, 7) * rand(14, 260)
    const h = rand(12, 81),
      w = rand(-26, 41)
    shape(
      `M${x} ${y}q0 -19 ${w} -${h}q${5 - w} ${h / 2} ${6 - w} ${h}Z`,
      pick(['#829947', '#465f39', '#264931', '#a8b653', '#436732', '#abc759']),
    )
    if (i % 7 === 0) flower(x + w, y - h, rand(0.25, 0.67), rand(0, 3), pick([cream, ivory, '#fca687']))
  }
  for (let i = 0; i < 45; i++) {
    let x = pick([rand(0, 72), rand(792, 864)]),
      y = rand(309, 1445)
    const s = rand(12, 55)
    sprite('fx/dust', x - s / 2, y - s / 2, s, s, rand(0.4, 0.94))
  }
  save('bg/grass')
}
function tree(stage) {
  begin(864, 768)
  ctx.translate(0, 24)
  ctx.scale(1, 0.93)
  seed = 742
  // Sparse branches remain in registration across growth stages.
  const base = stage === 0 ? '#4e6255' : '#62533e'
  function branch(x, y, a, r, len, depth) {
    const bend = a + Math.sin(x * y) * 0.42
    const midx = x + Math.sin(bend) * len * 0.56,
      midy = y - Math.cos(bend) * len * 0.56
    const endX = x + Math.sin(a) * len,
      endY = y - Math.cos(a) * len
    const path = `M${x} ${y}Q${midx} ${midy} ${endX} ${endY}`
    line(path, base, r)
    if (stage && r > 15)
      shape(
        `M${x - r * 0.49} ${y}Q${midx - r * 0.65} ${midy} ${endX} ${endY}Q${midx + r * 0.38} ${midy} ${x + r * 0.54} ${y}`,
        base,
      )
    if (stage > 0) {
      line(path, '#a0885666', r * 0.54)
      line(path, '#ac9b5e88', r * 0.21)
      if (r > 16)
        for (let k = 0; k < 14; k++)
          oval(
            midx + Math.sin(k * 9) * 13,
            midy - k * 0.35,
            3 + (k % 6),
            2 + (k % 5),
            k % 2 ? '#849446b9' : '#afae4e99',
          )
    }
    if (depth > 0) {
      branch(endX, endY, a + rand(-0.62, -0.21), r * 0.62, len * 0.71, depth - 1)
      branch(endX, endY, a + rand(0.31, 0.72), r * 0.69, len * 0.75, depth - 1)
    } else if (stage) {
      const saveSeed = seed
      for (let i = 0; i < 3; i++) leaf(endX, endY, 0.4, a - 1 + i, '#b6c362', '#809547', null)
      seed = saveSeed
    }
  }
  const limbs = [
    [418, 412, -1.2, 40, 115],
    [449, 379, 0.97, 53, 128],
    [424, 350, -0.71, 53, 122],
    [416, 285, 0.33, 35, 86],
    [401, 314, -0.07, 32, 88],
    [459, 462, 1.42, 30, 91],
    [394, 464, -1.38, 33, 100],
  ]
  for (const [i, limb] of limbs.entries()) {
    seed = 742 + i * 31
    branch(...limb, stage === 0 ? 2 : 4)
  }
  const trunk =
    'M80 708 Q357 651 351 558 C350 451 430 417 343 289Q402 323 417 368Q410 332 388 251Q409 262 438 331L480 292Q489 342 479 388Q492 413 539 385 C436 497 477 508 508 577Q533 640 760 707Q628 711 537 662Q506 661 595 748Q430 699 409 637Q352 691 216 733L299 668Q194 716 80 708'
  shape(trunk, stage ? grad(300, 409, '#746046', '#574333', '#514b33') : base)
  if (stage) {
    shape('M212 700Q380 610 371 526T386 414Q431 502 403 556 Q408 632 212 700', '#987a4b')
    for (let i = 0; i < 43; i++) {
      const x = rand(371, 485),
        y = rand(446, 596)
      line(
        `M${x} ${y}q${rand(-30, 26)} 41 ${rand(-12, 12)} 85`,
        pick(['#3f322967', '#c09a6144', '#9a994c59']),
        rand(2, 9),
      )
    }
    oval(416, 529, 32, 52, '#514330', '#a78a59', 7, -0.13)
    oval(417, 530, 22, 40, '#342e23', '#735b38', 5, -0.13)
    oval(418, 533, 11, 24, stage === 4 ? '#fbe097' : '#24342d', null, 0, -0.13)
  }
  if (stage) {
    ctx.save()
    ctx.clip(new Path2D(trunk))
    line('M371 342Q428 397 419 433T418 484M461 345Q440 401 456 459T513 658', '#42352799', 14)
    line('M464 355Q427 423 449 464T484 592Q523 670 582 690M340 686Q399 636 416 580', '#d8b37670', 6)
    for (let j = 0; j < 150; j++) {
      const x = rand(355, 480),
        y = rand(315, 642)
      oval(x, y, rand(3, 10), rand(3, 8), pick(['#ffedbc28', '#b1b64573', '#4a67254d', '#87663d54']))
    }
    ctx.restore()
    if (stage === 4) {
      const light = ctx.createRadialGradient(418, 529, 4, 418, 529, 90)
      light.addColorStop(0, '#fffddaee')
      light.addColorStop(0.36, '#ffc85788')
      light.addColorStop(1, '#f5a54400')
      dot(418, 529, 89, light)
    }
  }
  for (let j = 0; j < 12; j++) crown(rand(205, 692), rand(661, 713), rand(34, 89), green, 110)
  if (stage >= 2) {
    seed = 450
    const blooms = []
    for (const [x, y, r] of [
      [655, 336, 112],
      [201, 345, 132],
      [263, 223, 139],
      [545, 190, 135],
      [413, 140, 130],
      [385, 227, 123],
      [585, 261, 111],
      [316, 315, 80],
      [492, 316, 77],
      [116, 301, 69],
      [707, 280, 82],
    ]) {
      crown(x, y, r, green, 470)
      for (let j = 0; j < 30; j++) {
        const a = rand(0, 6.28),
          d = rand(0.17, 0.92) * r
        blooms.push([x + d * Math.cos(a), y + d * 0.62 * Math.sin(a) - 20])
      }
    }
    if (stage >= 3)
      for (const [x, y] of blooms) {
        if (stage === 3) {
          oval(x, y, 4, 7, '#f3b091', '#af684b', 1, 0.3)
          dot(x - 1, y - 3, 2, ivory)
        } else flower(x, y, rand(0.32, 0.91), rand(0, 3), pick(['#ffe4cf', '#fff9ec', '#ffb7aa']))
      }
  }
  wash()
  save('bg/tree-' + [0, 32, 128, 512, 2048][stage])
}
environment()
for (let i = 0; i <= 4; i++) tree(i)
function label(
  value,
  x,
  y,
  size,
  col = ink,
  font = 'Microsoft YaHei',
  stroke = null,
  weight = 700,
  maxWidth = 999,
) {
  ctx.save()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = weight + ' ' + size + 'px ' + (font.includes(',') ? font : '"' + font + '"')
  let t = String(value),
    m = ctx.measureText(t)
  if (m.width > maxWidth) throw Error('Label overflow ' + t + ': ' + m.width + ' > ' + maxWidth)
  const center = y + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2
  if (stroke) {
    ctx.strokeStyle = stroke
    ctx.lineWidth = 2
    ctx.strokeText(t, x, center)
  }
  ctx.fillStyle = col
  ctx.fillText(t, x, center)
  ctx.restore()
}
function tile(n, x, y, w) {
  sprite('tiles/' + n, x, y, w)
  const { text, stroke } = palette[n]
  const size = w * [0, 0.46, 0.46, 0.38, 0.3, 0.24][String(n).length]
  label(
    n,
    x + w * 0.5,
    y + w * 0.51,
    Math.max(14, Math.round(size * 10) / 10),
    text,
    '"Nunito","Baloo 2","Arial Rounded MT Bold","PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,sans-serif',
    stroke,
    800,
    w * 0.82,
  )
}
function writePreview(name, im = c) {
  fs.writeFileSync('docs/' + name + '.png', im.toBuffer('image/png'))
}
function landscape(stage) {
  sprite('bg/sky', 0, 0, 864, 1536)
  sprite('bg/forest', 0, 0, 864, 1536)
  sprite('bg/tree-' + stage, 0, 250, 864, 768)
  sprite('bg/grass', 0, 0, 864, 1536)
}
function poster() {
  begin(864, 1536)
  landscape(2048)
  // Draw wind and traveling seeds
  line(
    'M-32 648C192 544 315 740 479 638S694 472 887 556M172 609Q305 671 394 645M677 557C866 509 752 615 758 572',
    '#fffad5ab',
    4,
  )
  seed = 103
  for (let j = 0; j < 34; j++) {
    let x = rand(17, 860),
      s = rand(15, 35)
    group(x, rand(315, 1040), 1, rand(0, 6.28), () => sprite(j % 4 ? 'fx/petal' : 'fx/leaf', -s / 2, -s / 2, s))
  }
  sprite('actors/bird', 714, 208, 116)
  sprite('fx/seed', 166, 624, 68)

  for (let i = 0; i < 12; i++) sprite('fx/dust', rand(13, 744), rand(860, 1330), rand(36, 105))
  sprite('actors/sprout-cheer', 226, 922, 413)
  ctx.save()
  ctx.shadowColor = '#fffce5'
  ctx.shadowBlur = 24
  for (let i = 0; i < 4; i++) label('年 轮 之 森', 432, 158, 108, '#274c3e', 'STKaiti', ivory)
  ctx.restore()
  line('M278 247Q432 222 586 247', pine, 2)
  leaf(433, 236, 0.61, 0.87)
  leaf(433, 236, 0.56, -0.88)
  label('同数相拥   ·   满行开花', 432, 1417, 44, ivory, 'Microsoft YaHei', '#254333')
  writePreview('art-style')
}
function game() {
  begin(640, 1136)
  ctx.scale(2, 2)
  group(0, 0, 320 / 864, 0, () => {
    sprite('bg/sky', 0, 0, 864, 1536)
    sprite('bg/forest', 0, 0, 864, 1536)
    sprite('bg/tree-2048', -16, 64, 710, 630)
    sprite('bg/grass', 0, 0, 864, 1536)
  })
  sprite('hud/score', 6, -1, 213, 45)
  label('分数', 40, 23, 10)
  label('12,340', 91, 23, 18)
  label('最高', 137, 24, 9)
  label('45,200', 169, 24, 11)
  sprite('hud/pause', 271, 3, 43)
  sprite('hud/wind', 219, 7, 33)
  label('3', 259, 24, 17, pine, 'Arial', ivory)
  sprite('hud/hold', 9, 44, 77, 60)
  sprite('actors/sprout-idle', 80, 43, 56)
  sprite('hud/next', 141, 45, 175, 58)
  const mini = (x, y, shape) => {
    for (let j = 0; j < shape.length; j++)
      if (shape[j] !== '.') {
        let xx = x + (j % 3) * 12,
          yy = y + Math.floor(j / 3) * 12
        box(xx, yy, 11.5, 11.5, 2, j % 2 ? '#f2d398' : '#d0ec99', ink, 0.8)
        label(j % 2 ? 8 : 4, xx + 5.75, yy + 5.75, 8, pine, 'Arial')
      }
  }
  mini(36, 62, 'xx.xx.')
  mini(155, 63, '.x.xxx')
  mini(211, 63, 'x..xxx')
  mini(267, 63, '.xxxx.')
  const w = 47,
    x = 19,
    y = 108
  sprite('board/frame', x - w / 4, y - w / 4, w * 6.5, w * 9.5)
  sprite('board/base', x, y, 6 * w, 9 * w)
  sprite('hud/cloud', x, y - 15, w * 6, (w * 56) / 128)
  const grid = [
    [0, 0, 0, 0, 0, 0],
    [0, 0, 8, 0, 0, 0],
    [0, 8, 4, 8, 0, 0],
    [],
    [],
    [4, 0, 0, 0, 0, 0],
    [16, 0, 0, 0, 8, 0],
    [64, 32, 16, 0, 4, 0],
    [2048, 1024, 512, 256, 128, 0],
  ]
  grid.forEach((row, r) =>
    row.forEach((n, k) => {
      if (n) tile(n, x + w * k, y + w * r, w)
    }),
  )
  sprite('fx/bud', x + 5 * w - 14, y + 8 * w + 1, 13)
  for (const [k, r, n] of [
    [2, 5, 8],
    [1, 6, 8],
    [2, 6, 4],
    [3, 6, 8],
  ]) {
    ctx.setLineDash([4, 4])
    box(x + w * k + 2, y + w * r + 2, w - 4, w - 4, 6, '#dafcc421', '#e3f6c181', 1.5)
    ctx.setLineDash([])
    label(n, x + w * (k + 0.5), y + w * (r + 0.5), 18, '#d7eac499', 'Arial')
  }
  box(47, 543, 226, 22, 10, '#213c2de0')
  label('拖动移动   ·   轻点旋转   ·   下滑硬降', 160, 554, 11, cream)
  writePreview('art-board')
  const two = c
  begin(320, 568)
  ctx.drawImage(two, 0, 0, 320, 568)
  writePreview('art-board-320')
}
function sheet() {
  begin(1200, 1330)
  box(0, 0, 1200, 1330, 0, '#f9f2d9')
  const stages = [0, 32, 128, 512, 2048]
  stages.forEach((n, i) => {
    const x = 30 + i * 230
    ctx.save()
    ctx.beginPath()
    ctx.rect(x, 25, 218, 236)
    ctx.clip()
    group(x, 4, 218 / 864, 0, () => landscape(n))
    ctx.restore()
    label(n === 0 ? '初始' : n, x + 109, 286, 24, pine)
  })
  for (const [i, actor] of ['sprout-idle', 'sprout-cheer', 'sprout-sleep', 'bird'].entries())
    sprite('actors/' + actor, 52 + i * 285, 314, 222)
  box(25, 560, 1150, 119, 24, '#33473A')
  Object.keys(palette).forEach((n, i) => tile(Number(n), 47 + i * 93, 577, 84))
  sprite('hud/score', 37, 691, 445, 94)
  sprite('hud/hold', 490, 698, 128, 96)
  sprite('hud/next', 637, 698, 288, 96)
  sprite('hud/wind', 928, 693, 93)
  sprite('hud/bell', 1025, 702, 86)
  for (const [i, name] of [
    'hud/pause',
    'icons/volume',
    'icons/mute',
    'icons/settings',
    'icons/128',
    'icons/256',
    'icons/512',
    'icons/1024',
    'icons/2048',
  ].entries())
    sprite(name, 55 + i * 126, 822, 87)
  box(25, 950, 1150, 202, 24, '#33473A')
  for (const [i, name] of ['seed', 'bud', 'leaf', 'petal', 'dust'].entries())
    sprite('fx/' + name, 43 + i * 99, 1000, 88)
  sprite('hud/cloud', 561, 976, 569, 44)
  sprite('hud/danger', 561, 1060, 569, 44)
  for (const [i, key] of ['left', 'right', 'rotate', 'soft', 'hard', 'hold'].entries())
    sprite('hud/key-' + key, 56 + i * 192, 1170, 115)
  writePreview('art-sheet')
}
function verify(im, path) {
  const w = im.width,
    h = im.height
  begin(w, h)
  ctx.drawImage(im, 0, 0)
  const data = ctx.getImageData(0, 0, w, h).data
  const alpha = (x, y) => data[(x + y * w) * 4 + 3]
  if (path.startsWith('tiles/')) {
    const n = Number(path.match(/\d+/)[0])
    const color = palette[n].fill
      .slice(1)
      .match(/../g)
      .map((s) => parseInt(s, 16))
    for (let y = 48; y < 109; y++)
      for (let x = 17; x < 143; x++) {
        if (alpha(x, y) !== 255 || color.some((v, j) => data[(x + y * w) * 4 + j] !== v))
          throw Error(path + ' inner plate')
      }
  }
  if (path === 'board/frame.png') {
    for (let y = 32; y < 1184; y++)
      for (let x = 32; x < 800; x++) if (alpha(x, y) !== 0) throw Error('Non-transparent frame')
  }
  if (/^(actors|icons|tiles|fx|bg\/tree-)/.test(path)) {
    for (let x = 0; x < w; x++) if (alpha(x, 0) > 12 || alpha(x, h - 1) > 12) throw Error(path + ' overflow Y')
    for (let y = 0; y < h; y++) if (alpha(0, y) > 12 || alpha(w - 1, y) > 12) throw Error(path + ' overflow X')
  }
}
async function build() {
  art['bg/sky'] = await loadImage(dir + 'bg/sky.webp')
  register('bg/sky.webp', art['bg/sky'])
  for (const file in manifest) {
    const im = await loadImage(dir + file)
    if (im.width !== manifest[file].w || im.height !== manifest[file].h) throw Error(file)
    verify(im, file)
    art[file.split('.')[0]] = im
  }
  fs.writeFileSync(dir + 'manifest.json', JSON.stringify(manifest, null, 2) + '\n')
  console.log(
    Object.keys(manifest).length +
      ' images, ' +
      Object.values(manifest).reduce((s, m) => s + m.bytes, 0) +
      ' bytes',
  )
  poster()
  game()
  sheet()
}
build().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
