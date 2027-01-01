import test from 'node:test';
import assert from 'node:assert/strict';
import { GL_PRESETS, getGLPreset, storyNamesToGlossary, buildGLTranslationPrompts } from '../js/gl-presets.js';

test('GL_PRESETS có đủ 4 bối cảnh Bách hợp Trung -> Việt', () => {
  assert.equal(GL_PRESETS.length, 4);
  assert.equal(getGLPreset('gl_hien_dai').id, 'gl_hien_dai');
  assert.equal(getGLPreset('gl_co_dai').id, 'gl_co_dai');
  assert.equal(getGLPreset('gl_tu_tien').id, 'gl_tu_tien');
  assert.equal(getGLPreset('khong_ton_tai').id, 'gl_hien_dai');
});

test('storyNamesToGlossary chuyển đúng Sổ tay tên riêng của LilyEditor', () => {
  const story = {
    names: {
      items: [
        { name: 'Lâm Thanh Thiển', goc: '林清浅', kind: 'nv', aka: ['Thanh Thiển'], note: 'Nữ chính, xưng tôi/chị' },
        { name: 'Bắc Thành', goc: '北城', kind: 'dd', aka: [], note: '' },
      ],
    },
  };
  const g = storyNamesToGlossary(story);
  assert.equal(g.length, 2);
  assert.deepEqual(g[0], {
    source_term: '林清浅',
    target_term: 'Lâm Thanh Thiển',
    category: 'character',
    notes: 'Tên gọi khác: Thanh Thiển · Nữ chính, xưng tôi/chị',
  });
  assert.equal(g[1].category, 'location');
});

test('buildGLTranslationPrompts ghép đủ văn phong, ghi chú bộ truyện và sổ tay', () => {
  const story = {
    title: 'Trăng trên sông',
    glStyle: 'gl_co_dai',
    storyNotes: 'Ngôi thứ 3, xưng hô ta - nàng.',
    names: { items: [{ name: 'Lâm Tuyết', goc: '林雪', kind: 'nv', note: 'Sư tỷ' }] },
  };
  const ch = { titleGoc: '第1章 相遇', goc: '林雪站在窗边。\n\n细雨绵绵。' };
  const { systemPrompt, userPrompt } = buildGLTranslationPrompts(story, ch);
  assert.match(systemPrompt, /CỔ ĐẠI/);
  assert.match(systemPrompt, /Ngôi thứ 3, xưng hô ta - nàng/);
  assert.match(systemPrompt, /林雪 => Lâm Tuyết/);
  assert.match(userPrompt, /林雪站在窗边/);
});
