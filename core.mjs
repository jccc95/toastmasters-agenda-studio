const TEXT_LIMITS = {
  clubName: 120, clubChinese: 120, meetingNumber: 40, date: 10, startTime: 5,
  venue: 240, theme: 240, word: 240, manager: 120, about: 2400,
  officers: 2000, slogan: 300, mission: 1400, sidebarTitle: 120,
  sidebarText: 2400, tipsTitle: 120, tipsText: 2400,
};
const IMAGE_FIELDS = ['logo', 'memberQr', 'voteQr'];
const ROW_LIMITS = { id: 120, title: 240, detail: 500, speaker: 160 };
const IMAGE_PATTERN = /^data:image\/(?:png|jpe?g|webp|gif|avif);base64,[A-Za-z0-9+/]+={0,2}$/;

function fail(message) { throw new Error(message); }
function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function readText(value, name, limit) {
  if (typeof value !== 'string') fail(`${name}必须是文字`);
  if (value.length > limit) fail(`${name}内容过长，请控制在 ${limit} 字以内`);
  return value;
}
function readMinutes(value, name, max) {
  if (!Number.isInteger(value) || value < 0 || value > max) fail(`${name}必须是 0 到 ${max} 的整数分钟`);
  return value;
}
function startMinutes(agenda) {
  const [hours, minutes] = agenda.startTime.split(':').map(Number);
  return hours * 60 + minutes;
}

function validateRow(row, ids) {
  if (!isObject(row)) fail('议程项目格式不正确');
  const clean = Object.fromEntries(Object.entries(ROW_LIMITS).map(([key, limit]) => [key, readText(row[key], `项目 ${key}`, limit)]));
  if (!clean.id || ids.has(clean.id)) fail('项目编号不能为空或重复');
  ids.add(clean.id);
  if (!['item', 'section'].includes(row.kind)) fail('项目类型必须是环节或分组');
  const duration = readMinutes(row.duration, '环节时长', 180);
  const buffer = readMinutes(row.buffer, '过场时长', 30);
  return { ...clean, kind: row.kind, duration: row.kind === 'section' ? 0 : duration, buffer: row.kind === 'section' ? 0 : buffer };
}

/** Validate an imported draft and return only supported fields in a fresh clone. */
export function validateAgenda(value) {
  if (!isObject(value) || value.version !== 1) fail('议程文件格式或版本不正确');
  const text = Object.fromEntries(Object.entries(TEXT_LIMITS).map(([key, limit]) => [key, readText(value[key], key, limit)]));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text.date)) fail('日期格式应为 年-月-日');
  const date = new Date(`${text.date}T00:00:00Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== text.date) fail('日期不存在，请重新选择');
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(text.startTime)) fail('开始时间应为有效的 24 小时制时间');
  const images = Object.fromEntries(IMAGE_FIELDS.map(key => {
    const image = readText(value[key], key, 4_000_000);
    if (image && !IMAGE_PATTERN.test(image)) fail('图片必须是有效的 PNG、JPEG、WebP、GIF 或 AVIF 本地图片');
    return [key, image];
  }));
  if (!Array.isArray(value.rows) || value.rows.length > 100) fail('议程最多支持 100 行');
  const ids = new Set();
  const rows = value.rows.map(row => validateRow(row, ids));
  if (rows.reduce((total, row) => total + row.duration + row.buffer, 0) > 1440) fail('议程总时长不能超过 24 小时');
  return { version: 1, ...text, ...images, rows };
}

export function formatClock(minutes) {
  if (!Number.isInteger(minutes) || minutes < 0) fail('时间必须为非负整数分钟');
  const day = Math.floor(minutes / 1440);
  const clock = `${String(Math.floor(minutes % 1440 / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  return day ? `${clock} +${day}天` : clock;
}

/** start/end are absolute minutes; end includes the transition buffer. */
export function scheduleRows(agenda) {
  const clean = validateAgenda(agenda);
  let cursor = startMinutes(clean);
  let group = '';
  let item = 0;
  return clean.rows.map(row => {
    if (row.kind === 'section') group = row.title;
    const start = cursor;
    const end = start + row.duration + row.buffer;
    cursor = end;
    return { ...row, start, end, displayTime: formatClock(start), nextDay: Math.floor(start / 1440), group, item: row.kind === 'item' ? ++item : null };
  });
}

export function summarizeAgenda(agenda) {
  const clean = validateAgenda(agenda);
  const minutes = clean.rows.reduce((total, row) => total + row.duration + row.buffer, 0);
  return { minutes, start: formatClock(startMinutes(clean)), end: formatClock(startMinutes(clean) + minutes), itemCount: clean.rows.filter(row => row.kind === 'item').length };
}

function findRow(agenda, id) {
  const index = agenda.rows.findIndex(row => row.id === id);
  if (index === -1) fail('未找到要编辑的议程项目');
  return index;
}

export function updateRow(agenda, id, patch) {
  const clean = validateAgenda(agenda);
  const index = findRow(clean, id);
  if (!isObject(patch)) fail('项目修改内容格式不正确');
  if (Object.hasOwn(patch, 'id') && patch.id !== id) fail('不能更改项目编号');
  return validateAgenda({ ...clean, rows: clean.rows.map((row, position) => position === index ? { ...row, ...patch } : row) });
}

export function moveRow(agenda, id, direction) {
  const clean = validateAgenda(agenda);
  const index = findRow(clean, id);
  const step = direction === 'up' || direction === -1 ? -1 : direction === 'down' || direction === 1 ? 1 : 0;
  if (!step) fail('移动方向必须是向上或向下');
  const target = index + step;
  if (target < 0 || target >= clean.rows.length) return clean;
  return { ...clean, rows: clean.rows.map((row, position) => position === index ? clean.rows[target] : position === target ? clean.rows[index] : row) };
}

export function removeRow(agenda, id) {
  const clean = validateAgenda(agenda);
  findRow(clean, id);
  return { ...clean, rows: clean.rows.filter(row => row.id !== id) };
}

export function addRow(agenda, kind = 'item') {
  const clean = validateAgenda(agenda);
  if (!['item', 'section'].includes(kind)) fail('只能添加环节或分组');
  const row = { id: globalThis.crypto.randomUUID(), kind, title: kind === 'section' ? '新分组' : '新环节', detail: '', speaker: '', duration: kind === 'section' ? 0 : 5, buffer: 0 };
  return validateAgenda({ ...clean, rows: [...clean.rows, row] });
}

function defaultRows() {
  const items = [
    ['接待', 30, 0], ['会议规则', 2, 0], ['主席开场', 2, 1],
    ['会议角色'],
    ['总主持', 2, 1], ['时间官介绍', 2, 1], ['来宾介绍', 4, 1],
    ['脱口秀之夜'],
    ['脱口秀主持人', 2, 1], ['脱口秀 1《开》', 3, 1], ['脱口秀 2', 3, 1],
    ['脱口秀 3', 3, 1], ['脱口秀 4', 3, 1], ['脱口秀 5', 3, 1], ['脱口秀 6《煲冬瓜》', 3, 1],
    ['Prepared Speech'],
    ['《上瘾》', 7, 1, '路径 DL Level1-3'], ['备稿演讲 2', 7, 1], ['备稿演讲 3', 7, 1],
    ['《我的偶像孙燕姿》', 7, 1, '路径 PM Level1-4'],
    ['Group Photo & Tea Break'],
    ['合照及茶歇时间', 8, 1],
    ['Evaluation Session'],
    ['脱口秀点评', 6, 1], ['备稿点评 1', 3, 1], ['备稿点评 2', 3, 1],
    ['备稿点评 3', 3, 1], ['备稿点评 4', 3, 1], ['时间官报告', 2, 1],
    ['投票', 1, 1], ['真情分享', 4, 1], ['颁奖', 3, 0],
  ];
  return items.map(([title, duration, buffer, detail = ''], index) => ({
    id: `default-${index}`, kind: duration === undefined ? 'section' : 'item', title,
    detail, speaker: duration === undefined ? '' : '待填写', duration: duration ?? 0, buffer: buffer ?? 0,
  }));
}

export function createDefaultAgenda() {
  return {
    version: 1, clubName: 'Sample Toastmasters Club', clubChinese: '示例头马俱乐部',
    meetingNumber: '001', date: '2026-07-21', startTime: '19:00', venue: '请填写活动地址',
    theme: '脱口秀之夜', word: '哈哈哈', manager: '待填写',
    about: '在这里，练习表达，遇见伙伴。每一次登台，都是一次勇敢的开始。',
    officers: '主席｜待填写\n教育副主席｜待填写\n会员副主席｜待填写\n公关副主席｜待填写\n秘书｜待填写\n财务官｜待填写\n事务官｜待填写',
    slogan: 'WHERE LEADERS ARE MADE',
    mission: '我们提供互相支持、积极正向的学习环境，让每位会员都有机会发展沟通与领导技能，提升自信与个人成长。',
    sidebarTitle: 'ABOUT OUR CLUB', sidebarText: '欢迎来到我们的头马俱乐部。无论你是第一次来，还是已经熟悉这个舞台，都欢迎带着好奇心和掌声参与今晚的活动。',
    tipsTitle: '温馨提示', tipsText: '请将手机调至静音。\n演讲过程中请勿随意走动。\n用掌声鼓励每一位上台的伙伴。',
    logo: '', memberQr: '', voteQr: '', rows: defaultRows(),
  };
}
