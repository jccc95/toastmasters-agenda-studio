import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultAgenda, scheduleRows } from '../core.mjs';
import { renderAgenda, wrapText } from '../renderer.mjs';

function makeContext(widthMultiplier = 1) {
  return {
    font: '400 8px sans-serif', textAlign: 'left', draws: [], images: [], rectangles: [],
    measureText(value) {
      const size = Number(this.font.match(/([\d.]+)px/)[1]);
      const width = [...String(value)].reduce((sum, char) => sum + (/[^\x00-\x7f]/.test(char) ? size : size * 0.52), 0);
      return { width: width * widthMultiplier };
    },
    fillText(value, x, y) {
      this.draws.push({ value: String(value), x, y, width: this.measureText(value).width, size: Number(this.font.match(/([\d.]+)px/)[1]), align: this.textAlign });
    },
    drawImage(...args) { this.images.push(args); },
    fillRect(...args) { this.rectangles.push(args); },
    strokeRect() {}, scale() {}, beginPath() {}, arc() {}, stroke() {}, save() {}, restore() {}, setLineDash() {},
  };
}

async function withCanvas(run, { widthMultiplier = 1, imageFails = false } = {}) {
  const oldDocument = globalThis.document;
  const oldImage = globalThis.Image;
  const canvases = [];
  globalThis.document = {
    createElement(tag) {
      assert.equal(tag, 'canvas');
      const canvas = {
        attributes: {}, context: makeContext(widthMultiplier),
        setAttribute(name, value) { this.attributes[name] = value; },
        getContext(type) { assert.equal(type, '2d'); return this.context; },
      };
      canvases.push(canvas);
      return canvas;
    },
  };
  globalThis.Image = class {
    width = 100;
    height = 80;
    set src(value) { this.source = value; queueMicrotask(() => imageFails ? this.onerror() : this.onload()); }
  };
  try { return await run(canvases); }
  finally {
    if (oldDocument === undefined) delete globalThis.document; else globalThis.document = oldDocument;
    if (oldImage === undefined) delete globalThis.Image; else globalThis.Image = oldImage;
  }
}

const allText = pages => pages.flatMap(page => page.context.draws.map(draw => draw.value));
function item(id, title = `项目 ${id}`, duration = 1) {
  return { id, kind: 'item', title, detail: '', speaker: '待填写', duration, buffer: 0 };
}

test('文字按真实字号换行，保留空行及全部字符', () => {
  const context = makeContext();
  assert.deepEqual(wrapText(context, '甲乙丙\n\n丁', 16, 8, true), ['甲乙', '丙', '', '丁']);
  assert.match(context.font, /^600 8px/);
  assert.deepEqual(wrapText(context, 123, 100), ['123']);
  assert.deepEqual(wrapText(context, '', 100), ['']);
});

test('默认参考议程保持 A4 单页，所有项目和时间都被绘制', async () => {
  await withCanvas(async () => {
    const agenda = createDefaultAgenda();
    const pages = await renderAgenda(agenda);
    assert.equal(pages.length, 1);
    assert.equal(pages[0].width, Math.round(595.28 * 3));
    assert.equal(pages[0].height, Math.round(841.89 * 3));
    assert.equal(pages[0].className, 'agenda-page');
    assert.equal(pages[0].attributes.role, 'img');
    assert.equal(pages[0].attributes['aria-label'], '脱口秀之夜，议程第 1 页，共 1 页');
    const content = allText(pages);
    for (const row of scheduleRows(agenda)) {
      assert.ok(content.includes(row.title), `未绘制 ${row.title}`);
      if (row.kind === 'item') assert.ok(content.includes(row.displayTime));
    }
    assert.ok(content.includes('Timing Rules'));
    assert.ok(content.includes('上传二维码'));
    assert.ok(content.includes('S·M'));
    assert.ok(pages[0].context.draws.every(draw => draw.y >= 0 && draw.y + draw.size < 841.89));
  });
});

test('长议程自动分页，项目完整且分组始终和下一个环节同页', async () => {
  await withCanvas(async () => {
    const rows = Array.from({ length: 70 }, (_, i) => item(`entry-${i}`));
    const section = { ...item('section', '中场分组'), kind: 'section', duration: 0 };
    rows.splice(33, 0, section);
    const pages = await renderAgenda({ ...createDefaultAgenda(), rows }, { scale: 1 });
    assert.equal(pages.length, 3);
    assert.equal(pages[0].width, 595);
    const content = allText(pages);
    for (const row of rows) assert.equal(content.filter(value => value === row.title).length, 1);
    for (const [index, page] of pages.entries()) {
      assert.match(page.attributes['aria-label'], new RegExp(`第 ${index + 1} 页，共 3 页`));
      assert.ok(page.context.draws.some(draw => draw.value.includes(`${index + 1} / 3`)));
    }
    const sectionPage = pages.find(page => page.context.draws.some(draw => draw.value === section.title));
    assert.ok(sectionPage.context.draws.some(draw => draw.value === '项目 entry-33'));
    const agendaDraws = pages.flatMap(page => page.context.draws.filter(draw => draw.x === 103 || draw.x === 104));
    assert.ok(agendaDraws.every(draw => draw.y + draw.size <= 742));
  });
});

test('跨天时间和结束时间在画布中明确显示', async () => {
  await withCanvas(async () => {
    const agenda = { ...createDefaultAgenda(), startTime: '23:50', rows: [item('a', '跨天演讲', 12), item('b', '点评', 3)] };
    const content = allText(await renderAgenda(agenda));
    assert.ok(content.includes('23:50'));
    assert.ok(content.includes('00:02 +1天'));
    assert.ok(content.some(value => value.includes('23:50–00:05 +1天')));
  });
});

test('长标题、说明与负责人完整换行，后续环节保持在其下方', async () => {
  await withCanvas(async () => {
    const longRow = { ...item('long', '长标题'.repeat(70)), detail: '完整说明'.repeat(110), speaker: '负责人'.repeat(50) };
    const pages = await renderAgenda({ ...createDefaultAgenda(), rows: [longRow, item('after', '后续项目')] });
    const draws = pages[0].context.draws;
    const title = draws.filter(draw => draw.x === 104 && draw.size === 8 && draw.value !== '后续项目');
    const detail = draws.filter(draw => draw.x === 104 && draw.size === 6.5);
    const speaker = draws.filter(draw => draw.x === 382 && draw.size === 7.5 && draw.value !== '待填写');
    assert.equal(title.map(draw => draw.value).join(''), longRow.title);
    assert.equal(detail.map(draw => draw.value).join(''), longRow.detail);
    assert.equal(speaker.map(draw => draw.value).join(''), longRow.speaker);
    const nextY = draws.find(draw => draw.value === '后续项目').y;
    assert.ok([...title, ...detail, ...speaker].every(draw => draw.y + draw.size < nextY));
    assert.ok([...title, ...detail].every(draw => draw.x + draw.width <= 276));
  });
});

test('长分组标题限制在项目列，不覆盖时长列', async () => {
  await withCanvas(async () => {
    const title = '这是一个需要自动换行的很长分组标题'.repeat(5);
    const rows = [{ ...item('s', title), kind: 'section', duration: 0 }, item('talk', '备稿演讲', 7)];
    const [page] = await renderAgenda({ ...createDefaultAgenda(), rows });
    const sectionDraws = page.context.draws.filter(draw => draw.x === 103);
    assert.equal(sectionDraws.map(draw => draw.value).join(''), title);
    assert.ok(sectionDraws.every(draw => draw.x + draw.width <= 276));
    const minutes = page.context.draws.find(draw => draw.value === '7' && draw.x === 302 && draw.y === 137);
    assert.ok(minutes, '分组时长必须独立显示');
    const next = page.context.draws.find(draw => draw.value === '备稿演讲');
    assert.ok(sectionDraws.every(draw => draw.y + draw.size < next.y));
  });
});

test('过长页眉、俱乐部介绍和使命拒绝导出，明确提示精简', async () => {
  await withCanvas(async () => {
    const cases = [
      [{ clubName: '名称\n'.repeat(20) }, /俱乐部英文名文字过长/],
      [{ clubChinese: '名称\n'.repeat(20) }, /俱乐部中文名或期数文字过长/],
      [{ venue: '详细地址'.repeat(50) }, /参会地址文字过长/],
      [{ theme: '活动主题'.repeat(50), word: '每日一词'.repeat(50) }, /会议主题或今日一词文字过长/],
      [{ manager: '经理\n'.repeat(20) }, /会议经理文字过长/],
      [{ about: '俱乐部介绍'.repeat(400) }, /俱乐部介绍文字过多/],
      [{ sidebarText: '俱乐部详情'.repeat(400) }, /俱乐部介绍文字过多/],
      [{ mission: '俱乐部使命'.repeat(200) }, /俱乐部使命文字过多/],
    ];
    for (const [patch, error] of cases) await assert.rejects(renderAgenda({ ...createDefaultAgenda(), ...patch }), error);
  });
});

test('单个环节超出页面可用空间时拒绝，避免静默截断', async () => {
  await withCanvas(async () => {
    await assert.rejects(renderAgenda({ ...createDefaultAgenda(), rows: [item('long', '长'.repeat(240))] }), /单个议程文字过长/);
  }, { widthMultiplier: 5 });
});

test('空议程仍可生成一页，图片成功加载并按比例绘制', async () => {
  await withCanvas(async () => {
    const source = 'data:image/png;base64,YQ==';
    const pages = await renderAgenda({ ...createDefaultAgenda(), rows: [], logo: source, memberQr: source, voteQr: source });
    assert.equal(pages.length, 1);
    assert.equal(pages[0].context.images.length, 3);
    assert.ok(!allText(pages).includes('S·M'));
    assert.ok(!allText(pages).includes('上传二维码'));
    for (const [, , , width, height] of pages[0].context.images) assert.equal(width / height, 100 / 80);
  });
});

test('图片解码失败给出清楚错误', async () => {
  await withCanvas(async () => {
    await assert.rejects(renderAgenda({ ...createDefaultAgenda(), logo: 'data:image/png;base64,YQ==' }), /图片无法解码，请重新上传/);
  }, { imageFails: true });
});

test('中文标点不单独落在行首，左括号不落在行末', () => {
  const context = makeContext();
  assert.deepEqual(wrapText(context,'甲乙。',16,8),['甲','乙。']);
  assert.deepEqual(wrapText(context,'甲（乙',16,8),['甲','（乙']);
});
