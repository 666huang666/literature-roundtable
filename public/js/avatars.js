/* 24 个人格的简笔画头像：内联 SVG，线稿和圆框都取所属族群的配色 */
(function (LR) {
  'use strict';

  function ring(cx, cy, r) { return '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '"/>'; }
  function eye(x, y, r) { return '<circle cx="' + x + '" cy="' + y + '" r="' + (r || 2.4) + '" fill="currentColor" stroke="none"/>'; }
  function ink(d) { return '<path d="' + d + '" fill="currentColor" stroke="none"/>'; }
  function soft(d) { return '<path d="' + d + '" fill="currentColor" fill-opacity=".2" stroke="none"/>'; }
  function blob(cx, cy, rx, ry) {
    return '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + rx + '" ry="' + ry + '" fill="currentColor" fill-opacity=".2"/>';
  }

  /* 画布 64×64，线稿收在半径 27 以内，给圆框留出空隙 */
  var ART = {
    /* 猫头鹰 */
    P01: [
      '<path d="M14 13 L22 22"/>', '<path d="M50 13 L42 22"/>',
      '<path d="M12 34 C12 23 20 17 32 17 C44 17 52 23 52 34 C52 46 43 53 32 53 C21 53 12 46 12 34 Z"/>',
      ring(23, 31, 7), ring(41, 31, 7), eye(23, 31, 2.6), eye(41, 31, 2.6),
      ink('M29.5 39 h5 l-2.5 5 z')
    ].join(''),
    /* 啄木鸟 */
    P02: [
      '<path d="M15 27 L8 21"/>', '<path d="M17 23 L11 16"/>', '<path d="M20 20 L16 13"/>',
      ring(26, 34, 14),
      '<path d="M39 30 L58 33 L39 37 Z"/>',
      eye(30, 30)
    ].join(''),
    /* 蝙蝠 */
    P03: [
      '<path d="M17 25 L16 12 L27 20 Z"/>', '<path d="M47 25 L48 12 L37 20 Z"/>',
      '<path d="M14 36 C14 26 22 20 32 20 C42 20 50 26 50 36 C50 46 42 52 32 52 C22 52 14 46 14 36 Z"/>',
      eye(25, 34), eye(39, 34),
      '<path d="M26 43 q6 4 12 0"/>',
      ink('M28.5 44.5 l1.5 3.5 l1.5 -3.5 z'), ink('M33 44.5 l1.5 3.5 l1.5 -3.5 z')
    ].join(''),
    /* 绣眼鸟 */
    P04: [
      ring(30, 34, 15), ring(34, 29, 6), eye(34, 29, 2.4),
      '<path d="M44 32 L56 35 L44 38 Z"/>',
      '<path d="M15 45 q9 9 21 5"/>'
    ].join(''),
    /* 鼹鼠 */
    P05: [
      '<path d="M11 46 C11 26 20 16 32 16 C44 16 53 26 53 46 Z"/>',
      '<ellipse cx="32" cy="46" rx="6" ry="4" fill="currentColor" stroke="none"/>',
      eye(23, 30, 1.9), eye(41, 30, 1.9),
      '<path d="M18 40 L9 38"/>', '<path d="M46 40 L55 38"/>',
      '<path d="M20 52 l-2 4 M24 52 l0 4 M40 52 l0 4 M44 52 l2 4"/>'
    ].join(''),
    /* 寄居蟹 */
    P06: [
      ring(41, 25, 15),
      '<path d="M41 25 m-8 0 a8 8 0 1 1 16 0 a5 5 0 1 1 -10 0"/>',
      '<path d="M22 46 L17 38"/>', '<path d="M29 46 L27 38"/>',
      eye(16, 36, 3), eye(27, 36, 3),
      '<path d="M17 50 C22 55 31 55 35 50"/>',
      '<path d="M17 50 C12 49 10 45 12 41"/>', '<path d="M12 41 l3 2"/>',
      '<path d="M35 50 C40 49 42 45 40 41"/>', '<path d="M40 41 l-3 2"/>'
    ].join(''),
    /* 蜂鸟 */
    P07: [
      ring(26, 26, 8),
      '<path d="M34 25 L56 21"/>',
      '<path d="M19 31 C13 40 17 52 27 52 C35 52 39 43 35 33"/>',
      '<path d="M20 36 C11 34 8 26 11 18 C17 21 21 28 20 36 Z"/>',
      eye(28, 24, 2),
      '<path d="M22 51 L18 54"/>'
    ].join(''),
    /* 三花猫 */
    P08: [
      '<path d="M14 26 L14 12 L26 20"/>', '<path d="M50 26 L50 12 L38 20"/>',
      '<path d="M12 36 C12 26 20 20 32 20 C44 20 52 26 52 36 C52 46 44 52 32 52 C20 52 12 46 12 36 Z"/>',
      soft('M14 30 C16 22 24 20 28 22 C26 28 20 32 14 30 Z'),
      soft('M50 32 C48 24 42 21 38 23 C40 29 46 33 50 32 Z'),
      eye(24, 35), eye(40, 35),
      ink('M30 40 h4 l-2 3 z'),
      '<path d="M26 46 q6 4 12 0"/>',
      '<path d="M18 42 L9 40 M18 45 L9 46 M46 42 L55 40 M46 45 L55 46"/>'
    ].join(''),
    /* 河狸 */
    P09: [
      '<path d="M12 34 C12 24 20 18 32 18 C44 18 52 24 52 34 C52 46 44 52 32 52 C20 52 12 46 12 34 Z"/>',
      ring(17, 18, 5), ring(47, 18, 5),
      eye(24, 30), eye(40, 30),
      '<ellipse cx="32" cy="37" rx="4" ry="2.8" fill="currentColor" stroke="none"/>',
      '<path d="M28 42 h8 v9 h-8 z M32 42 v9"/>'
    ].join(''),
    /* 浣熊 */
    P10: [
      '<path d="M14 24 L14 14 L24 19"/>', '<path d="M50 24 L50 14 L40 19"/>',
      '<path d="M12 36 C12 25 20 19 32 19 C44 19 52 25 52 36 C52 47 44 53 32 53 C20 53 12 47 12 36 Z"/>',
      soft('M14 32 C18 26 26 26 30 30 C28 36 20 38 14 32 Z'),
      soft('M50 32 C46 26 38 26 34 30 C36 36 44 38 50 32 Z'),
      eye(23, 31), eye(41, 31),
      ink('M29 41 h6 l-3 4 z'),
      '<path d="M26 47 q6 3 12 0"/>'
    ].join(''),
    /* 猎豹 */
    P11: [
      '<path d="M13 36 C13 25 21 19 32 19 C43 19 51 25 51 36 C51 47 43 53 32 53 C21 53 13 47 13 36 Z"/>',
      ring(17, 20, 5), ring(47, 20, 5),
      eye(23, 32), eye(41, 32),
      '<path d="M24 37 L26 46"/>', '<path d="M40 37 L38 46"/>',
      ink('M29 40 h6 l-3 4 z'),
      '<path d="M27 49 q5 3 10 0"/>',
      eye(30, 25, 1.4), eye(36, 25, 1.4), eye(33, 28, 1.4)
    ].join(''),
    /* 垂耳兔 */
    P12: [
      ring(32, 36, 13),
      '<path d="M24 26 C14 24 8 35 11 46 C15 46 19 40 21 32"/>',
      '<path d="M40 26 C50 24 56 35 53 46 C49 46 45 40 43 32"/>',
      eye(26, 34), eye(38, 34),
      ink('M30 39 h4 l-2 3 z'),
      '<path d="M32 42 v3 M28 45 q4 3 8 0"/>'
    ].join(''),
    /* 喜鹊 */
    P13: [
      ring(28, 24, 9),
      '<path d="M36 22 L47 25 L36 28 Z"/>',
      eye(30, 22, 2),
      '<path d="M20 30 C15 38 17 47 26 49 C33 50 38 44 36 35"/>',
      '<path d="M22 45 L14 51"/>', '<path d="M25 47 L17 53"/>'
    ].join(''),
    /* 鹦鹉 */
    P14: [
      ring(28, 32, 14),
      '<path d="M20 20 L16 12"/>', '<path d="M25 18 L23 9"/>', '<path d="M30 18 L32 10"/>',
      '<path d="M40 28 C50 28 54 36 48 44 C46 38 42 36 40 36 Z"/>',
      eye(31, 28)
    ].join(''),
    /* 海豚 */
    P15: [
      '<path d="M14 40 C16 24 32 15 47 18 C53 19 57 23 58 27 C51 27 45 30 41 35 C35 41 25 43 17 41"/>',
      '<path d="M30 18 L35 9 L40 17"/>',
      '<path d="M15 40 L10 46"/>', '<path d="M15 40 L21 50"/>',
      eye(49, 24, 2)
    ].join(''),
    /* 水獭 */
    P16: [
      '<path d="M12 34 C12 24 20 18 32 18 C44 18 52 24 52 34 C52 45 44 51 32 51 C20 51 12 45 12 34 Z"/>',
      ring(16, 20, 4.5), ring(48, 20, 4.5),
      eye(24, 30), eye(40, 30),
      '<ellipse cx="32" cy="38" rx="4.5" ry="3" fill="currentColor" stroke="none"/>',
      '<path d="M24 43 q8 6 16 0"/>',
      '<path d="M20 40 L10 38 M20 43 L10 45 M44 40 L54 38 M44 43 L54 45"/>'
    ].join(''),
    /* 企鹅 */
    P17: [
      '<path d="M32 10 C44 10 50 22 50 36 C50 50 42 56 32 56 C22 56 14 50 14 36 C14 22 20 10 32 10 Z"/>',
      '<path d="M32 30 C39 30 43 37 43 44 C43 49 38 52 32 52 C26 52 21 49 21 44 C21 37 25 30 32 30 Z"/>',
      ink('M28 24 h8 l-4 6 z'),
      eye(24, 20, 2.2), eye(40, 20, 2.2)
    ].join(''),
    /* 考拉 */
    P18: [
      ring(16, 22, 8.5), ring(48, 22, 8.5),
      '<path d="M16 36 C16 27 23 21 32 21 C41 21 48 27 48 36 C48 45 41 51 32 51 C23 51 16 45 16 36 Z"/>',
      blob(32, 38, 5.5, 7.5),
      eye(24, 31), eye(40, 31)
    ].join(''),
    /* 棕熊 */
    P19: [
      ring(16, 17, 6), ring(48, 17, 6),
      '<path d="M12 36 C12 25 20 19 32 19 C44 19 52 25 52 36 C52 47 44 53 32 53 C20 53 12 47 12 36 Z"/>',
      '<ellipse cx="32" cy="43" rx="10" ry="8"/>',
      '<ellipse cx="32" cy="39" rx="4" ry="2.8" fill="currentColor" stroke="none"/>',
      '<path d="M28 46 q4 3 8 0"/>',
      eye(23, 30), eye(41, 30)
    ].join(''),
    /* 树懒 */
    P20: [
      '<path d="M12 34 C12 23 20 17 32 17 C44 17 52 23 52 34 C52 46 44 52 32 52 C20 52 12 46 12 34 Z"/>',
      soft('M14 30 C18 24 26 25 29 30 C27 36 19 37 14 30 Z'),
      soft('M50 30 C46 24 38 25 35 30 C37 36 45 37 50 30 Z'),
      '<path d="M19 30 q4 3 8 0"/>', '<path d="M37 30 q4 3 8 0"/>',
      ink('M30 38 h4 l-2 3 z'),
      '<path d="M25 44 q7 5 14 0"/>'
    ].join(''),
    /* 小飞象章鱼 */
    P21: [
      '<path d="M14 34 C14 20 22 13 32 13 C42 13 50 20 50 34 C50 40 44 43 32 43 C20 43 14 40 14 34 Z"/>',
      '<path d="M14 24 C9 20 5 26 8 32 C10 30 12 28 14 28"/>',
      '<path d="M50 24 C55 20 59 26 56 32 C54 30 52 28 50 28"/>',
      eye(25, 29), eye(39, 29),
      '<path d="M28 36 q4 3 8 0"/>',
      '<path d="M20 44 q-2 7 2 11 M27 45 q-1 7 1 11 M37 45 q1 7 -1 11 M44 44 q2 7 -2 11"/>'
    ].join(''),
    /* 松鼠 */
    P22: [
      '<path d="M38 48 C50 50 58 38 54 24 C52 16 44 13 40 17"/>',
      '<path d="M40 44 C48 42 51 33 49 26"/>',
      ring(27, 37, 13),
      '<path d="M16 28 L15 14 L26 23"/>', '<path d="M38 28 L39 14 L28 23"/>',
      eye(22, 34), eye(32, 34),
      ink('M25 39 h4 l-2 3 z'),
      '<path d="M23 44 q4 3 8 0"/>'
    ].join(''),
    /* 大象 */
    P23: [
      '<path d="M22 20 C11 12 6 30 12 42 C16 44 20 40 22 36"/>',
      '<path d="M42 20 C53 12 58 30 52 42 C48 44 44 40 42 36"/>',
      '<path d="M18 30 C18 22 24 17 32 17 C40 17 46 22 46 30 C46 38 41 44 32 44 C23 44 18 38 18 30 Z"/>',
      '<path d="M28 42 C28 50 26 55 20 55"/>',
      '<path d="M36 42 C36 48 34 54 28 55"/>',
      eye(25, 29), eye(39, 29)
    ].join(''),
    /* 乌龟 */
    P24: [
      '<path d="M8 44 C8 28 17 20 28 20 C39 20 48 28 48 44 Z"/>',
      '<path d="M21 30 L28 24 L35 30 L35 37 L28 43 L21 37 Z"/>',
      ring(52, 33, 6),
      eye(54, 31, 1.6),
      '<path d="M14 44 v5 M40 44 v5"/>'
    ].join('')
  };

  function roleOf(id) {
    var roles = LR.PERSONA_DATA.roles;
    for (var i = 0; i < roles.length; i++) if (roles[i].id === id) return roles[i];
    return null;
  }

  function groupOf(role) {
    var groups = LR.PERSONA_DATA.groups;
    for (var i = 0; i < groups.length; i++) if (groups[i].g === role.g) return groups[i];
    return null;
  }

  /* 圆框 + 线稿，画在 64×64 的画布上；圆桌那边直接嵌进表盘 */
  function inner(roleId) {
    var role = roleOf(roleId);
    if (!role) return '';
    var g = groupOf(role);
    return '<circle cx="32" cy="32" r="30" fill="' + g.pale + '" stroke="' + g.deep + '" stroke-width="2.5"/>' +
      '<g style="color:' + g.deep + '" fill="none" stroke="currentColor" stroke-width="3" ' +
      'stroke-linecap="round" stroke-linejoin="round">' + (ART[roleId] || '') + '</g>';
  }

  function svg(roleId, cls) {
    var role = roleOf(roleId);
    if (!role) return '';
    return '<svg class="avatar' + (cls ? ' ' + cls : '') + '" viewBox="0 0 64 64" role="img" aria-label="' +
      role.animal + '">' + inner(roleId) + '</svg>';
  }

  LR.avatars = { inner: inner, svg: svg };
})(window.LR = window.LR || {});
