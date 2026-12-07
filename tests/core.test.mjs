import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultAgenda, validateAgenda, scheduleRows, updateRow, moveRow, removeRow, addRow, summarizeAgenda, formatClock } from '../core.mjs';

function smallAgenda(overrides = {}) {
  return { ...createDefaultAgenda(), startTime: '23:50', rows: [
    { id: 's1', kind: 'section', title: '分享', detail: '', speaker: '', duration: 0, buffer: 0 },
    { id: 'a', kind: 'item', title: '演讲', detail: '', speaker: '小林', duration: 10, buffer: 2 },
    { id: 'b', kind: 'item', title: '点评', detail: '', speaker: '小王', duration: 3, buffer: 0 },
  ], ...overrides };
}

test('默认议程提供完整独立草稿，并从 19:00 排到 21:30', () => {
  const first = createDefaultAgenda();
  const second = createDefaultAgenda();
  assert.equal(first.rows.filter(row => row.kind === 'item').length, 27);
  assert.equal(first.rows.filter(row => row.kind === 'section').length, 5);
  assert.equal(first.rows[0].duration, 30);
  assert.equal(first.clubName, 'Sample Toastmasters Club');
  assert.equal(first.clubChinese, '示例头马俱乐部');
  assert.equal(first.word, '哈哈哈');
  assert.equal(first.rows.filter(row => row.detail).length, 2);
  assert.deepEqual(summarizeAgenda(first), { minutes: 150, start: '19:00', end: '21:30', itemCount: 27 });
  assert.deepEqual(scheduleRows(first).filter(row => row.kind === 'item').map(row => row.displayTime), [
    '19:00', '19:30', '19:32', '19:35', '19:38', '19:41', '19:46', '19:49', '19:53',
    '19:57', '20:01', '20:05', '20:09', '20:13', '20:21', '20:29', '20:37', '20:45',
    '20:54', '21:01', '21:05', '21:09', '21:13', '21:17', '21:20', '21:22', '21:27',
  ]);
  assert.deepEqual(first.rows.filter(row => row.kind === 'section').map(row => row.title), [
    '会议角色', '脱口秀之夜', 'Prepared Speech', 'Group Photo & Tea Break', 'Evaluation Session',
  ]);
  first.rows[0].title = 'changed';
  assert.notEqual(first.rows[0].title, second.rows[0].title);
  assert.deepEqual(validateAgenda(second), second);
});

test('自动时间包括过场、分组和跨天，section 不占用时间', () => {
  const rows = scheduleRows(smallAgenda());
  assert.deepEqual(rows.map(row => [row.start, row.end, row.displayTime, row.nextDay, row.group, row.item]), [
    [1430, 1430, '23:50', 0, '分享', null],
    [1430, 1442, '23:50', 0, '分享', 1],
    [1442, 1445, '00:02 +1天', 1, '分享', 2],
  ]);
  assert.equal(rows[1].speaker, '小林');
  assert.deepEqual(summarizeAgenda(smallAgenda()), { minutes: 15, start: '23:50', end: '00:05 +1天', itemCount: 2 });
  assert.equal(formatClock(0), '00:00');
  assert.equal(formatClock(1500), '01:00 +1天');
});

test('更新、移动、删除、添加均不修改原议程', () => {
  const original = smallAgenda();
  const snapshot = structuredClone(original);
  const updated = updateRow(original, 'a', { title: '新标题', duration: 5 });
  assert.equal(updated.rows[1].title, '新标题');
  assert.equal(updated.rows[1].duration, 5);
  assert.deepEqual(original, snapshot);
  assert.deepEqual(moveRow(original, 'b', 'up').rows.map(row => row.id), ['s1', 'b', 'a']);
  assert.deepEqual(moveRow(original, 'a', 1).rows.map(row => row.id), ['s1', 'b', 'a']);
  assert.deepEqual(moveRow(original, 's1', -1), original);
  assert.deepEqual(moveRow(original, 'b', 'down'), original);
  assert.equal(removeRow(original, 'a').rows.length, 2);
  const withItem = addRow(original, 'item');
  assert.equal(withItem.rows.at(-1).kind, 'item');
  assert.equal(withItem.rows.at(-1).duration, 5);
  assert.ok(withItem.rows.at(-1).id);
  assert.equal(addRow(original, 'section').rows.at(-1).duration, 0);
  assert.deepEqual(original, snapshot);
});

test('导入仅保留已知字段，返回深克隆，保留安全的图片 data URL', () => {
  const input = smallAgenda({ unknown: true, logo: 'data:image/png;base64,aGVsbG8=' });
  input.rows[1].unknown = true;
  const clean = validateAgenda(input);
  assert.equal(clean.unknown, undefined);
  assert.equal(clean.rows[1].unknown, undefined);
  assert.equal(clean.logo, input.logo);
  clean.rows[1].title = 'new';
  assert.equal(input.rows[1].title, '演讲');
  for (const type of ['jpeg', 'webp', 'gif', 'avif']) {
    assert.equal(validateAgenda(smallAgenda({ logo: `data:image/${type};base64,YQ==` })).logo, `data:image/${type};base64,YQ==`);
  }
});

test('拒绝损坏、越界和危险导入数据，给出中文错误', () => {
  const invalid = [null, [], {}, smallAgenda({ version: 2 }), smallAgenda({ clubName: 12 }),
    smallAgenda({ theme: 'a'.repeat(501) }), smallAgenda({ date: '2026-02-30' }),
    smallAgenda({ date: 'bad' }), smallAgenda({ startTime: '25:00' }),
    smallAgenda({ startTime: '9:00' }), smallAgenda({ rows: 'bad' }),
    smallAgenda({ rows: new Array(101).fill(smallAgenda().rows[0]) }),
    smallAgenda({ logo: 'https://example.com/logo.png' }),
    smallAgenda({ logo: 'data:image/svg+xml;base64,YQ==' }),
    smallAgenda({ logo: 'data:image/png;base64,broken!' }),
    smallAgenda({ memberQr: 'a'.repeat(4_000_001) }),
  ];
  const rowOverrides = [{ id: '' }, { id: 'a' }, { kind: 'wrong' }, { title: 3 },
    { title: 'x'.repeat(501) }, { duration: -1 }, { duration: 181 },
    { duration: 1.5 }, { duration: '5' }, { buffer: 31 }, { buffer: NaN }];
  for (const patch of rowOverrides) {
    const agenda = smallAgenda();
    agenda.rows[0] = { ...agenda.rows[0], ...patch };
    invalid.push(agenda);
  }
  const longAgenda = smallAgenda({ rows: Array.from({ length: 9 }, (_, i) => ({ id: `row${i}`, kind: 'item', title: '', detail: '', speaker: '', duration: 180, buffer: 0 })) });
  invalid.push(longAgenda);
  for (const value of invalid) assert.throws(() => validateAgenda(value), /[\u4e00-\u9fff]/);
});

test('边界：空议程、一天总时长、闰日和 section 时间归零', () => {
  assert.deepEqual(summarizeAgenda(smallAgenda({ rows: [] })), { minutes: 0, start: '23:50', end: '23:50', itemCount: 0 });
  const valid = smallAgenda({ date: '2028-02-29', rows: Array.from({ length: 8 }, (_, i) => ({ id: `row${i}`, kind: 'item', title: '', detail: '', speaker: '', duration: 180, buffer: 0 })) });
  assert.equal(summarizeAgenda(valid).minutes, 1440);
  const section = smallAgenda();
  section.rows[0].duration = 12;
  section.rows[0].buffer = 2;
  assert.equal(validateAgenda(section).rows[0].duration, 0);
  assert.equal(validateAgenda(section).rows[0].buffer, 0);
  assert.equal(scheduleRows(smallAgenda({ rows: [smallAgenda().rows[1]] }))[0].group, '');
});

test('编辑 API 拒绝非法目标和参数，遵循导入边界', () => {
  const agenda = smallAgenda();
  assert.throws(() => updateRow(agenda, 'missing', { title: 'x' }), /[\u4e00-\u9fff]/);
  assert.throws(() => updateRow(agenda, 'a', null), /[\u4e00-\u9fff]/);
  assert.throws(() => updateRow(agenda, 'a', { duration: 200 }), /[\u4e00-\u9fff]/);
  assert.throws(() => updateRow(agenda, 'a', { id: 'changed' }), /[\u4e00-\u9fff]/);
  assert.throws(() => moveRow(agenda, 'missing', 'up'), /[\u4e00-\u9fff]/);
  assert.throws(() => moveRow(agenda, 'a', 'left'), /[\u4e00-\u9fff]/);
  assert.throws(() => removeRow(agenda, 'missing'), /[\u4e00-\u9fff]/);
  assert.throws(() => addRow(agenda, 'bad'), /[\u4e00-\u9fff]/);
  assert.throws(() => formatClock(-1), /[\u4e00-\u9fff]/);
  assert.throws(() => formatClock(NaN), /[\u4e00-\u9fff]/);
});
