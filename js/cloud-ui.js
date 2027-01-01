// Giao diện cài đặt và bảng điều khiển Dịch nền Cloud / Antigravity Neon trong LilyEditor.
import { esc, sheet, toast } from './ui.js';
import { checkCloudHealth, enqueueChaptersToCloud, syncResultsFromCloud } from './cloud-queue.js';

export function cloudSettingsSheet(settings, save, onClose) {
  const s = sheet(`<h3>Cài đặt Dịch nền (Cloud / Antigravity)</h3>
    <p class="small muted">Kết nối LilyEditor với Cloudflare Worker của bạn để đẩy chương lên hàng đợi, tắt điện thoại vẫn tự dịch bằng PC Worker (Antigravity / Gemini 4 Neon).</p>
    <div class="alert c-health"><div class="grow">Đang kiểm tra kết nối…</div></div>
    <div class="field"><label>Địa chỉ Cloudflare Worker</label><input class="inp" type="url" name="cloudUrl" placeholder="https://ai-novel-translator.xxx.workers.dev" value="${esc(settings.cloudUrl || '')}"></div>
    <div class="field"><label>Mật khẩu ứng dụng (APP_PASSWORD, nếu có đặt)</label><input class="inp" type="password" name="cloudToken" placeholder="Để trống nếu không đặt" value="${esc(settings.cloudToken || '')}"></div>
    <div class="row">
      <button class="btn" data-a="test">Kiểm tra kết nối</button>
      <button class="btn pri" data-a="ok">Xong</button>
    </div>`, { onClose });

  const refreshHealth = async () => {
    const box = s.el.querySelector('.c-health');
    box.innerHTML = '<div class="grow">Đang kiểm tra kết nối…</div>';
    const h = await checkCloudHealth(settings);
    if (!h.configured) {
      box.innerHTML = '<div class="grow">Chưa điền địa chỉ Cloudflare Worker. Xem hướng dẫn triển khai ở thư mục <code>cloud-worker/</code> và <code>pc-worker/</code>.</div>';
    } else if (!h.ok) {
      box.innerHTML = `<div class="grow">⚠ Không kết nối được: ${esc(h.error || 'kiểm tra lại URL')}</div>`;
    } else {
      const w = h.onlineWorkers[0];
      box.innerHTML = `<div class="grow">✓ Đã kết nối Cloudflare Worker · ${w ? `<b>PC Worker (${esc(w.model)}) đang Online</b>` : 'PC Worker đang Offline (chương gửi lên sẽ nằm sẵn trong hàng đợi)'}</div>`;
    }
  };

  s.el.addEventListener('input', (e) => {
    const { name, value } = e.target;
    if (name === 'cloudUrl' || name === 'cloudToken') {
      settings[name] = value.trim();
      save();
    }
  });
  s.el.querySelector('[data-a=test]').onclick = refreshHealth;
  s.el.querySelector('[data-a=ok]').onclick = s.close;
  refreshHealth();
}

export function cloudQueueSheet({ story, chapters, allChapters, settings, saveSettings, updateStory, saveResult, changed }) {
  let busy = false;
  let status = null;
  let health = null;

  const s = sheet(`<h3>Dịch nền (Cloud / Antigravity)</h3>
    <p class="small muted">${esc(story.title)} · Chuyên Bách hợp Trung → Việt</p>
    <div class="cq-body"></div>`);
  const body = s.el.querySelector('.cq-body');

  const render = () => {
    const workerInfo = !health
      ? '<div class="alert"><div class="grow">Đang kiểm tra Cloudflare Worker…</div></div>'
      : !health.configured
        ? '<div class="alert warn">⚠<div class="grow">Chưa thiết lập địa chỉ Cloudflare Worker.</div><button class="btn sm" data-a="cfg">Cài đặt</button></div>'
        : !health.ok
          ? `<div class="alert warn">⚠<div class="grow">Không kết nối được: ${esc(health.error || '')}</div><button class="btn sm" data-a="cfg">Cài đặt</button></div>`
          : `<div class="alert"><div class="grow">✓ Cloudflare sẵn sàng · ${health.onlineWorkers.length ? `<b>${esc(health.onlineWorkers[0].model || 'Gemini 4 Neon')} đang Online</b>` : 'PC Worker đang Offline (chương sẽ chờ trong hàng đợi)'}</div></div>`;

    const statsHtml = status
      ? `<div class="card small">
          <b>Tiến độ trên Cloud:</b> ${status.done}/${status.total} chương đã dịch xong
          ${status.translating ? ` · ⚡ ${status.translating} đang dịch` : ''}
          ${status.queued ? ` · ⏳ ${status.queued} chờ trong hàng đợi` : ''}
          ${status.error ? ` · ⚠ ${status.error} lỗi` : ''}
          ${status.imported ? `<div style="margin-top:4px;color:var(--ok)">✓ Vừa nhận ${status.imported} bản dịch mới về LilyEditor!</div>` : ''}
        </div>`
      : '';

    const canSend = health?.ok && !busy && chapters.length > 0;
    const canPull = health?.ok && !busy && !!story.cloudNovelId;

    body.innerHTML = `${workerInfo}${statsHtml}
      <p class="small muted">Sẽ tự động gửi kèm <b>Bối cảnh Bách hợp</b>, <b>Ghi chú bộ truyện</b> và <b>Sổ tay tên riêng</b> (${story.names?.items?.length || 0} mục). Sau khi bấm gửi, bạn có thể tắt điện thoại — PC Worker sẽ tự dịch và lưu trên cloud.</p>
      <div class="row">
        <button class="btn pri" data-a="push" ${canSend ? '' : 'disabled'}>${busy ? 'Đang xử lý…' : `Đẩy ${chapters.length} chương chưa dịch lên Cloud`}</button>
        <button class="btn" data-a="pull" ${canPull ? '' : 'disabled'}>Nhận bản dịch về máy</button>
        <button class="btn" data-a="cfg">Cài đặt</button>
      </div>`;
  };

  const refresh = async () => {
    health = await checkCloudHealth(settings);
    if (health.ok && story.cloudNovelId) {
      try {
        status = await syncResultsFromCloud({ settings, story, localChapters: allChapters, saveResult });
        if (status?.imported) changed();
      } catch {
        // ignore
      }
    }
    render();
  };

  s.el.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (!a) return;
    if (a === 'cfg') return cloudSettingsSheet(settings, saveSettings, refresh);
    if (a === 'push') {
      busy = true;
      render();
      try {
        const res = await enqueueChaptersToCloud({ settings, story, chapters, updateStory });
        toast(res.importedCount ? `Đã đẩy ${res.importedCount} chương vào hàng đợi Cloud! Bạn có thể tắt điện thoại.` : 'Đã bật lại hàng đợi dịch trên Cloud!');
        await refresh();
      } catch (err) {
        toast(err.message);
      } finally {
        busy = false;
        render();
      }
    }
    if (a === 'pull') {
      busy = true;
      render();
      try {
        status = await syncResultsFromCloud({ settings, story, localChapters: allChapters, saveResult });
        if (status?.imported) {
          toast(`Đã nhận ${status.imported} chương dịch xong về LilyEditor!`);
          changed();
        } else {
          toast('Chưa có bản dịch mới nào trên Cloud.');
        }
      } catch (err) {
        toast(err.message);
      } finally {
        busy = false;
        render();
      }
    }
  });

  render();
  refresh();
}
