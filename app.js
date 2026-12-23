(() => {
  'use strict';

  const CATEGORIES = ['站姿', '坐姿', '躺姿', '蹲姿', '特写'];
  const DB_NAME = 'PoseCollectorDB';
  const DB_VERSION = 1;
  const STORE_NAME = 'poses';
  const THEME_KEY = 'pose_collector_theme';
  const SEED_IMPORTED_KEY = 'pose_collector_imported_batches';

  // 应用状态
  const state = {
    db: null,
    items: [],             // 全量记录 { id, category, note, imageBlob, mimeType, width, height, fileName, createdAt }
    filteredItems: [],     // 当前视图可见记录
    objectUrls: new Map(), // id -> ObjectURL
    currentCategory: 'all',
    searchQuery: '',
    sortOrder: 'newest',   // 'newest' | 'oldest'
    // 上传弹窗状态
    pendingFiles: [],      // { id, file, url, width, height }
    uploadCategory: '站姿',
    // 编辑弹窗状态
    editingId: null,
    editCategory: '站姿',
    // 灯箱状态
    lightboxIndex: -1,
    lbScale: 1,
    lbX: 0,
    lbY: 0,
    lbFlipX: false,
    lbRotate: 0,
    lbDragging: false,
    lbMoved: false,
    dragStartX: 0,
    dragStartY: 0,
    dragOriginX: 0,
    dragOriginY: 0,
    // 全局拖放计数
    globalDragDepth: 0,
  };

  // DOM 缓存
  const el = {
    totalCountLabel: document.getElementById('totalCountLabel'),
    brandHome: document.getElementById('brandHome'),
    tabBtns: Array.from(document.querySelectorAll('.tab-btn')),
    searchWrap: document.getElementById('searchWrap'),
    searchToggleBtn: document.getElementById('searchToggleBtn'),
    searchInput: document.getElementById('searchInput'),
    uploadOpenBtn: document.getElementById('uploadOpenBtn'),
    emptyUploadBtn: document.getElementById('emptyUploadBtn'),
    moreMenuBtn: document.getElementById('moreMenuBtn'),
    moreMenu: document.getElementById('moreMenu'),
    sortToggleBtn: document.getElementById('sortToggleBtn'),
    themeToggleBtn: document.getElementById('themeToggleBtn'),
    exportBtn: document.getElementById('exportBtn'),
    importBtn: document.getElementById('importBtn'),
    importInput: document.getElementById('importInput'),

    toolbarMeta: document.getElementById('toolbarMeta'),
    filterSummary: document.getElementById('filterSummary'),
    clearSearchBtn: document.getElementById('clearSearchBtn'),
    galleryGrid: document.getElementById('galleryGrid'),
    emptyState: document.getElementById('emptyState'),
    emptyTitle: document.getElementById('emptyTitle'),
    emptyDesc: document.getElementById('emptyDesc'),

    globalDropOverlay: document.getElementById('globalDropOverlay'),
    dropCategoryHint: document.getElementById('dropCategoryHint'),

    // 上传弹窗
    uploadModal: document.getElementById('uploadModal'),
    uploadCloseBtn: document.getElementById('uploadCloseBtn'),
    uploadCancelBtn: document.getElementById('uploadCancelBtn'),
    uploadSubmitBtn: document.getElementById('uploadSubmitBtn'),
    uploadCategoryGroup: document.getElementById('uploadCategoryGroup'),
    modalDropZone: document.getElementById('modalDropZone'),
    fileInput: document.getElementById('fileInput'),
    pendingPreviewWrap: document.getElementById('pendingPreviewWrap'),
    pendingCountText: document.getElementById('pendingCountText'),
    pendingGrid: document.getElementById('pendingGrid'),
    clearPendingBtn: document.getElementById('clearPendingBtn'),
    noteInput: document.getElementById('noteInput'),

    // 编辑弹窗
    editModal: document.getElementById('editModal'),
    editCloseBtn: document.getElementById('editCloseBtn'),
    editCancelBtn: document.getElementById('editCancelBtn'),
    editSaveBtn: document.getElementById('editSaveBtn'),
    editDeleteBtn: document.getElementById('editDeleteBtn'),
    editThumb: document.getElementById('editThumb'),
    editMetaText: document.getElementById('editMetaText'),
    editCategoryGroup: document.getElementById('editCategoryGroup'),
    editNoteInput: document.getElementById('editNoteInput'),

    // 灯箱
    lightbox: document.getElementById('lightbox'),
    lbStage: document.getElementById('lbStage'),
    lbImage: document.getElementById('lbImage'),
    lbCategory: document.getElementById('lbCategory'),
    lbNote: document.getElementById('lbNote'),
    lbDims: document.getElementById('lbDims'),
    lbCounter: document.getElementById('lbCounter'),
    lbPrevBtn: document.getElementById('lbPrevBtn'),
    lbNextBtn: document.getElementById('lbNextBtn'),
    lbCloseBtn: document.getElementById('lbCloseBtn'),
    lbEditBtn: document.getElementById('lbEditBtn'),
    lbDownloadBtn: document.getElementById('lbDownloadBtn'),
    lbDeleteBtn: document.getElementById('lbDeleteBtn'),
    lbZoomOutBtn: document.getElementById('lbZoomOutBtn'),
    lbZoomInBtn: document.getElementById('lbZoomInBtn'),
    lbZoomLabel: document.getElementById('lbZoomLabel'),
    lbResetBtn: document.getElementById('lbResetBtn'),
    lbFlipBtn: document.getElementById('lbFlipBtn'),
    lbRotateBtn: document.getElementById('lbRotateBtn'),

    toastContainer: document.getElementById('toastContainer'),
  };

  /* ========== IndexedDB 操作 ========== */
  function openDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
          store.createIndex('category', 'category', { unique: false });
          store.createIndex('createdAt', 'createdAt', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  function dbGetAll() {
    return new Promise((resolve, reject) => {
      const tx = state.db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  function dbPutMany(records) {
    return new Promise((resolve, reject) => {
      const tx = state.db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      records.forEach((rec) => store.put(rec));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  function dbPut(record) {
    return dbPutMany([record]);
  }

  function dbDelete(id) {
    return new Promise((resolve, reject) => {
      const tx = state.db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  /* ========== 工具函数 ========== */
  function uid() {
    return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 9);
  }

  function showToast(msg, duration = 2200) {
    const div = document.createElement('div');
    div.className = 'toast';
    div.textContent = msg;
    el.toastContainer.appendChild(div);
    setTimeout(() => {
      div.style.opacity = '0';
      div.style.transition = 'opacity 0.2s ease';
      setTimeout(() => div.remove(), 220);
    }, duration);
  }

  function getImageUrl(item) {
    if (state.objectUrls.has(item.id)) {
      return state.objectUrls.get(item.id);
    }
    const url = URL.createObjectURL(item.imageBlob);
    state.objectUrls.set(item.id, url);
    return url;
  }

  function revokeItemUrl(id) {
    const url = state.objectUrls.get(id);
    if (url) {
      URL.revokeObjectURL(url);
      state.objectUrls.delete(id);
    }
  }

  function getImageDimensions(url) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
      img.onerror = () => resolve({ width: 0, height: 0 });
      img.src = url;
    });
  }

  function formatDate(ts) {
    const d = new Date(ts);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }

  async function dataUrlToBlob(dataUrl) {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx !== -1 && dataUrl.slice(0, commaIdx).includes(';base64')) {
      const header = dataUrl.slice(0, commaIdx);
      const mimeMatch = header.match(/data:([^;]+);base64/);
      const mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
      const binary = atob(dataUrl.slice(commaIdx + 1));
      const len = binary.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      return new Blob([bytes], { type: mime });
    }
    const res = await fetch(dataUrl);
    return res.blob();
  }

  function getDefaultUploadCategory() {
    return state.currentCategory === 'all' ? '站姿' : state.currentCategory;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* ========== 主题 ========== */
  function initTheme() {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'dark') {
      document.documentElement.setAttribute('data-theme', 'dark');
    }
    updateThemeBtnText();
  }

  function toggleTheme() {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    if (isDark) {
      document.documentElement.removeAttribute('data-theme');
      localStorage.setItem(THEME_KEY, 'light');
    } else {
      document.documentElement.setAttribute('data-theme', 'dark');
      localStorage.setItem(THEME_KEY, 'dark');
    }
    updateThemeBtnText();
  }

  function updateThemeBtnText() {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    el.themeToggleBtn.querySelector('span').textContent = isDark ? '浅色模式' : '深色模式';
  }

  /* ========== 渲染逻辑 ========== */
  function updateCounts() {
    const counts = { all: state.items.length };
    CATEGORIES.forEach((c) => { counts[c] = 0; });
    state.items.forEach((item) => {
      if (counts[item.category] !== undefined) {
        counts[item.category] += 1;
      }
    });

    el.totalCountLabel.textContent = String(counts.all);
    document.querySelectorAll('.tab-count[data-count]').forEach((badge) => {
      const key = badge.dataset.count;
      badge.textContent = counts[key] ?? 0;
    });
  }

  function computeFiltered() {
    const q = state.searchQuery.trim().toLowerCase();
    let list = state.items.filter((item) => {
      if (state.currentCategory !== 'all' && item.category !== state.currentCategory) {
        return false;
      }
      if (q) {
        const hay = `${item.note || ''} ${item.fileName || ''} ${item.category}`.toLowerCase();
        return hay.includes(q);
      }
      return true;
    });

    list.sort((a, b) => {
      return state.sortOrder === 'newest'
        ? b.createdAt - a.createdAt
        : a.createdAt - b.createdAt;
    });

    state.filteredItems = list;
  }

  function renderGallery() {
    updateCounts();
    computeFiltered();

    // 更新 Tab 高亮
    el.tabBtns.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.category === state.currentCategory);
    });

    // 搜索状态栏
    const hasSearch = state.searchQuery.trim().length > 0;
    if (hasSearch) {
      el.toolbarMeta.classList.remove('hidden');
      el.filterSummary.textContent = `找到 ${state.filteredItems.length} 张匹配「${state.searchQuery.trim()}」的姿势图`;
    } else {
      el.toolbarMeta.classList.add('hidden');
    }

    // 空状态判断
    if (state.filteredItems.length === 0) {
      el.galleryGrid.innerHTML = '';
      el.emptyState.classList.remove('hidden');

      if (hasSearch) {
        el.emptyTitle.textContent = '没有找到匹配的姿势图';
        el.emptyDesc.textContent = '试试换个关键词，或清除搜索查看当前分类全部图片';
        el.emptyUploadBtn.classList.add('hidden');
      } else if (state.currentCategory === 'all') {
        el.emptyTitle.textContent = '静候你的第一张灵感参考';
        el.emptyDesc.innerHTML = '点击上传，或直接拖入图片、按 <kbd>Ctrl</kbd>+<kbd>V</kbd> 粘贴';
        el.emptyUploadBtn.classList.remove('hidden');
      } else {
        el.emptyTitle.textContent = `「${state.currentCategory}」暂时还是空的`;
        el.emptyDesc.innerHTML = `添加第一张${state.currentCategory}参考，支持拖拽与 <kbd>Ctrl</kbd>+<kbd>V</kbd> 粘贴`;
        el.emptyUploadBtn.classList.remove('hidden');
      }
      return;
    }

    el.emptyState.classList.add('hidden');
    const frag = document.createDocumentFragment();

    state.filteredItems.forEach((item, idx) => {
      const card = document.createElement('article');
      card.className = 'pose-card';
      card.dataset.id = item.id;

      const url = getImageUrl(item);
      const noteText = item.note ? escapeHtml(item.note) : '';
      const altText = item.note || `${item.category}参考图`;

      card.innerHTML = `
        <img src="${url}" alt="${escapeHtml(altText)}" loading="lazy" decoding="async">
        <div class="card-overlay">
          <div class="card-top-row">
            <span class="cat-glass">${escapeHtml(item.category)}</span>
            <div class="card-actions">
              <button type="button" class="card-action-btn" data-action="edit" title="编辑">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M12 20h9"/>
                  <path d="M16.5 3.5a2.12 2.12 0 113 3L7 19l-4 1 1-4L16.5 3.5z"/>
                </svg>
              </button>
              <button type="button" class="card-action-btn danger" data-action="delete" title="删除">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                  <polyline points="3 6 5 6 21 6"/>
                  <path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/>
                </svg>
              </button>
            </div>
          </div>
          ${noteText ? `<span class="card-note-overlay" title="${noteText}">${noteText}</span>` : ''}
        </div>
      `;

      // 点击卡片放大（忽略悬浮按钮点击）
      card.addEventListener('click', (e) => {
        const actionBtn = e.target.closest('[data-action]');
        if (actionBtn) {
          e.stopPropagation();
          const action = actionBtn.dataset.action;
          if (action === 'edit') openEditModal(item.id);
          if (action === 'delete') deleteItem(item.id);
          return;
        }
        openLightbox(idx);
      });

      frag.appendChild(card);
    });

    el.galleryGrid.innerHTML = '';
    el.galleryGrid.appendChild(frag);
  }

  /* ========== 上传弹窗与文件处理 ========== */
  function setUploadCategory(cat) {
    state.uploadCategory = CATEGORIES.includes(cat) ? cat : '站姿';
    el.uploadCategoryGroup.querySelectorAll('.pill-choice').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.value === state.uploadCategory);
    });
  }

  function openUploadModal(initialFiles = null) {
    if (el.uploadModal.classList.contains('hidden')) {
      setUploadCategory(getDefaultUploadCategory());
      el.noteInput.value = '';
      el.uploadModal.classList.remove('hidden');
    }
    if (initialFiles && initialFiles.length > 0) {
      addFilesToPending(initialFiles);
    }
    renderPending();
  }

  function closeUploadModal() {
    el.uploadModal.classList.add('hidden');
    clearPendingFiles();
    el.fileInput.value = '';
  }

  function clearPendingFiles() {
    state.pendingFiles.forEach((pf) => URL.revokeObjectURL(pf.url));
    state.pendingFiles = [];
    renderPending();
  }

  async function addFilesToPending(fileList) {
    const files = Array.from(fileList).filter((f) => f && f.type && f.type.startsWith('image/'));
    if (files.length === 0) {
      showToast('请选择有效的图片文件');
      return;
    }

    for (const file of files) {
      const url = URL.createObjectURL(file);
      const dims = await getImageDimensions(url);
      state.pendingFiles.push({
        id: uid(),
        file,
        url,
        width: dims.width,
        height: dims.height,
      });
    }
    renderPending();
  }

  function renderPending() {
    const count = state.pendingFiles.length;
    el.uploadSubmitBtn.disabled = count === 0;
    el.uploadSubmitBtn.textContent = count > 0 ? `保存 (${count})` : '保存';

    if (count === 0) {
      el.pendingPreviewWrap.classList.add('hidden');
      el.pendingGrid.innerHTML = '';
      return;
    }

    el.pendingPreviewWrap.classList.remove('hidden');
    el.pendingCountText.textContent = `已选择 ${count} 张图片`;
    el.pendingGrid.innerHTML = '';

    state.pendingFiles.forEach((pf) => {
      const div = document.createElement('div');
      div.className = 'pending-item';
      div.innerHTML = `
        <img src="${pf.url}" alt="待上传预览">
        <button type="button" class="pending-remove" title="移除">×</button>
      `;
      div.querySelector('.pending-remove').addEventListener('click', () => {
        URL.revokeObjectURL(pf.url);
        state.pendingFiles = state.pendingFiles.filter((x) => x.id !== pf.id);
        renderPending();
      });
      el.pendingGrid.appendChild(div);
    });
  }

  async function submitUpload() {
    if (state.pendingFiles.length === 0) return;

    const note = el.noteInput.value.trim();
    const category = state.uploadCategory;
    const baseTime = Date.now();

    const records = state.pendingFiles.map((pf, idx) => ({
      id: uid(),
      category,
      note,
      imageBlob: pf.file,
      mimeType: pf.file.type || 'image/png',
      width: pf.width,
      height: pf.height,
      fileName: pf.file.name || `pose_${baseTime + idx}.png`,
      createdAt: baseTime + idx,
    }));

    el.uploadSubmitBtn.disabled = true;
    try {
      await dbPutMany(records);
      state.items.push(...records);
      closeUploadModal();
      renderGallery();
      showToast(`已保存 ${records.length} 张「${category}」姿势图`);
    } catch (err) {
      console.error('保存失败:', err);
      el.uploadSubmitBtn.disabled = false;
      showToast('保存失败，请检查浏览器存储空间');
    }
  }

  /* ========== 编辑与删除 ========== */
  function setEditCategory(cat) {
    state.editCategory = CATEGORIES.includes(cat) ? cat : '站姿';
    el.editCategoryGroup.querySelectorAll('.pill-choice').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.value === state.editCategory);
    });
  }

  function openEditModal(id) {
    const item = state.items.find((x) => x.id === id);
    if (!item) return;

    state.editingId = id;
    el.editThumb.src = getImageUrl(item);
    const dimStr = item.width && item.height ? `${item.width} × ${item.height}` : '未知尺寸';
    el.editMetaText.innerHTML = `
      <div>${escapeHtml(item.fileName || '未命名图片')}</div>
      <div>${dimStr}</div>
      <div>${formatDate(item.createdAt)}</div>
    `;
    setEditCategory(item.category);
    el.editNoteInput.value = item.note || '';
    el.editModal.classList.remove('hidden');
  }

  function closeEditModal() {
    state.editingId = null;
    el.editModal.classList.add('hidden');
  }

  async function saveEdit() {
    if (!state.editingId) return;
    const item = state.items.find((x) => x.id === state.editingId);
    if (!item) return;

    const updated = {
      ...item,
      category: state.editCategory,
      note: el.editNoteInput.value.trim(),
    };

    try {
      await dbPut(updated);
      const idx = state.items.findIndex((x) => x.id === updated.id);
      if (idx !== -1) state.items[idx] = updated;
      closeEditModal();
      renderGallery();
      // 如果灯箱打开，同步更新灯箱显示
      if (!el.lightbox.classList.contains('hidden')) {
        const newIdx = state.filteredItems.findIndex((x) => x.id === updated.id);
        if (newIdx !== -1) {
          state.lightboxIndex = newIdx;
          updateLightboxInfo();
        } else {
          closeLightbox();
        }
      }
      showToast('已更新姿势信息');
    } catch (err) {
      console.error('更新失败:', err);
      showToast('更新失败，请重试');
    }
  }

  async function deleteItem(id) {
    const item = state.items.find((x) => x.id === id);
    if (!item) return;
    const confirmed = window.confirm('确定要删除这张姿势图吗？删除后无法恢复。');
    if (!confirmed) return;

    try {
      await dbDelete(id);
      revokeItemUrl(id);
      state.items = state.items.filter((x) => x.id !== id);
      const wasLightboxOpen = !el.lightbox.classList.contains('hidden');
      renderGallery();

      if (wasLightboxOpen) {
        if (state.filteredItems.length === 0) {
          closeLightbox();
        } else {
          state.lightboxIndex = Math.min(state.lightboxIndex, state.filteredItems.length - 1);
          showLightboxCurrent();
        }
      }
      if (state.editingId === id) {
        closeEditModal();
      }
      showToast('已删除图片');
    } catch (err) {
      console.error('删除失败:', err);
      showToast('删除失败，请重试');
    }
  }

  /* ========== 大图灯箱 ========== */
  function openLightbox(index) {
    if (index < 0 || index >= state.filteredItems.length) return;
    state.lightboxIndex = index;
    el.lightbox.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    showLightboxCurrent();
  }

  function closeLightbox() {
    el.lightbox.classList.add('hidden');
    document.body.style.overflow = '';
    state.lightboxIndex = -1;
    state.lbDragging = false;
    el.lbStage.classList.remove('dragging');
  }

  function resetLightboxTransform() {
    state.lbScale = 1;
    state.lbX = 0;
    state.lbY = 0;
    state.lbFlipX = false;
    state.lbRotate = 0;
    applyLightboxTransform(true);
  }

  function applyLightboxTransform(smooth = false) {
    el.lbImage.style.transition = smooth ? 'transform 0.18s ease-out' : 'none';
    const flip = state.lbFlipX ? -1 : 1;
    el.lbImage.style.transform = `translate3d(${state.lbX}px, ${state.lbY}px, 0) scale(${state.lbScale}) scaleX(${flip}) rotate(${state.lbRotate}deg)`;
    el.lbZoomLabel.textContent = `${Math.round(state.lbScale * 100)}%`;
    el.lbFlipBtn.classList.toggle('active', state.lbFlipX);
  }

  function updateLightboxInfo() {
    const item = state.filteredItems[state.lightboxIndex];
    if (!item) return;
    el.lbCategory.textContent = item.category;
    el.lbNote.textContent = item.note || '';
    el.lbNote.style.display = item.note ? '' : 'none';
    el.lbDims.textContent = item.width && item.height ? `${item.width} × ${item.height}` : '';
    el.lbCounter.textContent = `${state.lightboxIndex + 1} / ${state.filteredItems.length}`;
    el.lbPrevBtn.disabled = state.filteredItems.length <= 1;
    el.lbNextBtn.disabled = state.filteredItems.length <= 1;
  }

  function showLightboxCurrent() {
    const item = state.filteredItems[state.lightboxIndex];
    if (!item) return;
    resetLightboxTransform();
    el.lbImage.src = getImageUrl(item);
    el.lbImage.alt = item.note || `${item.category}参考图`;
    updateLightboxInfo();
  }

  function stepLightbox(delta) {
    const len = state.filteredItems.length;
    if (len <= 1) return;
    state.lightboxIndex = (state.lightboxIndex + delta + len) % len;
    showLightboxCurrent();
  }

  function zoomLightbox(factor) {
    const next = Math.max(0.4, Math.min(5, state.lbScale * factor));
    state.lbScale = Number(next.toFixed(3));
    if (state.lbScale <= 1) {
      state.lbX = 0;
      state.lbY = 0;
    }
    applyLightboxTransform(true);
  }

  function downloadCurrentLightboxImage() {
    const item = state.filteredItems[state.lightboxIndex];
    if (!item) return;
    const a = document.createElement('a');
    a.href = getImageUrl(item);
    a.download = item.fileName || `${item.category}_${item.id}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  /* ========== 导入 / 导出备份 ========== */
  async function exportBackup() {
    if (state.items.length === 0) {
      showToast('当前图库为空，无需导出');
      return;
    }
    showToast('正在打包备份，请稍候...');
    try {
      const payload = {
        version: 1,
        exportedAt: new Date().toISOString(),
        items: [],
      };
      for (const item of state.items) {
        const dataUrl = await blobToDataUrl(item.imageBlob);
        payload.items.push({
          id: item.id,
          category: item.category,
          note: item.note || '',
          mimeType: item.mimeType || item.imageBlob.type || 'image/png',
          width: item.width || 0,
          height: item.height || 0,
          fileName: item.fileName || 'pose.png',
          createdAt: item.createdAt || Date.now(),
          dataUrl,
        });
      }
      const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const dateStr = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `模特姿势收集备份_${dateStr}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast(`已导出 ${payload.items.length} 张图片备份`);
    } catch (err) {
      console.error('导出失败:', err);
      showToast('导出失败，请重试');
    }
  }

  async function importBackup(file) {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || !Array.isArray(parsed.items)) {
        showToast('备份文件格式不正确');
        return;
      }

      const existingIds = new Set(state.items.map((x) => x.id));
      const newRecords = [];

      for (const raw of parsed.items) {
        if (!raw || !raw.dataUrl) continue;
        const blob = await dataUrlToBlob(raw.dataUrl);
        const id = raw.id && !existingIds.has(raw.id) ? raw.id : uid();
        existingIds.add(id);
        newRecords.push({
          id,
          category: CATEGORIES.includes(raw.category) ? raw.category : '站姿',
          note: raw.note || '',
          imageBlob: blob,
          mimeType: raw.mimeType || blob.type || 'image/png',
          width: raw.width || 0,
          height: raw.height || 0,
          fileName: raw.fileName || 'pose.png',
          createdAt: raw.createdAt || Date.now(),
        });
      }

      if (newRecords.length === 0) {
        showToast('备份文件中没有可导入的图片');
        return;
      }

      await dbPutMany(newRecords);
      state.items.push(...newRecords);
      renderGallery();
      showToast(`成功导入 ${newRecords.length} 张姿势图`);
    } catch (err) {
      console.error('导入失败:', err);
      showToast('导入失败：请确认选择的是有效的备份 JSON 文件');
    } finally {
      el.importInput.value = '';
    }
  }

  /* ========== 事件绑定 ========== */
  function bindEvents() {
    // 品牌点击返回全部
    el.brandHome.addEventListener('click', () => {
      state.currentCategory = 'all';
      renderGallery();
    });

    // 分类切换
    el.tabBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        state.currentCategory = btn.dataset.category;
        renderGallery();
      });
    });

    // 搜索展开与收起
    el.searchToggleBtn.addEventListener('mousedown', (e) => {
      e.preventDefault();
    });
    el.searchToggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = !el.searchWrap.classList.contains('open');
      el.searchWrap.classList.toggle('open', willOpen);
      if (willOpen) {
        setTimeout(() => el.searchInput.focus(), 60);
      } else if (!el.searchInput.value.trim()) {
        el.searchInput.blur();
      }
    });

    el.searchInput.addEventListener('blur', () => {
      if (!el.searchInput.value.trim()) {
        el.searchWrap.classList.remove('open');
      }
    });

    // 搜索
    el.searchInput.addEventListener('input', () => {
      state.searchQuery = el.searchInput.value;
      renderGallery();
    });

    el.clearSearchBtn.addEventListener('click', () => {
      state.searchQuery = '';
      el.searchInput.value = '';
      el.searchWrap.classList.remove('open');
      renderGallery();
    });

    // 打开上传弹窗
    el.uploadOpenBtn.addEventListener('click', () => openUploadModal());
    el.emptyUploadBtn.addEventListener('click', () => openUploadModal());

    // 更多菜单
    el.moreMenuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = el.moreMenu.classList.contains('hidden');
      el.moreMenu.classList.toggle('hidden', !willOpen);
      el.moreMenuBtn.setAttribute('aria-expanded', String(willOpen));
    });

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.more-menu-wrap')) {
        el.moreMenu.classList.add('hidden');
        el.moreMenuBtn.setAttribute('aria-expanded', 'false');
      }
    });

    el.sortToggleBtn.addEventListener('click', () => {
      state.sortOrder = state.sortOrder === 'newest' ? 'oldest' : 'newest';
      el.sortToggleBtn.querySelector('span').textContent =
        state.sortOrder === 'newest' ? '排序 · 最新上传' : '排序 · 最早上传';
      el.moreMenu.classList.add('hidden');
      renderGallery();
    });

    el.themeToggleBtn.addEventListener('click', () => {
      toggleTheme();
      el.moreMenu.classList.add('hidden');
    });

    el.exportBtn.addEventListener('click', () => {
      el.moreMenu.classList.add('hidden');
      exportBackup();
    });

    el.importBtn.addEventListener('click', () => {
      el.moreMenu.classList.add('hidden');
      el.importInput.click();
    });

    el.importInput.addEventListener('change', (e) => {
      importBackup(e.target.files[0]);
    });

    // 上传弹窗交互
    el.uploadCloseBtn.addEventListener('click', closeUploadModal);
    el.uploadCancelBtn.addEventListener('click', closeUploadModal);
    el.uploadModal.addEventListener('click', (e) => {
      if (e.target === el.uploadModal) closeUploadModal();
    });

    el.uploadCategoryGroup.querySelectorAll('.pill-choice').forEach((btn) => {
      btn.addEventListener('click', () => setUploadCategory(btn.dataset.value));
    });

    el.modalDropZone.addEventListener('click', () => el.fileInput.click());
    el.modalDropZone.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        el.fileInput.click();
      }
    });

    el.fileInput.addEventListener('change', (e) => {
      if (e.target.files.length > 0) {
        addFilesToPending(e.target.files);
        el.fileInput.value = '';
      }
    });

    el.modalDropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      el.modalDropZone.classList.add('dragover');
    });
    el.modalDropZone.addEventListener('dragleave', () => {
      el.modalDropZone.classList.remove('dragover');
    });
    el.modalDropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      e.stopPropagation();
      el.modalDropZone.classList.remove('dragover');
      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        addFilesToPending(e.dataTransfer.files);
      }
    });

    el.clearPendingBtn.addEventListener('click', clearPendingFiles);
    el.uploadSubmitBtn.addEventListener('click', submitUpload);
    el.noteInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && state.pendingFiles.length > 0) {
        e.preventDefault();
        submitUpload();
      }
    });

    // 编辑弹窗交互
    el.editCloseBtn.addEventListener('click', closeEditModal);
    el.editCancelBtn.addEventListener('click', closeEditModal);
    el.editModal.addEventListener('click', (e) => {
      if (e.target === el.editModal) closeEditModal();
    });
    el.editCategoryGroup.querySelectorAll('.pill-choice').forEach((btn) => {
      btn.addEventListener('click', () => setEditCategory(btn.dataset.value));
    });
    el.editSaveBtn.addEventListener('click', saveEdit);
    el.editDeleteBtn.addEventListener('click', () => {
      if (state.editingId) deleteItem(state.editingId);
    });
    el.editNoteInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        saveEdit();
      }
    });

    // 全屏拖拽导入
    window.addEventListener('dragenter', (e) => {
      if (!e.dataTransfer || !Array.from(e.dataTransfer.types).includes('Files')) return;
      e.preventDefault();
      state.globalDragDepth += 1;
      if (el.uploadModal.classList.contains('hidden')) {
        const defaultCat = getDefaultUploadCategory();
        el.dropCategoryHint.textContent = `默认归入「${defaultCat}」，松开后可调整`;
        el.globalDropOverlay.classList.remove('hidden');
      }
    });

    window.addEventListener('dragover', (e) => {
      if (!e.dataTransfer || !Array.from(e.dataTransfer.types).includes('Files')) return;
      e.preventDefault();
    });

    window.addEventListener('dragleave', () => {
      state.globalDragDepth = Math.max(0, state.globalDragDepth - 1);
      if (state.globalDragDepth === 0) {
        el.globalDropOverlay.classList.add('hidden');
      }
    });

    window.addEventListener('drop', (e) => {
      if (!e.dataTransfer || !Array.from(e.dataTransfer.types).includes('Files')) return;
      e.preventDefault();
      state.globalDragDepth = 0;
      el.globalDropOverlay.classList.add('hidden');
      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        openUploadModal(e.dataTransfer.files);
      }
    });

    // 剪贴板粘贴图片 (Ctrl+V)
    window.addEventListener('paste', (e) => {
      if (!el.editModal.classList.contains('hidden') || !el.lightbox.classList.contains('hidden')) {
        return;
      }
      const items = e.clipboardData ? Array.from(e.clipboardData.items) : [];
      const imgFiles = items
        .filter((it) => it.kind === 'file' && it.type.startsWith('image/'))
        .map((it) => it.getAsFile())
        .filter(Boolean);
      if (imgFiles.length > 0) {
        e.preventDefault();
        openUploadModal(imgFiles);
        showToast(`已从剪贴板粘贴 ${imgFiles.length} 张图片`);
      }
    });

    // 灯箱交互
    el.lbCloseBtn.addEventListener('click', closeLightbox);
    el.lbPrevBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      stepLightbox(-1);
    });
    el.lbNextBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      stepLightbox(1);
    });

    el.lbEditBtn.addEventListener('click', () => {
      const item = state.filteredItems[state.lightboxIndex];
      if (item) openEditModal(item.id);
    });
    el.lbDownloadBtn.addEventListener('click', downloadCurrentLightboxImage);
    el.lbDeleteBtn.addEventListener('click', () => {
      const item = state.filteredItems[state.lightboxIndex];
      if (item) deleteItem(item.id);
    });

    el.lbZoomInBtn.addEventListener('click', () => zoomLightbox(1.25));
    el.lbZoomOutBtn.addEventListener('click', () => zoomLightbox(0.8));
    el.lbResetBtn.addEventListener('click', resetLightboxTransform);
    el.lbFlipBtn.addEventListener('click', () => {
      state.lbFlipX = !state.lbFlipX;
      applyLightboxTransform(true);
    });
    el.lbRotateBtn.addEventListener('click', () => {
      state.lbRotate = (state.lbRotate + 90) % 360;
      applyLightboxTransform(true);
    });

    // 点击灯箱空白背景关闭
    el.lbStage.addEventListener('click', (e) => {
      if (e.target === el.lbStage && !state.lbDragging && !state.lbMoved) {
        closeLightbox();
      }
      state.lbMoved = false;
    });

    // 双击图片切换放大/还原
    el.lbImage.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      if (state.lbScale > 1.05) {
        state.lbScale = 1;
        state.lbX = 0;
        state.lbY = 0;
      } else {
        state.lbScale = 2.2;
      }
      applyLightboxTransform(true);
    });

    // 滚轮缩放
    el.lbStage.addEventListener('wheel', (e) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.15 : 0.87;
      zoomLightbox(factor);
    }, { passive: false });

    // 拖拽平移放大后的图片
    el.lbImage.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || state.lbScale <= 1) return;
      e.preventDefault();
      state.lbDragging = true;
      state.lbMoved = false;
      state.dragStartX = e.clientX;
      state.dragStartY = e.clientY;
      state.dragOriginX = state.lbX;
      state.dragOriginY = state.lbY;
      el.lbStage.classList.add('dragging');
      el.lbImage.setPointerCapture(e.pointerId);
    });

    el.lbImage.addEventListener('pointermove', (e) => {
      if (!state.lbDragging) return;
      const dx = e.clientX - state.dragStartX;
      const dy = e.clientY - state.dragStartY;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
        state.lbMoved = true;
      }
      state.lbX = state.dragOriginX + dx;
      state.lbY = state.dragOriginY + dy;
      applyLightboxTransform(false);
    });

    const endDrag = () => {
      if (!state.lbDragging) return;
      state.lbDragging = false;
      el.lbStage.classList.remove('dragging');
    };
    el.lbImage.addEventListener('pointerup', endDrag);
    el.lbImage.addEventListener('pointercancel', endDrag);

    // 键盘快捷键
    window.addEventListener('keydown', (e) => {
      const inInput = ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName);

      if (e.key === 'Escape') {
        if (!el.editModal.classList.contains('hidden')) {
          closeEditModal();
        } else if (!el.uploadModal.classList.contains('hidden')) {
          closeUploadModal();
        } else if (!el.lightbox.classList.contains('hidden')) {
          closeLightbox();
        }
        return;
      }

      if (!el.lightbox.classList.contains('hidden') && el.editModal.classList.contains('hidden')) {
        if (e.key === 'ArrowLeft') stepLightbox(-1);
        else if (e.key === 'ArrowRight') stepLightbox(1);
        else if (e.key === '+' || e.key === '=') zoomLightbox(1.25);
        else if (e.key === '-') zoomLightbox(0.8);
        else if (e.key === '0') resetLightboxTransform();
        else if (e.key === 'f' || e.key === 'F') {
          state.lbFlipX = !state.lbFlipX;
          applyLightboxTransform(true);
        } else if (e.key === 'r' || e.key === 'R') {
          state.lbRotate = (state.lbRotate + 90) % 360;
          applyLightboxTransform(true);
        }
        return;
      }

      // 数字键快速切换分类
      if (!inInput && el.uploadModal.classList.contains('hidden') && el.editModal.classList.contains('hidden')) {
        const keyMap = { '0': 'all', '1': '站姿', '2': '坐姿', '3': '躺姿', '4': '蹲姿', '5': '特写' };
        if (keyMap[e.key]) {
          state.currentCategory = keyMap[e.key];
          renderGallery();
        }
      }
    });
  }

  /* ========== 自动导入预置图库 ========== */
  async function importSeedDataIfNeeded() {
    const seed = window.POSE_SEED_BATCH;
    if (!seed || !seed.batchId || !Array.isArray(seed.items) || seed.items.length === 0) {
      return 0;
    }
    let importedBatches = [];
    try {
      importedBatches = JSON.parse(localStorage.getItem(SEED_IMPORTED_KEY) || '[]');
    } catch {
      importedBatches = [];
    }
    if (importedBatches.includes(seed.batchId)) {
      return 0;
    }

    const existingIds = new Set(state.items.map((x) => x.id));
    const loaded = await Promise.all(
      seed.items.map(async (raw) => {
        if (!raw || (!raw.dataUrl && !raw.imageUrl)) return null;
        if (raw.id && existingIds.has(raw.id)) return null;
        try {
          let blob;
          if (raw.dataUrl) {
            blob = await dataUrlToBlob(raw.dataUrl);
          } else {
            const res = await fetch(raw.imageUrl);
            if (!res.ok) return null;
            blob = await res.blob();
          }
          return {
            id: raw.id || uid(),
            category: CATEGORIES.includes(raw.category) ? raw.category : '站姿',
            note: raw.note || '',
            imageBlob: blob,
            mimeType: raw.mimeType || blob.type || 'image/jpeg',
            width: raw.width || 0,
            height: raw.height || 0,
            fileName: raw.fileName || 'pose.jpg',
            createdAt: raw.createdAt || Date.now(),
          };
        } catch {
          return null;
        }
      })
    );
    const records = loaded.filter(Boolean);

    if (records.length > 0) {
      await dbPutMany(records);
      state.items.push(...records);
    }
    importedBatches.push(seed.batchId);
    try {
      localStorage.setItem(SEED_IMPORTED_KEY, JSON.stringify(importedBatches));
    } catch {
      // ignore storage error
    }
    return records.length;
  }

  /* ========== 启动 ========== */
  async function init() {
    initTheme();
    bindEvents();
    try {
      state.db = await openDB();
      state.items = await dbGetAll();
      const seedCount = await importSeedDataIfNeeded();
      renderGallery();
      if (seedCount > 0) {
        showToast(`已自动导入 ${seedCount} 张已分类姿势图`, 3000);
      }
    } catch (err) {
      console.error('数据库初始化失败:', err);
      showToast('本地存储初始化失败，请使用现代浏览器打开', 4000);
      renderGallery();
    }
  }

  init();
})();
