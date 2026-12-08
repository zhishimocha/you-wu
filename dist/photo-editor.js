/* 有物图片编辑器：仅在用户点击 AI 抠图时加载模型。 */
(() => {
  let aiLibrary;
  const managedInputs = '#addForm input[type=file][name=image],#editProductForm input[type=file][name=image],#photosForm input[type=file][name=photos]';

  const blobToDataUrl = blob => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });

  async function dataUrlToFile(src, name = 'photo.jpg') {
    const blob = await (await fetch(src)).blob();
    return new File([blob], name, { type: blob.type || 'image/jpeg' });
  }

  function replaceInputFile(input, index, file) {
    const files = Array.from(input.files || []);
    files[index] = file;
    const transfer = new DataTransfer();
    files.filter(Boolean).forEach(item => transfer.items.add(item));
    input.files = transfer.files;
    renderSelectedPhotos(input);
  }

  function chooseReplacement(input, index) {
    const picker = document.createElement('input');
    picker.type = 'file';
    picker.accept = 'image/*';
    picker.onchange = () => {
      const file = picker.files?.[0];
      if (file) replaceInputFile(input, index, file);
    };
    picker.click();
  }

  function renderSelectedPhotos(input) {
    input.parentElement?.querySelector(':scope > .yw-photo-list')?.remove();
    const files = Array.from(input.files || []);
    if (!files.length) return;
    const list = document.createElement('div');
    list.className = 'yw-photo-list';
    files.forEach((file, index) => {
      const row = document.createElement('div');
      row.className = 'yw-photo-row';
      const image = document.createElement('img');
      const url = URL.createObjectURL(file);
      image.src = url;
      image.alt = `待保存照片 ${index + 1}`;
      image.onload = () => URL.revokeObjectURL(url);
      const copy = document.createElement('div');
      copy.className = 'yw-photo-copy';
      copy.innerHTML = `<strong>${index === 0 && input.name === 'image' ? '封面预览' : `照片 ${index + 1}`}</strong><small>可保留原图，也可单独编辑</small>`;
      const actions = document.createElement('div');
      actions.className = 'yw-photo-actions';
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.textContent = 'AI 抠图';
      edit.onclick = () => openImageEditor(file, async blob => {
        const edited = new File([blob], file.name.replace(/\.[^.]+$/, '') + '-edited.jpg', { type: 'image/jpeg' });
        replaceInputFile(input, index, edited);
      });
      const replace = document.createElement('button');
      replace.type = 'button';
      replace.className = 'secondary';
      replace.textContent = '更换照片';
      replace.onclick = () => chooseReplacement(input, index);
      actions.append(edit, replace);
      row.append(image, copy, actions);
      list.append(row);
    });
    input.after(list);
  }

  document.addEventListener('change', event => {
    const input = event.target;
    if (input.matches?.(managedInputs)) renderSelectedPhotos(input);
  });

  function detailPhotoEntries(product) {
    return (product.images || [])
      .map((src, index) => ({ src, index }))
      .filter(item => item.src && item.src !== product.image);
  }

  function openPhotoManager(productId) {
    const product = db.products.find(item => item.id === productId);
    if (!product) return;
    const details = detailPhotoEntries(product);
    openModal(modalHead('管理商品图片') + `
      <section class="yw-saved-section">
        <h3>商品封面</h3>
        ${product.image ? `<div class="yw-saved-photo"><img src="${product.image}" alt="${esc(product.name)}封面"><div><strong>当前封面</strong><small>保存后会同步更新库存、图鉴与详情页</small></div><div class="yw-photo-actions"><button type="button" data-action="edit-saved-photo" data-kind="cover" data-product="${product.id}">AI 抠图与美化</button><button type="button" class="secondary" data-action="replace-saved-photo" data-kind="cover" data-product="${product.id}">更换封面</button></div></div>` : `<div class="yw-empty-photo">尚未设置封面</div><button type="button" class="secondary-button" data-action="replace-saved-photo" data-kind="cover" data-product="${product.id}">选择封面</button>`}
      </section>
      <section class="yw-saved-section">
        <h3>详情照片</h3>
        ${details.length ? details.map((item, order) => `<div class="yw-saved-photo"><img src="${item.src}" alt="${esc(product.name)}详情照片${order + 1}"><div><strong>详情照片 ${order + 1}</strong><small>可单独编辑、更换或删除</small></div><div class="yw-photo-actions"><button type="button" data-action="edit-saved-photo" data-kind="detail" data-index="${item.index}" data-product="${product.id}">AI 抠图与美化</button><button type="button" class="secondary" data-action="replace-saved-photo" data-kind="detail" data-index="${item.index}" data-product="${product.id}">更换</button><button type="button" class="danger" data-action="delete-saved-photo" data-index="${item.index}" data-product="${product.id}">删除</button></div></div>`).join('') : '<div class="yw-empty-photo">还没有详情照片</div>'}
        <button type="button" class="secondary-button" data-action="add-photos" data-product="${product.id}">＋ 补充详情照片</button>
      </section>
      <p class="form-note">图片修改不会影响商品档案、规格、库存、购买记录或消耗记录。</p>`);
  }

  async function updateSavedPhoto(button, mode) {
    const product = db.products.find(item => item.id === button.dataset.product);
    if (!product) return;
    const kind = button.dataset.kind;
    const index = Number(button.dataset.index);
    const current = kind === 'cover' ? product.image : product.images[index];
    const applyFile = async file => {
      const next = await compressImage(file);
      if (kind === 'cover') {
        const old = product.image;
        product.image = next;
        product.images = [next, ...(product.images || []).filter(src => src !== old && src !== next)];
      } else if (Number.isInteger(index) && product.images[index]) {
        product.images[index] = next;
      }
      save();
      render();
      openPhotoManager(product.id);
      showToast(kind === 'cover' ? '封面已更新' : '详情照片已更新');
    };
    if (mode === 'edit') {
      if (!current) return;
      const file = await dataUrlToFile(current, kind === 'cover' ? 'cover.jpg' : 'detail.jpg');
      openImageEditor(file, async blob => applyFile(new File([blob], file.name, { type: 'image/jpeg' })));
      return;
    }
    const picker = document.createElement('input');
    picker.type = 'file';
    picker.accept = 'image/*';
    picker.onchange = () => picker.files?.[0] && applyFile(picker.files[0]);
    picker.click();
  }

  function deleteSavedPhoto(button) {
    const product = db.products.find(item => item.id === button.dataset.product);
    const index = Number(button.dataset.index);
    if (!product || !product.images[index] || product.images[index] === product.image) return;
    product.images.splice(index, 1);
    save();
    render();
    openPhotoManager(product.id);
    showToast('详情照片已删除');
  }

  document.addEventListener('click', event => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    if (button.dataset.action === 'manage-product-photos') openPhotoManager(button.dataset.product);
    if (button.dataset.action === 'edit-saved-photo') updateSavedPhoto(button, 'edit');
    if (button.dataset.action === 'replace-saved-photo') updateSavedPhoto(button, 'replace');
    if (button.dataset.action === 'delete-saved-photo') deleteSavedPhoto(button);
  });

  async function openImageEditor(file, apply) {
    const dialog = document.createElement('dialog');
    dialog.className = 'yw-editor';
    dialog.innerHTML = `
      <div class="yw-editor-head"><div><strong>图片编辑</strong><small>原图只在当前设备处理</small></div><button type="button" id="ywClose" aria-label="关闭">×</button></div>
      <div class="yw-original"><img id="ywSource" alt="原图预览"><div id="ywBox" hidden></div></div>
      <div class="yw-inline-actions"><button id="ywSelect" type="button">框选主体</button><button id="ywClear" type="button" class="secondary">清除框选</button></div>
      <p id="ywStatus" class="yw-status">原图已就绪，需要时再加载 AI 模型</p>
      <button type="button" id="ywRun" class="yw-run">AI 抠图</button>
      <canvas id="ywResult" width="900" height="900" hidden></canvas>
      <section class="yw-editor-controls">
        <label>四周留白 <input id="ywPadding" type="range" min="0" max="30" value="12"><span id="ywPaddingValue">12%</span></label>
        <label>换底色 <input id="ywBg" type="color" value="#ffffff"><span>默认白底</span></label>
        <details><summary>主体优化</summary>
          <label><input type="checkbox" id="ywLargest"> 仅保留最大主体</label>
          <label><input type="checkbox" id="ywLight"> 自动补光</label>
          <label>补光强度 <input id="ywLightStrength" type="range" min="0" max="100" value="60"><span>60%</span></label>
          <label><input type="checkbox" id="ywStraighten"> 自动扶正</label>
          <label>旋转微调 <input id="ywRotation" type="range" min="-30" max="30" step=".5" value="0"><span id="ywRotationValue">0°</span></label>
        </details>
        <details><summary>描边与投影</summary>
          <label><input type="checkbox" id="ywStroke"> 描边 <input type="color" id="ywStrokeColor" value="#ffffff"></label>
          <label>描边宽度 <input id="ywStrokeWidth" type="range" min="1" max="15" value="3"><span>3%</span></label>
          <label><input type="checkbox" id="ywShadow"> 投影 <input type="color" id="ywShadowColor" value="#000000"></label>
          <label>投影模糊 <input id="ywShadowSize" type="range" min="1" max="15" value="5"><span>5%</span></label>
          <label>投影强度 <input id="ywShadowOpacity" type="range" min="0" max="100" value="45"><span>45%</span></label>
        </details>
      </section>
      <div class="yw-editor-footer"><button type="button" id="ywOriginal" class="secondary">使用原图</button><button type="button" id="ywApply" disabled>应用图片</button></div>`;
    document.body.append(dialog);
    const $ = id => dialog.querySelector(`#${id}`);
    const source = $('ywSource');
    const result = $('ywResult');
    const objectUrl = URL.createObjectURL(file);
    source.src = objectUrl;
    let cutout = null;
    let selection = null;
    let drawing = false;
    let start = null;
    let busy = false;
    let closed = false;

    const alphaBounds = canvas => {
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let left = canvas.width, top = canvas.height, right = -1, bottom = -1;
      for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) {
        if (data[(y * canvas.width + x) * 4 + 3] > 16) {
          left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
        }
      }
      return right < 0 ? [0, 0, canvas.width, canvas.height] : [left, top, right - left + 1, bottom - top + 1];
    };

    const prepareSubject = bitmap => {
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(bitmap, 0, 0);
      if (selection) {
        const x = Math.floor(selection.x * canvas.width), y = Math.floor(selection.y * canvas.height);
        const right = Math.ceil((selection.x + selection.w) * canvas.width), bottom = Math.ceil((selection.y + selection.h) * canvas.height);
        ctx.clearRect(0, 0, canvas.width, y); ctx.clearRect(0, bottom, canvas.width, canvas.height - bottom);
        ctx.clearRect(0, y, x, bottom - y); ctx.clearRect(right, y, canvas.width - right, bottom - y);
      }
      if ($('ywLargest').checked) {
        const width = Math.min(canvas.width, 600), height = Math.max(1, Math.round(canvas.height * width / canvas.width));
        const mask = document.createElement('canvas'); mask.width = width; mask.height = height;
        const mctx = mask.getContext('2d', { willReadFrequently: true }); mctx.drawImage(canvas, 0, 0, width, height);
        const image = mctx.getImageData(0, 0, width, height), data = image.data, count = width * height;
        const seen = new Uint8Array(count), queue = new Int32Array(count); let best = [];
        for (let i = 0; i < count; i++) {
          if (seen[i] || data[i * 4 + 3] < 32) continue;
          let head = 0, tail = 1; queue[0] = i; seen[i] = 1;
          while (head < tail) {
            const point = queue[head++], x = point % width;
            for (const next of [x ? point - 1 : -1, x < width - 1 ? point + 1 : -1, point - width, point + width]) {
              if (next >= 0 && next < count && !seen[next] && data[next * 4 + 3] >= 32) { seen[next] = 1; queue[tail++] = next; }
            }
          }
          if (tail > best.length) best = queue.slice(0, tail);
        }
        if (best.length) {
          const keep = new Uint8Array(count); best.forEach(point => { keep[point] = 1; });
          for (let i = 0; i < count; i++) data[i * 4 + 3] = keep[i] ? 255 : 0;
          mctx.putImageData(image, 0, 0); ctx.globalCompositeOperation = 'destination-in'; ctx.drawImage(mask, 0, 0, canvas.width, canvas.height); ctx.globalCompositeOperation = 'source-over';
        }
      }
      if ($('ywLight').checked) {
        const image = ctx.getImageData(0, 0, canvas.width, canvas.height), data = image.data, strength = Number($('ywLightStrength').value) / 100;
        for (let i = 0; i < data.length; i += 4) {
          if (!data[i + 3]) continue;
          const light = (.2126 * data[i] + .7152 * data[i + 1] + .0722 * data[i + 2]) / 255;
          const delta = 255 * strength * (.32 * Math.pow(1 - light, 2) * Math.sqrt(light) - .12 * Math.pow(light, 5));
          for (let channel = 0; channel < 3; channel++) data[i + channel] = Math.max(0, Math.min(255, data[i + channel] + delta));
        }
        ctx.putImageData(image, 0, 0);
      }
      return canvas;
    };

    const rotateSubject = canvas => {
      let angle = Number($('ywRotation').value) || 0;
      if ($('ywStraighten').checked) {
        const width = Math.min(320, canvas.width), height = Math.max(1, Math.round(canvas.height * width / canvas.width));
        const sample = document.createElement('canvas'); sample.width = width; sample.height = height;
        const sampleCtx = sample.getContext('2d', { willReadFrequently: true }); sampleCtx.drawImage(canvas, 0, 0, width, height);
        const data = sampleCtx.getImageData(0, 0, width, height).data;
        let count = 0, sumX = 0, sumY = 0, sumXX = 0, sumYY = 0, sumXY = 0;
        for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
          if (data[(y * width + x) * 4 + 3] < 128) continue;
          count++; sumX += x; sumY += y; sumXX += x * x; sumYY += y * y; sumXY += x * y;
        }
        if (count) {
          const varianceX = sumXX / count - Math.pow(sumX / count, 2), varianceY = sumYY / count - Math.pow(sumY / count, 2);
          const covariance = sumXY / count - sumX * sumY / Math.pow(count, 2);
          const confidence = Math.hypot(varianceX - varianceY, 2 * covariance) / Math.max(1, varianceX + varianceY);
          if (confidence > .12) {
            const principal = .5 * Math.atan2(2 * covariance, varianceX - varianceY) * 180 / Math.PI;
            const correction = -principal + Math.round(principal / 90) * 90;
            if (Math.abs(correction) <= 18) angle += correction;
          }
        }
      }
      if (Math.abs(angle) < .15) return canvas;
      const radians = angle * Math.PI / 180;
      const rotated = document.createElement('canvas');
      rotated.width = Math.ceil(Math.abs(canvas.width * Math.cos(radians)) + Math.abs(canvas.height * Math.sin(radians)));
      rotated.height = Math.ceil(Math.abs(canvas.width * Math.sin(radians)) + Math.abs(canvas.height * Math.cos(radians)));
      const ctx = rotated.getContext('2d'); ctx.translate(rotated.width / 2, rotated.height / 2); ctx.rotate(radians); ctx.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
      return rotated;
    };

    const redraw = () => {
      if (!cutout || closed) return;
      let subject = rotateSubject(prepareSubject(cutout));
      result.width = 900; result.height = 900;
      const ctx = result.getContext('2d');
      ctx.fillStyle = $('ywBg').value; ctx.fillRect(0, 0, 900, 900);
      const [x, y, width, height] = alphaBounds(subject);
      const padding = Number($('ywPadding').value) / 100;
      const scale = Math.min(900 * (1 - padding * 2) / width, 900 * (1 - padding * 2) / height);
      const drawWidth = width * scale, drawHeight = height * scale, drawX = (900 - drawWidth) / 2, drawY = (900 - drawHeight) / 2;
      const layer = document.createElement('canvas'); layer.width = Math.max(1, Math.round(drawWidth)); layer.height = Math.max(1, Math.round(drawHeight));
      layer.getContext('2d').drawImage(subject, x, y, width, height, 0, 0, layer.width, layer.height);
      if ($('ywStroke').checked) {
        const silhouette = document.createElement('canvas'); silhouette.width = layer.width; silhouette.height = layer.height;
        const sctx = silhouette.getContext('2d'); sctx.drawImage(layer, 0, 0); sctx.globalCompositeOperation = 'source-in'; sctx.fillStyle = $('ywStrokeColor').value; sctx.fillRect(0, 0, silhouette.width, silhouette.height);
        const radius = Number($('ywStrokeWidth').value) / 100 * Math.min(drawWidth, drawHeight);
        for (let i = 0; i < 48; i++) { const angle = i * Math.PI / 24; ctx.drawImage(silhouette, drawX + Math.cos(angle) * radius, drawY + Math.sin(angle) * radius, drawWidth, drawHeight); }
      }
      if ($('ywShadow').checked) {
        ctx.shadowColor = $('ywShadowColor').value + Math.round(Number($('ywShadowOpacity').value) * 2.55).toString(16).padStart(2, '0');
        ctx.shadowBlur = Number($('ywShadowSize').value) / 100 * Math.min(drawWidth, drawHeight); ctx.shadowOffsetY = ctx.shadowBlur * .4;
      }
      ctx.drawImage(layer, drawX, drawY, drawWidth, drawHeight);
      result.hidden = false; $('ywApply').disabled = false;
    };

    const close = () => dialog.close();
    dialog.addEventListener('close', () => { closed = true; cutout?.close(); URL.revokeObjectURL(objectUrl); dialog.remove(); });
    $('ywClose').onclick = close;
    $('ywOriginal').onclick = close;
    $('ywApply').onclick = () => result.toBlob(async blob => { if (blob && !closed) { await apply(blob); close(); } }, 'image/jpeg', .92);
    $('ywRun').onclick = async () => {
      if (busy) return;
      busy = true; $('ywRun').disabled = true; $('ywApply').disabled = true;
      try {
        $('ywStatus').textContent = '正在加载 AI 模型，首次使用需要一点时间…';
        const library = await (aiLibrary ??= import('https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.7.0/+esm'));
        if (closed) return;
        const blob = await library.removeBackground(file, {
          model: 'isnet_quint8', output: { type: 'foreground', format: 'image/png' },
          progress: (key, current, total) => { if (!closed) $('ywStatus').textContent = `AI 处理中 ${total ? Math.round(current / total * 100) + '%' : ''}`; }
        });
        if (closed) return;
        cutout?.close(); cutout = await createImageBitmap(blob); redraw();
        $('ywStatus').textContent = '抠图完成，可继续调整效果';
      } catch (error) {
        aiLibrary = undefined;
        if (!closed) $('ywStatus').textContent = '抠图失败，请重试或使用原图';
      } finally {
        busy = false; if (!closed) $('ywRun').disabled = false;
      }
    };
    dialog.addEventListener('input', event => {
      if (event.target === $('ywPadding')) $('ywPaddingValue').textContent = `${event.target.value}%`;
      if (event.target === $('ywRotation')) $('ywRotationValue').textContent = `${event.target.value}°`;
      redraw();
    });
    dialog.addEventListener('change', redraw);
    $('ywSelect').onclick = () => { drawing = !drawing; source.style.touchAction = drawing ? 'none' : 'auto'; $('ywSelect').textContent = drawing ? '完成框选' : '框选主体'; };
    $('ywClear').onclick = () => { selection = null; $('ywBox').hidden = true; redraw(); };
    const point = event => { const rect = source.getBoundingClientRect(); return { x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)), y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)) }; };
    source.onpointerdown = event => { if (!drawing) return; event.preventDefault(); start = point(event); source.setPointerCapture(event.pointerId); };
    source.onpointermove = event => {
      if (!start) return;
      const end = point(event); selection = { x: Math.min(start.x, end.x), y: Math.min(start.y, end.y), w: Math.abs(start.x - end.x), h: Math.abs(start.y - end.y) };
      const box = $('ywBox'); box.hidden = false; Object.assign(box.style, { left: `${selection.x * 100}%`, top: `${selection.y * 100}%`, width: `${selection.w * 100}%`, height: `${selection.h * 100}%` });
    };
    source.onpointerup = () => { start = null; if (selection && (selection.w < .01 || selection.h < .01)) $('ywClear').click(); redraw(); };
    source.onpointercancel = () => { start = null; };
    dialog.showModal();
  }

  window.YWPhotos = { openPhotoManager, openImageEditor };
})();
