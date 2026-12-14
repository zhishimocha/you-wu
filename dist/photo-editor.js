/* 有物照片预览与管理。 */
(() => {
  const managedInputs = '#addForm input[type=file][name=image],#editProductForm input[type=file][name=image],#photosForm input[type=file][name=photos]';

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
      copy.innerHTML = `<strong>${index === 0 && input.name === 'image' ? '封面预览' : `照片 ${index + 1}`}</strong><small>可保留原图，也可单独更换</small>`;
      const actions = document.createElement('div');
      actions.className = 'yw-photo-actions';
      const replace = document.createElement('button');
      replace.type = 'button';
      replace.className = 'secondary';
      replace.textContent = '更换照片';
      replace.onclick = () => chooseReplacement(input, index);
      actions.append(replace);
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
        <h3>详情照片</h3>
        ${details.length ? details.map((item, order) => `<div class="yw-saved-photo"><img src="${item.src}" alt="${esc(product.name)}详情照片${order + 1}"><div><strong>详情照片 ${order + 1}</strong><small>可单独更换或删除</small></div><div class="yw-photo-actions"><button type="button" class="secondary" data-action="replace-saved-photo" data-kind="detail" data-index="${item.index}" data-product="${product.id}">更换</button><button type="button" class="danger" data-action="delete-saved-photo" data-index="${item.index}" data-product="${product.id}">删除</button></div></div>`).join('') : '<div class="yw-empty-photo">还没有详情照片</div>'}
        <button type="button" class="secondary-button" data-action="add-photos" data-product="${product.id}">＋ 补充详情照片</button>
      </section>
      <p class="form-note">图片修改不会影响商品档案、规格、库存、购买记录或消耗记录。</p>`);
  }

  async function updateSavedPhoto(button) {
    const product = db.products.find(item => item.id === button.dataset.product);
    if (!product) return;
    const kind = button.dataset.kind;
    const index = Number(button.dataset.index);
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
      if (button.dataset.return === 'detail') openDetail(product.id); else openPhotoManager(product.id);
      showToast(kind === 'cover' ? '封面已更新' : '详情照片已更新');
    };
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
    if (button.dataset.action === 'replace-saved-photo') updateSavedPhoto(button);
    if (button.dataset.action === 'delete-saved-photo') deleteSavedPhoto(button);
  });

  window.YWPhotos = { openPhotoManager };
})();
