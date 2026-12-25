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
    sortOrder: 'edit',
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
    let saved;try{saved=localStorage.getItem(THEME_KEY)}catch{}
    if (saved === 'dark') {
      document.documentElement.setAttribute('data-theme', 'dark');
    }
    updateThemeBtnText();
  }

  function toggleTheme() {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    if (isDark) {
      document.documentElement.removeAttribute('data-theme');
      try {localStorage.setItem(THEME_KEY, 'light')} catch {}
    } else {
      document.documentElement.setAttribute('data-theme', 'dark');
      try {localStorage.setItem(THEME_KEY, 'dark')} catch {}
    }
    updateThemeBtnText();
  }

  function updateThemeBtnText() {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    el.themeToggleBtn.querySelector('span').textContent = isDark ? '浅色模式' : '深色模式';
  }

  /* ========== 渲染逻辑 ========== */
  const $ = id => document.getElementById(id);
  const seedId = n => 'seed-2222-' + String(n).padStart(2, '0');
  const collections = [
    ['黑白光影', 'Monochrome', [15,14,19,17,18,24,30], [21,28,19], '#000', '#fff'],
    ['西装肖像', 'Tailoring', [1,3,2], [16,20,10], '#efefea', '#20201b'],
    ['薄荷夏日', 'Mint Studio', [11,10,9,12], [18,23,16], '#a2d1cb', '#162524'],
    ['柔光白裙', 'Soft Light', [20,22,21,23], [10,27,10], '#f2eee8', '#2e2c28'],
    ['暗夜玫瑰', 'Nocturne', [26,28,27,25], [21,25,26], '#080809', '#fff'],
    ['冷调时装', 'Cool Tones', [6,4,5], [4,12,10], '#d9dee9', '#252931'],
    ['暖色日常', 'Golden Hour', [13,29,8,16,7], [16,15,14], '#dfcdb5', '#362921']
  ].map(([name,en,ids,positions,paper,letter])=>({name,en,ids:ids.map(seedId),positions,paper,letter}));
  const sequence = [1,29,4,13,10,24,8,20,16,2,11,17,21,3,9,18,12,7,5,6,22,30,14,23,15,25,28,19,26,27].map(seedId);
  const covers = [9,2,23,12,7].map(seedId);
  let page = 'all', series = 0, picking = false, chosen = [], previousRandom = null;
  let rowSize, cards = [], lastFocus;
  function isSeed(x) { return sequence.includes(x.id); }
  function getCollection() { return collections[series]; }
  function available(c){return c.ids.some(id=>state.items.some(x=>x.id===id))}
  function slide(direction){
    for(let step=1;step<=collections.length;step++){
      const index=(series+direction*step+collections.length)%collections.length;
      if(available(collections[index])){series=index;break}
    }
    renderFeature();
  }
  function renderFeature(){
    const banner=$('feature');
    banner.hidden=page!=='all'||!!state.searchQuery.trim()||picking||!collections.some(available);
    if(banner.hidden)return;
    if(!available(getCollection())){slide(1);return}
    const c=getCollection();
    $('issue').textContent=String(series+1).padStart(2,'0')+' / '+String(collections.length).padStart(2,'0');
    $('seriesName').textContent=c.name;
    $('seriesEnglish').textContent=c.en;
    banner.style.setProperty('--paper',c.paper);
    banner.style.setProperty('--letter',c.letter);
    const photos=c.ids.map(id=>state.items.find(x=>x.id===id)).filter(Boolean);
    $('triptych').replaceChildren(...[0,1,2].map(idx=>{
      const item=photos[idx%photos.length];
      const img=new Image();
      img.src=getImageUrl(item); img.alt='';
      img.style.objectPosition='50% '+(c.positions[c.ids.indexOf(item.id)]??20)+'%';
      return img;
    }));
    document.querySelector('.slide-control').hidden=collections.filter(available).length<2;
  }
  function updateCounts(){
    $('totalCountLabel').textContent=state.items.length;
    $('favCount').textContent=state.items.filter(x=>x.favorite).length;
    $('planCount').textContent=state.items.filter(x=>x.planned).length;
    document.querySelectorAll('.albums .tab-btn').forEach((b,j)=>{
      const matches=state.items.filter(x=>x.category===b.dataset.category);
      b.querySelector('.tab-count').textContent=matches.length;
      const cover=b.querySelector('.cover'), item=matches.find(x=>x.id===covers[j])||matches[0];
      if(!item)cover.replaceChildren();
      else if(cover.firstChild?.src!==getImageUrl(item)){
        const img=new Image();img.alt=''; img.src=getImageUrl(item); cover.replaceChildren(img);
      }
    });
  }
  function computeFiltered(){
    const terms=state.searchQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const c=getCollection();
    state.filteredItems=state.items.filter(item=>{
      if(page==='favorites'&&!item.favorite)return false;
      if(page==='plan'&&!item.planned)return false;
      if(page==='series'&&!c.ids.includes(item.id))return false;
      if(page==='category'&&item.category!==state.currentCategory)return false;
      const words=[item.note,item.fileName,item.category,...collections.filter(x=>x.ids.includes(item.id)).map(x=>x.name)].join(' ').toLowerCase();
      return terms.every(q=>words.includes(q));
    }).sort((a,b)=>{
      if(state.sortOrder==='edit'){
        if(page==='plan')return a.planned-b.planned;
        if(isSeed(a)&&isSeed(b))return sequence.indexOf(a.id)-sequence.indexOf(b.id);
        if(isSeed(a)!==isSeed(b))return isSeed(a)?1:-1;
      }
      return state.sortOrder==='oldest'?a.createdAt-b.createdAt:b.createdAt-a.createdAt;
    });
  }
  function go(to,category='all'){
    page=to;state.currentCategory=category;
    state.searchQuery=el.searchInput.value='';
    el.searchWrap.classList.remove('open');
    drawer(false);renderGallery();window.scrollTo(0,0);
  }
  function buttonState(btn,item,key){
    const pressed=!!item[key];
    btn.setAttribute('aria-pressed',pressed);
    btn.title=key==='favorite'?(pressed?'取消收藏':'收藏'):(pressed?'移出拍摄清单':'加入拍摄清单');
    btn.setAttribute('aria-label',btn.title+' '+(item.note||item.category));
  }
  const saving=new Set();
  async function toggleMark(item,key){
    if(!item||saving.has(item.id))return;
    saving.add(item.id);
    const next=item[key]?false:key==='planned'?Date.now():true;
    try{
      await dbPut({...item,[key]:next});
      item[key]=next;
      const index=state.filteredItems.indexOf(item);
      const filter=(key==='favorite'&&page==='favorites')||(key==='planned'&&page==='plan');
      if(filter){
        const lbItem=state.filteredItems[state.lightboxIndex];
        renderGallery();
        if(lbItem){
          if(!state.filteredItems.length)closeLightbox();
          else{
            state.lightboxIndex=Math.min(state.lightboxIndex,state.filteredItems.length-1);
            showLightboxCurrent();
          }
        }
      }else{
        updateCounts();
        if(cards[index])buttonState(cards[index].querySelector(key==='favorite'?'.heart':'.pin'),item,key);
        if(state.lightboxIndex===index)updateLightboxInfo();
      }
      if(key==='planned')showToast(next?'已加入拍摄清单':'已移出拍摄清单',1300);
    }catch{showToast('未能保存，请检查浏览器存储空间')}
    finally{saving.delete(item.id)}
  }
  function buildCard(item,idx){
    const card=document.createElement('article');
    card.className='pose-card'; card.dataset.id=item.id;
    const ratio=Number(item.width)/Number(item.height);
    if(Number.isFinite(ratio)&&ratio>0)card.style.setProperty('--ratio',ratio);
    const name=item.note||item.fileName||item.category;
    card.innerHTML=`
      <div class="photo">
        <button class="open"><img loading="${idx<8?'eager':'lazy'}" decoding="async" alt=""></button>
        <button class="quick-edit" title="编辑信息"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M14 5 19 10M4 15 16 3a1.5 1.5 0 0 1 2 0l3 3a1.5 1.5 0 0 1 0 2L9 20l-6 1Z"/></svg></button>
        <button class="heart"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M20.7 5.8a5.3 5.3 0 0 0-7.5 0L12 7l-1.2-1.2a5.3 5.3 0 0 0-7.5 7.5l8.7 8 8.7-8a5.3 5.3 0 0 0 0-7.5Z"/></svg></button>
      </div>
      <div class="caption">
        <small></small><button class="title"></button><button class="icon-btn pin"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12a1.5 1.5 0 0 1 1.5 1.5V21L12 16.5 4.5 21V4.5A1.5 1.5 0 0 1 6 3Z"/></svg></button>
      </div>`;
    const find=s=>card.querySelector(s);
    const img=find('img');
    img.alt=name;img.src=getImageUrl(item);
    find('small').textContent=item.category;
    find('.title').textContent=name;
    find('.title').title='编辑 · '+name;
    find('.title').onclick=find('.quick-edit').onclick=()=>openEditModal(item.id);
    find('.open').onclick=()=>picking?pick(item):openLightbox(idx);
    for(const [selector,key] of [['.heart','favorite'],['.pin','planned']]){
      const btn=find(selector);buttonState(btn,item,key);
      btn.onclick=()=>toggleMark(item,key);
    }
    return card;
  }
  // 每行按图片宽高比等比分配空间，最后一行留空位。
  function layout(force=false){
    const n=Number(getComputedStyle(el.galleryGrid).getPropertyValue('--n'))||4;
    if(!force&&n===rowSize)return;
    rowSize=n;
    const frag=document.createDocumentFragment();
    for(let j=0;j<cards.length;j+=n){
      const row=document.createElement('div');row.className='row';
      row.append(...cards.slice(j,j+n));
      while(row.childElementCount<n){
        const spacer=document.createElement('div');spacer.className='spacer';row.append(spacer);
      }
      frag.append(row);
    }
    el.galleryGrid.replaceChildren(frag);
  }
  function renderGallery(){
    updateCounts();computeFiltered();renderFeature();
    const title=({all:'全部姿势',favorites:'我的收藏',plan:'拍摄清单',category:state.currentCategory,series:getCollection().name})[page];
    const found=state.filteredItems.length, search=state.searchQuery.trim();
    $('heading').textContent=title;
    $('results').textContent=found;
    $('back').hidden=page==='all';
    document.querySelector('main').className=page;
    $('startPlan').hidden=page!=='plan'||!found||picking;
    $('random').disabled=!found;
    document.querySelectorAll('[data-page],.tab-btn').forEach(btn=>{
      const selected=btn.dataset.page===page||(page==='category'&&btn.dataset.category===state.currentCategory);
      btn.classList.toggle('active',selected);btn.setAttribute('aria-pressed',selected);
    });
    el.toolbarMeta.classList.toggle('hidden',!search);
    el.filterSummary.textContent=search?'「'+search+'」的搜索结果':'';
    el.emptyState.classList.toggle('hidden',!!found);
    if(!found){
      const custom=page==='favorites'||page==='plan'||page==='series';
      el.emptyTitle.textContent=search?'没有找到匹配的姿势':page==='favorites'?'还没有收藏':page==='plan'?'拍摄清单是空的':'这里还没有照片';
      el.emptyDesc.textContent=search?'试试其他关键词，或清除搜索。':page==='plan'?'点击图片下方的书签，把想拍的姿势加进来。':page==='favorites'?'点击照片上的爱心，方便以后查找。':'拖入图片或按 Ctrl + V 粘贴即可添加。';
      el.emptyUploadBtn.classList.toggle('hidden',!!search||custom);
    }
    cards=state.filteredItems.map(buildCard);
    layout(true);paintSelection();
  }
  function paintSelection(){
    chosen=chosen.filter(x=>state.items.some(item=>item.id===x));
    $('pickbar').hidden=!picking;
    $('compare').setAttribute('aria-pressed',picking);
    el.galleryGrid.classList.toggle('picking',picking);
    $('pickHint').textContent=['选择两张姿势图','再选一张','已选 2 张'][chosen.length];
    $('showPair').disabled=chosen.length!==2;
    $('minis').replaceChildren(...[0,1].map(j=>{
      const item=state.items.find(x=>x.id===chosen[j]);
      if(!item)return document.createElement('div');
      const btn=document.createElement('button');btn.title='移除选择';
      const img=new Image();img.alt=item.note||item.category;img.src=getImageUrl(item);btn.append(img);
      btn.onclick=()=>pick(item);return btn;
    }));
    cards.forEach((card,j)=>{
      const btn=card.querySelector('.open'),index=chosen.indexOf(state.filteredItems[j].id);
      if(index<0)delete btn.dataset.index;else btn.dataset.index=index+1;
      if(picking)btn.setAttribute('aria-pressed',index>=0);else btn.removeAttribute('aria-pressed');
    });
  }
  function pick(item){
    if(chosen.includes(item.id))chosen=chosen.filter(id=>id!==item.id);
    else if(chosen.length<2)chosen.push(item.id);
    else {showToast('已选两张，请先取消其中一张');return}
    paintSelection();
  }
  function mode(on){
    picking=on;chosen=[];renderFeature();paintSelection();
    $('startPlan').hidden=page!=='plan'||!state.filteredItems.length||picking;
  }
  function showPair(){
    if(chosen.length!==2)return;
    $('pairImages').replaceChildren(...chosen.map(id=>{
      const item=state.items.find(x=>x.id===id);
      const figure=document.createElement('figure');
      figure.innerHTML='<img alt=""><figcaption><span></span><button aria-pressed="false"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v2m0 3v2m0 3v2m0 3v2M8 6v12l-6-3zM16 6v12l6-3z"/></svg>镜像</button></figcaption>';
      const img=figure.querySelector('img'),btn=figure.querySelector('button');
      img.src=getImageUrl(item);
      img.alt=figure.querySelector('span').textContent=item.note||item.category;
      btn.onclick=()=>{
        const flip=btn.getAttribute('aria-pressed')!=='true';
        btn.setAttribute('aria-pressed',flip);img.style.transform=flip?'scaleX(-1)':'';
      };
      return figure;
    }));
    $('pair').showModal();document.body.style.overflow='hidden';
  }
  function drawer(open){
    document.body.classList.toggle('drawer',open);
    if(!open){el.moreMenu.classList.add('hidden');el.moreMenuBtn.setAttribute('aria-expanded','false')}
    document.body.style.overflow=open?'hidden':'';
    if(open)$('closeRail').focus();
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
      if(page==='category')go('category',category);else go('all');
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
    const dimStr = +item.width && +item.height ? `${Number(item.width)} × ${Number(item.height)}` : '未知尺寸';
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
    lastFocus=document.activeElement;
    state.lightboxIndex = index;
    el.lightbox.classList.remove('hidden');
    el.lbCloseBtn.focus();
    document.body.style.overflow = 'hidden';
    showLightboxCurrent();
  }

  function closeLightbox() {
    el.lightbox.classList.add('hidden');
    document.body.style.overflow = '';
    state.lightboxIndex = -1;
    $('film').replaceChildren();
    lastFocus?.focus({preventScroll:true});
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
    const rotated=state.lbRotate%180!==0;
    el.lbImage.style.maxWidth=rotated?Math.max(1,el.lbStage.clientHeight-12)+'px':'100%';
    el.lbImage.style.maxHeight=rotated?Math.max(1,el.lbStage.clientWidth-12)+'px':'100%';
    el.lbImage.style.transform = `translate3d(${state.lbX}px, ${state.lbY}px, 0) scale(${state.lbScale}) scaleX(${flip}) rotate(${state.lbRotate}deg)`;
    el.lbZoomLabel.textContent = `${Math.round(state.lbScale * 100)}%`;
    el.lbFlipBtn.classList.toggle('active', state.lbFlipX);
  }

  function updateLightboxInfo() {
    const item = state.filteredItems[state.lightboxIndex];
    if (!item) return;
    buttonState($('lbFavorite'),item,'favorite');
    buttonState($('lbPlan'),item,'planned');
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
    const strip=$('film');
    const start=Math.max(0,state.lightboxIndex-10);
    strip.replaceChildren(...state.filteredItems.slice(start,state.lightboxIndex+11).map((x,j)=>{
      const btn=document.createElement('button'),img=new Image();
      img.src=getImageUrl(x); img.alt=x.note||x.category;
      btn.setAttribute('aria-current',x.id===item.id);
      btn.append(img);btn.onclick=()=>{state.lightboxIndex=start+j;showLightboxCurrent()};
      return btn;
    }));
    const current=strip.querySelector('[aria-current=true]');
    strip.scrollLeft=current.offsetLeft-strip.offsetLeft-strip.clientWidth/2+current.offsetWidth/2;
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
          favorite: !!item.favorite,
          planned: item.planned || false,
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
        if (!raw || typeof raw.dataUrl!=='string'||!raw.dataUrl.startsWith('data:image/')) continue;
        const blob = await dataUrlToBlob(raw.dataUrl);
        const id = raw.id && !existingIds.has(raw.id) ? raw.id : uid();
        existingIds.add(id);
        newRecords.push({
          id,
          category: CATEGORIES.includes(raw.category) ? raw.category : '站姿',
          note: String(raw.note || ''),
          imageBlob: blob,
          favorite: raw.favorite === true,
          planned: Number(raw.planned)||false,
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
    $('openRail').onclick=()=>drawer(true);
    $('closeRail').onclick=$('shade').onclick=()=>drawer(false);
    $('brandHome').onclick=$('mobileHome').onclick=()=>{mode(false);go('all')};
    document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>go(b.dataset.page));
    el.tabBtns.forEach(btn=>btn.onclick=()=>go('category',btn.dataset.category));
    $('back').onclick=()=>go('all');
    $('slidePrev').onclick=()=>slide(-1);
    $('slideNext').onclick=()=>slide(1);
    $('openSeries').onclick=()=>go('series');
    $('startPlan').onclick=()=>openLightbox(0);
    $('random').onclick=()=>{
      let n=state.filteredItems.length;
      if(!n)return;
      let index=Math.floor(Math.random()*n);
      if(state.filteredItems[index].id===previousRandom)index=(index+1)%n;
      previousRandom=state.filteredItems[index].id;
      openLightbox(index);
    };
    $('compare').onclick=()=>mode(!picking);
    $('cancelPick').onclick=()=>mode(false);
    $('showPair').onclick=showPair;
    $('repick').onclick=()=>{$('pair').close();mode(true)};
    $('closePair').onclick=()=>{$('pair').close();mode(false)};
    $('pair').onclose=()=>document.body.style.overflow='';
    $('lbFavorite').onclick=()=>toggleMark(state.filteredItems[state.lightboxIndex],'favorite');
    $('lbPlan').onclick=()=>toggleMark(state.filteredItems[state.lightboxIndex],'planned');
    const big=on=>{
      el.galleryGrid.classList.toggle('large',on);
      $('size').setAttribute('aria-pressed',on);
      $('standard').setAttribute('aria-pressed',!on);
      layout();
    };
    $('standard').onclick=()=>big(false);$('size').onclick=()=>big(true);
    window.addEventListener('resize',()=>{
      layout();
      if(state.lightboxIndex>=0)applyLightboxTransform();
      if(innerWidth>940&&document.body.classList.contains('drawer'))drawer(false);
    });
    function startSearch(){
      el.searchWrap.classList.add('open');
      el.searchInput.focus();
    }
    function clearSearch(){
      el.searchInput.value=state.searchQuery='';
      el.searchWrap.classList.remove('open');
      renderGallery();window.scrollTo(0,0);
    }
    el.searchToggleBtn.onclick=startSearch;
    $('endSearch').onclick=el.clearSearchBtn.onclick=clearSearch;
    el.searchInput.onfocus=()=>el.searchWrap.classList.add('open');
    el.searchInput.oninput=()=>{
      state.searchQuery=el.searchInput.value;
      renderGallery();window.scrollTo(0,0);
    };
    el.sortToggleBtn.onchange=()=>{
      state.sortOrder=el.sortToggleBtn.value;
      $('sortLabel').textContent=el.sortToggleBtn.selectedOptions[0].textContent;
      renderGallery();
    };
    let swipe=null;
    el.lbStage.addEventListener('touchstart',e=>{
      swipe=state.lbScale===1&&e.touches.length===1?e.touches[0]:null;
    },{passive:true});
    el.lbStage.addEventListener('touchend',e=>{
      if(!swipe)return;
      const t=e.changedTouches[0],dx=t.clientX-swipe.clientX,dy=t.clientY-swipe.clientY;
      if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy)*1.3){
        stepLightbox(dx>0?-1:1);state.lbMoved=true;
        setTimeout(()=>state.lbMoved=false,350);
      }
      swipe=null;
    },{passive:true});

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
      if($('pair').open)return;
      const inInput = ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName);

      if (e.key === 'Escape') {
        if (!el.editModal.classList.contains('hidden')) {
          closeEditModal();
        } else if (!el.uploadModal.classList.contains('hidden')) {
          closeUploadModal();
        } else if (!el.lightbox.classList.contains('hidden')) {
          closeLightbox();
        } else if(document.body.classList.contains('drawer'))drawer(false);
        else if(picking)mode(false);
        else if(state.searchQuery||el.searchWrap.classList.contains('open'))clearSearch();
        else el.moreMenu.classList.add('hidden');
        return;
      }

      if (!el.lightbox.classList.contains('hidden') && el.editModal.classList.contains('hidden') && el.uploadModal.classList.contains('hidden')) {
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
        if(e.key==='/'&&!e.ctrlKey&&!e.metaKey&&!e.altKey){e.preventDefault();startSearch()}
        if (keyMap[e.key]) {
          if(e.key==='0')go('all');else go('category',keyMap[e.key]);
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
    if (state.db && importedBatches.includes(seed.batchId)) {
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
            favorite: raw.favorite === true,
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
      if(state.db)await dbPutMany(records);
      state.items.push(...records);
    }
    if(!state.db)return records.length;
    if (seed.items.some(raw=>raw.id&&!existingIds.has(raw.id)&&!records.some(x=>x.id===raw.id))){
      showToast('部分预置图片未能加载，请检查图片路径后刷新页面');
      return records.length;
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
      await importSeedDataIfNeeded();
      $('status').hidden=true;
    } catch (err) {
      console.error('数据库初始化失败:', err);
      state.db=null;
      $('status').textContent='浏览器存储不可用。当前仅供预览，请在普通浏览器窗口中打开以保存更改。';
      if(!state.items.length)await importSeedDataIfNeeded();
    }
    renderGallery();
  }

  init();
})();
