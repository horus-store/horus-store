/* ============================================================
   حورس ستور – تطبيق الواجهة (المتجر، الفلترة، السلة، الحجز)
   ============================================================ */
(function () {
  'use strict';

  const Horus = (window.Horus = window.Horus || {});
  const utils = Horus.utils;
  const icon = Horus.icon;
  const state = Horus.state;
  const repo = Horus.repo;
  const CFG = window.HORUS_CONFIG || {};
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const CHECKOUT_KEY = `${CFG.storagePrefix || 'horus_store_v1'}_checkout`;
  const PLACEHOLDER = 'assets/images/products/placeholder.svg';

  /**
   * ⚠️ رقم واتساب التاجر (حورس ستور) لاستقبال طلبات «بيع بالوسيط»
   * غيّر الرقم من هنا فقط (بالصيغة الدولية بدون + أو 00).
   */
  const CONSIGNMENT_MERCHANT_WHATSAPP = '201028172762';

  const app = {
    checkoutDraft: loadCheckoutDraft(),
    formErrors: {},
    pmQty: 1,
    pmProductId: null,
    drawerOpen: false
  };

  /* ----------------------------- أدوات مساعدة ----------------------------- */
  function categoryById(id) {
    return Horus.CATEGORIES.find((c) => c.id === id) || { id, name: 'أخرى', icon: 'box', desc: '' };
  }

  function loadCheckoutDraft() {
    try {
      const raw = localStorage.getItem(CHECKOUT_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (err) {
      return {};
    }
  }

  function saveCheckoutDraft() {
    try {
      localStorage.setItem(CHECKOUT_KEY, JSON.stringify(app.checkoutDraft || {}));
    } catch (err) { /* تجاهل */ }
  }

  function safeImage(url) {
    return utils.safeImageUrl(url) || PLACEHOLDER;
  }

  function localPhone(intl) {
    const d = utils.normalizePhone(intl, true);
    if (d.startsWith('20') && d.length >= 12) return `0${d.slice(2)}`;
    return d;
  }

  function productCode(product) {
    const raw = String(product.id || '').replace(/^p-/, '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    return `HR-${raw.slice(0, 6) || '0000'}`;
  }

  function defaultWaMessage() {
    return 'السلام عليكم 👋\nأنا زائر من متجر حورس ستور وعايز أستفسر عن قطع الكمبيوتر المتاحة.';
  }

  /** حالة المخزون والتوفر للقطعة */
  function getStockState(product) {
    const stock = Math.max(0, Math.floor(Number(product.stock) || 0));
    if (product.availability === 'sold_out' || stock <= 0) {
      return { key: 'out', label: 'نفذت الكمية', badgeClass: 'badge--stock-out', buyable: false, stock: 0, source: 'sold' };
    }
    if (product.availability === 'reserved') {
      return { key: 'reserved', label: 'محبوس – محجوز مؤقتاً', badgeClass: 'badge--reserved', buyable: false, stock, source: 'reserved' };
    }
    if (stock === 1) {
      return { key: 'low', label: 'كمية محدودة', badgeClass: 'badge--stock-low', buyable: true, stock: 1 };
    }
    return { key: 'in', label: `متوفر ${stock} قطع`, badgeClass: 'badge--stock', buyable: true, stock };
  }

  function stockStateIcon(key) {
    if (key === 'in') return icon('check-circle', '', 13);
    if (key === 'low') return icon('alert-triangle', '', 13);
    if (key === 'reserved') return icon('lock', '', 13);
    return icon('x', '', 13);
  }

  function formatPriceParts(value) {
    return utils.formatEGP(value).replace(/\s?ج\.م$/, '');
  }

  /* ============================================================
     الفلترة والعرض
     ============================================================ */
  function haystack(product) {
    return utils.normalizeArabic([
      product.name,
      (product.specs || []).join(' '),
      categoryById(product.category).name,
      product.warranty || '',
      product.condition === 'new' ? 'جديد' : 'مستعمل'
    ].join(' '));
  }

  function getFilteredProducts() {
    const f = state.filters;
    const q = utils.normalizeArabic(f.search || '');
    let list = state.products.slice();

    if (f.category !== 'all') list = list.filter((p) => p.category === f.category);
    if (f.condition !== 'all') list = list.filter((p) => p.condition === f.condition);
    if (q) list = list.filter((p) => haystack(p).includes(q));

    const discount = (p) => utils.discountPercent(p.price, p.oldPrice);
    const ts = (p) => {
      const t = new Date(p.createdAt || 0).getTime();
      return Number.isNaN(t) ? 0 : t;
    };

    const sorters = {
      featured: (a, b) => {
        const sa = getStockState(a).buyable ? 1 : 0;
        const sb = getStockState(b).buyable ? 1 : 0;
        if (sa !== sb) return sb - sa;
        const na = a.condition === 'new' ? 1 : 0;
        const nb = b.condition === 'new' ? 1 : 0;
        if (na !== nb) return nb - na;
        return discount(b) - discount(a) || ts(b) - ts(a);
      },
      newest: (a, b) => ts(b) - ts(a),
      'price-asc': (a, b) => Number(a.price) - Number(b.price),
      'price-desc': (a, b) => Number(b.price) - Number(a.price),
      discount: (a, b) => discount(b) - discount(a) || Number(a.price) - Number(b.price)
    };
    list.sort(sorters[f.sort] || sorters.featured);
    return list;
  }

  /* ----------------------------- الهيدر والأقسام ----------------------------- */
  function renderCategoryNav() {
    const nav = $('#categoryNav');
    if (!nav) return;
    const active = state.filters.category;
    const items = [
      `<button type="button" class="cat-link cat-link--all ${active === 'all' ? 'is-active' : ''}" data-category="all">${icon('grid', '', 16)}<span>كل القطع</span></button>`,
      '<span class="cat-nav__sep" aria-hidden="true"></span>'
    ];
    Horus.CATEGORIES.forEach((cat) => {
      const count = state.products.filter((p) => p.category === cat.id).length;
      items.push(`<button type="button" class="cat-link ${active === cat.id ? 'is-active' : ''}" data-category="${cat.id}" data-count="${count}">${icon(cat.icon, '', 16)}<span>${utils.escapeHtml(cat.name)}</span></button>`);
    });
    nav.innerHTML = items.join('');
  }

  function renderCategoryGrid() {
    const grid = $('#categoryGrid');
    if (!grid) return;
    const active = state.filters.category;
    grid.innerHTML = Horus.CATEGORIES.map((cat) => {
      const count = state.products.filter((p) => p.category === cat.id).length;
      return `
        <button type="button" class="category-card ${active === cat.id ? 'is-active' : ''} ${count === 0 ? 'is-empty' : ''}" data-category="${cat.id}" aria-pressed="${active === cat.id}">
          <span class="category-card__count" title="عدد القطع">${utils.toArabicDigits(count)}</span>
          <span class="category-card__icon">${icon(cat.icon, '', 26)}</span>
          <strong>${utils.escapeHtml(cat.name)}</strong>
          <small>${utils.escapeHtml(cat.desc)}</small>
        </button>`;
    }).join('');
  }

  function renderFooterCategories() {
    const list = $('#footerCategories');
    if (!list) return;
    list.innerHTML = Horus.CATEGORIES.map((cat) =>
      `<li><button type="button" class="footer-link-btn" data-category="${cat.id}">${utils.escapeHtml(cat.name)}</button></li>`
    ).join('');
  }

  function renderHeroStats() {
    const stockEl = $('#heroStockCount');
    if (stockEl) {
      const total = state.products.reduce((sum, p) => {
        const s = getStockState(p);
        return sum + (s.buyable ? s.stock : 0);
      }, 0);
      stockEl.textContent = utils.formatNumber(total);
    }
    const offerEl = $('#heroOffer');
    if (offerEl) {
      const maxDiscount = state.products.reduce((m, p) => Math.max(m, utils.discountPercent(p.price, p.oldPrice)), 0);
      offerEl.textContent = maxDiscount > 0 ? `${maxDiscount}%` : '0%';
    }
  }

  function applySettings() {
    const s = state.settings;
    const waHref = utils.whatsappUrl(s.whatsappNumber, defaultWaMessage());
    $$('[data-wa-link]').forEach((a) => { a.href = waHref; });
    $$('[data-wa-display]').forEach((el) => { el.textContent = localPhone(s.whatsappNumber); });
    $$('[data-pickup-address]').forEach((el) => { el.textContent = s.pickupAddress || 'فرع حورس ستور – مدينة نصر، القاهرة'; });
    $$('[data-store-hours]').forEach((el) => { el.textContent = s.storeHours || 'يومياً من 11 صباحاً حتى 10 مساءً'; });
    const year = $('#footerYear');
    if (year) year.textContent = new Date().getFullYear();
  }

  /* ----------------------------- بطاقة المنتج ----------------------------- */
  function specsPreview(specs) {
    const list = Array.isArray(specs) ? specs.filter(Boolean) : [];
    return list.slice(0, 4).map((line) => `<li title="${utils.escapeHtml(line)}">${utils.escapeHtml(line)}</li>`).join('');
  }

  function productCardHtml(product, index) {
    const st = getStockState(product);
    const discount = utils.discountPercent(product.price, product.oldPrice);
    const cat = categoryById(product.category);
    const isNew = product.condition === 'new';
    const condLabel = isNew ? 'جديد' : 'مستعمل';
    const img = safeImage(product.image);
    const fitClass = product.imageFit === 'cover' ? 'fit-cover' : '';
    const specs = Array.isArray(product.specs) ? product.specs.filter(Boolean) : [];
    const ship = Horus.shipping.normalizeProduct(product);

    const actionBtn = st.buyable
      ? `<button type="button" class="btn btn--primary btn-add" data-action="add">${icon('shopping-bag', '', 18)}<span>احجز القطعة</span></button>`
      : `<button type="button" class="btn btn-add btn--disabled-look" disabled>${icon(st.key === 'reserved' ? 'lock' : 'x', '', 18)}<span>${st.key === 'reserved' ? 'محبوس حالياً' : 'نفذت الكمية'}</span></button>`;

    return `
      <article class="product-card ${st.buyable ? '' : 'is-out'}" data-id="${utils.escapeHtml(product.id)}" style="animation-delay:${Math.min(index, 8) * 45}ms">
        <button type="button" class="product-card__media" data-action="view" aria-label="عرض تفاصيل ${utils.escapeHtml(product.name)}">
          <img src="${utils.escapeHtml(img)}" alt="${utils.escapeHtml(product.name)}" loading="lazy" class="${fitClass}" onerror="this.onerror=null;this.src='${PLACEHOLDER}'">
          <span class="product-card__badges">
            <span class="badge badge--condition-${isNew ? 'new' : 'used'}">${isNew ? icon('sparkles', '', 13) : icon('refresh', '', 13)}${condLabel}</span>
            ${discount > 0 ? `<span class="badge badge--discount">خصم ${discount}%</span>` : ''}
          </span>
          <span class="product-card__stock"><span class="badge ${st.badgeClass}">${stockStateIcon(st.key)}${utils.escapeHtml(st.label)}</span></span>
          <span class="media-zoom">${icon('eye', '', 14)} نظرة سريعة</span>
        </button>

        <div class="product-card__body">
          <div class="product-card__meta">
            <span class="product-card__cat">${icon(cat.icon, '', 15)} ${utils.escapeHtml(cat.name)}</span>
            <span class="product-card__code">${productCode(product)}</span>
          </div>

          <h3 class="product-card__title" data-action="view">${utils.escapeHtml(product.name)}</h3>

          <div class="product-card__perks">
            ${product.warranty ? `<span class="warranty-badge">${icon('shield-check', '', 14)} ${utils.escapeHtml(product.warranty)}</span>` : ''}
            <span class="shipping-badge shipping-badge--${ship.variable ? 'variable' : 'fixed'}" title="تكلفة الشحن">${icon('truck', '', 14)} الشحن: ${ship.variable ? Horus.shipping.VARIABLE_STOREFRONT : (ship.cost > 0 ? utils.formatEGP(ship.cost) : 'مجاني')}</span>
          </div>

          ${specs.length ? `<ul class="product-card__specs">${specsPreview(specs)}</ul>` : ''}
          ${st.stock >= 0 ? `<button type="button" class="product-card__more" data-action="view" style="color: ${st.stock <= 0 ? 'red' : 'green'};">${st.stock <= 0 ? 'نفدت الكمية' : 'الكمية المتاحة: ' + utils.toArabicDigits(st.stock)}</button>` : ''}

          <div class="product-card__foot">
            <div class="price-row">
              <div class="price-now">
                <small>السعر بعد الخصم</small>
                <strong>${formatPriceParts(product.price)}<span>ج.م</span></strong>
              </div>
              ${discount > 0 ? `<div class="price-old"><small>وفّر ${utils.formatNumber(Number(product.oldPrice) - Number(product.price))} ج.م</small><del>${utils.formatEGP(product.oldPrice)}</del></div>` : ''}
            </div>
            <div class="product-card__actions">
              ${actionBtn}
              <button type="button" class="btn btn--ghost btn--icon" data-action="view" aria-label="عرض تفاصيل ${utils.escapeHtml(product.name)}" title="التفاصيل الكاملة">${icon('eye', '', 18)}</button>
            </div>
          </div>
        </div>
      </article>`;
  }

  /* ----------------------------- شريط الفلاتر النشطة ----------------------------- */
  function renderActiveFilters() {
    const box = $('#activeFilters');
    if (!box) return;
    const f = state.filters;
    const chips = [];
    if (f.search) chips.push({ key: 'search', label: 'البحث', value: `«${f.search}»` });
    if (f.condition !== 'all') chips.push({ key: 'condition', label: 'الحالة', value: f.condition === 'new' ? 'جديد' : 'مستعمل' });
    if (f.category !== 'all') chips.push({ key: 'category', label: 'القسم', value: categoryById(f.category).name });

    if (!chips.length) {
      box.hidden = true;
      box.innerHTML = '';
      return;
    }
    box.hidden = false;
    box.innerHTML = chips.map((c) => `
      <span class="filter-chip">${c.label}: <b>${utils.escapeHtml(c.value)}</b>
        <button type="button" class="filter-chip__x" data-remove-filter="${c.key}" aria-label="إزالة الفلتر ${utils.escapeHtml(c.label)}">${icon('x', '', 13)}</button>
      </span>`).join('') +
      `<button type="button" class="filter-clear" data-remove-filter="all">مسح الكل</button>`;
  }

  function renderProducts() {
    const grid = $('#productGrid');
    const empty = $('#productsEmpty');
    if (!grid) return;
    const list = getFilteredProducts();
    const f = state.filters;

    grid.innerHTML = list.map(productCardHtml).join('');
    grid.hidden = list.length === 0;
    if (empty) empty.hidden = list.length !== 0;

    const count = $('#productsCount');
    if (count) {
      const n = list.length;
      count.textContent = n === 1 ? 'قطعة واحدة' : n === 2 ? 'قطعتان' : n <= 10 ? `${utils.toArabicDigits(n)} قطع` : `${n} قطعة`;
    }
    const subtitle = $('#productsSubtitle');
    if (subtitle) {
      const activeBits = [];
      if (f.category !== 'all') activeBits.push(categoryById(f.category).name);
      if (f.condition !== 'all') activeBits.push(f.condition === 'new' ? 'الجديد فقط' : 'المستعمل فقط');
      if (f.search) activeBits.push(`نتائج البحث عن «${f.search}»`);
      subtitle.textContent = activeBits.length
        ? `بنعرض ${activeBits.join(' • ')} — كل القطع مفحوصة وبتفاصيل واضحة قبل الحجز.`
        : 'جديدة ومستعملة… مفحوصة وبتفاصيل واضحة قبل الحجز.';
    }

    renderActiveFilters();
    renderCategoryNav();
    renderCategoryGrid();
  }

  /** Refresh the product grid from current state — call from admin.js syncStore() */
  app.refreshProducts = renderProducts;

  function syncFilterControls() {
    const f = state.filters;
    const search = $('#searchInput');
    if (search) {
      if (search.value !== f.search) search.value = f.search;
      const clear = $('#searchClear');
      if (clear) clear.hidden = !f.search;
    }
    $$('.quick-filter').forEach((btn) => {
      const active = btn.getAttribute('data-condition') === f.condition;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    const sort = $('#sortSelect');
    if (sort && sort.value !== f.sort) sort.value = f.sort;
  }

  function setFilter(patch, options) {
    const opts = options || {};
    Object.assign(state.filters, patch);
    if (opts.resetCategory) state.filters.category = 'all';
    syncFilterControls();
    renderProducts();
    if (opts.scroll) scrollToProducts();
  }

  function scrollToProducts() {
    const el = $('#products');
    if (!el) return;
    const header = $('#siteHeader');
    const offset = (header ? header.offsetHeight : 0) + 14;
    const top = el.getBoundingClientRect().top + window.pageYOffset - offset;
    window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  }

  function refreshStore() {
    applySettings();
    renderHeroStats();
    renderCategoryNav();
    renderCategoryGrid();
    renderFooterCategories();
    renderProducts();
    updateCartCount(false);
    if (app.drawerOpen) renderCart();
  }

  /* ============================================================
     السلة والحجز
     ============================================================ */
  function getCartLines() {
    const lines = [];
    state.cart.forEach((ci) => {
      const product = state.products.find((p) => p.id === ci.productId);
      if (!product) return;
      const st = getStockState(product);
      const qty = Math.max(1, Number(ci.qty) || 1);
      lines.push({
        product,
        qty,
        stockState: st,
        price: Number(product.price) || 0,
        oldPrice: Number(product.oldPrice) || 0,
        lineTotal: (Number(product.price) || 0) * qty,
        shipping: Horus.shipping.normalizeProduct(product)
      });
    });
    return lines;
  }

  /**
   * حساب الإجماليات:
   * - الشحن «المتغير» لا يُضاف منه أي مبلغ على الإجمالي (يتحدد حسب المحافظة عند التواصل).
   * - الشحن «الثابت» يُضاف مرة واحدة لكل قطعة (سطر) على الإجمالي.
   * - عند إيقاف الشحن: استلام من الفرع بدون أي تكلفة.
   */
  function getTotals() {
    const lines = getCartLines();
    const subtotal = lines.reduce((sum, l) => sum + l.lineTotal, 0);
    const savings = lines.reduce((sum, l) => sum + (l.oldPrice > l.price ? (l.oldPrice - l.price) * l.qty : 0), 0);
    const count = lines.reduce((sum, l) => sum + l.qty, 0);
    const shippingEnabled = !!state.settings.shippingEnabled;
    const hasVariable = lines.some((l) => l.shipping.variable);
    const hasFixed = lines.some((l) => !l.shipping.variable);
    const fixedShipping = lines.reduce((sum, l) => sum + (l.shipping.variable ? 0 : l.shipping.cost), 0);
    const shippingCost = shippingEnabled ? fixedShipping : 0;
    const shippingVariable = shippingEnabled && hasVariable;
    let shippingMode = 'pickup';
    if (shippingEnabled) shippingMode = hasVariable ? (hasFixed ? 'mixed' : 'variable') : 'fixed';
    return {
      lines, subtotal, savings, count,
      shippingEnabled, shippingMode, shippingVariable,
      shippingCost,
      total: subtotal + shippingCost
    };
  }

  function updateCartCount(bump) {
    const el = $('#cartCount');
    if (!el) return;
    const count = (state.cart || []).reduce((sum, ci) => sum + (Number(ci.qty) || 0), 0);
    el.textContent = utils.toArabicDigits(count);
    el.classList.toggle('is-empty', count === 0);
    if (bump) {
      el.classList.remove('bump');
      void el.offsetWidth;
      el.classList.add('bump');
    }
  }

  function addToCart(productId, qty) {
    const product = state.products.find((p) => p.id === productId);
    if (!product) return false;
    const st = getStockState(product);
    if (!st.buyable) {
      Horus.ui.toast('warn', 'القطعة غير متاحة للحجز حالياً', st.key === 'reserved' ? 'القطعة محبوسة (محجوزة مؤقتاً).' : 'نفذت الكمية من هذه القطعة.');
      return false;
    }
    const wanted = Math.max(1, Math.floor(Number(qty) || 1));
    const existing = state.cart.find((ci) => ci.productId === productId);
    const currentQty = existing ? Number(existing.qty) || 0 : 0;
    let nextQty = currentQty + wanted;
    if (nextQty > st.stock) {
      nextQty = st.stock;
      if (currentQty >= st.stock) {
        Horus.ui.toast('warn', 'الكمية المتاحة محدودة', `المتاح من هذه القطعة ${st.stock} فقط، وهي موجودة بالفعل في سلتك.`);
        return false;
      }
      Horus.ui.toast('info', 'تم تعديل الكمية', `المتاح من هذه القطعة ${st.stock} فقط، فتم ضبط الكمية على ${st.stock}.`);
    }
    if (existing) existing.qty = nextQty;
    else state.cart.push({ productId, qty: nextQty });

    state.cart = state.cart.filter((ci) => ci.qty > 0);
    repo.saveCart();
    updateCartCount(true);
    if (app.drawerOpen) renderCart();
    return true;
  }

  function setCartQty(productId, nextQty) {
    const entry = state.cart.find((ci) => ci.productId === productId);
    if (!entry) return;
    const product = state.products.find((p) => p.id === productId);
    const st = product ? getStockState(product) : { stock: 0, buyable: false };
    const qty = Math.floor(Number(nextQty) || 0);
    if (qty <= 0) {
      removeFromCart(productId);
      return;
    }
    if (qty > st.stock) {
      Horus.ui.toast('warn', 'الكمية المتاحة محدودة', `المتاح من هذه القطعة ${st.stock} فقط.`);
      entry.qty = st.stock;
    } else {
      entry.qty = qty;
    }
    repo.saveCart();
    updateCartCount(true);
    renderCart();
  }

  function removeFromCart(productId) {
    const product = state.products.find((p) => p.id === productId);
    state.cart = state.cart.filter((ci) => ci.productId !== productId);
    repo.saveCart();
    updateCartCount(true);
    renderCart();
    Horus.ui.toast('info', 'تم حذف القطعة من السلة', product ? product.name : '');
  }

  /* ----------------------------- رسم السلة ----------------------------- */
  function cartItemHtml(line) {
    const p = line.product;
    const st = line.stockState;
    const img = safeImage(p.image);
    const fitClass = p.imageFit === 'cover' ? 'fit-cover' : '';
    const isNew = p.condition === 'new';
    const ship = line.shipping || Horus.shipping.normalizeProduct(p);
    return `
      <div class="cart-item" data-id="${utils.escapeHtml(p.id)}">
        <div class="cart-item__media"><img src="${utils.escapeHtml(img)}" alt="${utils.escapeHtml(p.name)}" class="${fitClass}" onerror="this.onerror=null;this.src='${PLACEHOLDER}'"></div>
        <div class="cart-item__info">
          <div class="cart-item__name">${utils.escapeHtml(p.name)}</div>
          <div class="cart-item__tags">
            <span class="badge badge--condition-${isNew ? 'new' : 'used'}">${isNew ? 'جديد' : 'مستعمل'}</span>
            <span class="badge ${st.badgeClass}">${utils.escapeHtml(st.label)}</span>
          </div>
          ${p.warranty ? `<span class="cart-item__warranty">${icon('shield-check', '', 12)} ${utils.escapeHtml(p.warranty)}</span>` : ''}
          <span class="cart-item__shipping ${ship.variable ? 'is-variable' : ''}">${icon('truck', '', 12)} الشحن: ${ship.variable ? Horus.shipping.VARIABLE_STOREFRONT : (ship.cost > 0 ? utils.formatEGP(ship.cost) : 'مجاني')}</span>
          <div class="cart-item__row">
            <div class="qty" role="group" aria-label="تعديل الكمية">
              <button type="button" data-qty-action="inc" ${line.qty >= st.stock ? 'disabled' : ''} aria-label="زيادة الكمية">${icon('plus', '', 14)}</button>
              <span aria-live="polite">${utils.toArabicDigits(line.qty)}</span>
              <button type="button" data-qty-action="dec" aria-label="تقليل الكمية">${icon('minus', '', 14)}</button>
            </div>
            <span class="cart-item__price">${utils.formatEGP(line.lineTotal)}</span>
          </div>
        </div>
        <button type="button" class="cart-item__remove" data-remove-item aria-label="حذف ${utils.escapeHtml(p.name)} من السلة">${icon('trash', '', 15)}</button>
        ${!st.buyable ? `<div class="cart-item__note">${icon('alert-triangle', '', 14)} هذه القطعة غير متاحة حالياً — يرجى حذفها من السلة للمتابعة.</div>` : (line.qty > st.stock ? `<div class="cart-item__note">${icon('alert-triangle', '', 14)} الكمية المطلوبة أكبر من المتاح (${st.stock}) — سيتم تعديلها تلقائياً.</div>` : '')}
      </div>`;
  }

  function shippingNoteHtml(totals) {
    const s = state.settings;
    if (!s.shippingEnabled) {
      return `
        <div class="delivery-note delivery-note--pickup">
          ${icon('store', '', 18)}
          <div><strong>الشحن متوقف مؤقتاً</strong> — متاح لك <strong>استلام مجاني من الفرع</strong>: ${utils.escapeHtml(s.pickupAddress || 'فرع حورس ستور')}${s.storeHours ? ` <br>مواعيد العمل: ${utils.escapeHtml(s.storeHours)}` : ''}<br>بعد تأكيد الحجز على واتساب هيتم تجهيز قطعك للاستلام.</div>
        </div>`;
    }
    const mode = totals ? totals.shippingMode : 'variable';
    const fixedText = totals && totals.shippingCost > 0 ? utils.formatEGP(totals.shippingCost) : '';
    if (mode === 'variable') {
      return `
        <div class="delivery-note">
          ${icon('truck', '', 18)}
          <div>الشحن متاح لكل محافظات مصر — تكلفة الشحن <strong>${Horus.shipping.VARIABLE_STOREFRONT}</strong>، مش بتتضاف على إجمالي الطلب وهنتواصل معاك على واتساب لتحديدها حسب محافظتك.</div>
        </div>`;
    }
    if (mode === 'mixed') {
      return `
        <div class="delivery-note">
          ${icon('truck', '', 18)}
          <div>الشحن متاح لكل محافظات مصر — في قطع بشحن <strong>ثابت ${fixedText || 'مجاني'}</strong> بيتضاف على الإجمالي، وقطع بشحن <strong>${Horus.shipping.VARIABLE_STOREFRONT}</strong> مش بتتضاف على الإجمالي وهتتحدد حسب المحافظة عند التواصل.</div>
        </div>`;
    }
    return `
      <div class="delivery-note">
        ${icon('truck', '', 18)}
        <div>${totals && totals.shippingCost > 0
          ? `الشحن متاح لكل محافظات مصر — تكلفة الشحن <strong>${utils.formatEGP(totals.shippingCost)}</strong> وتُضاف تلقائياً على إجمالي الطلب.`
          : 'الشحن متاح لكل محافظات مصر و<strong>مجاني حالياً</strong> على كل الطلبات 🎉'}</div>
      </div>`;
  }

  /** صفوف تكلفة الشحن في ملخص الطلب (تُستخدم في السلة ونافذة نجاح الحجز) */
  function summaryShippingRowsHtml(totals) {
    let rows;
    if (!totals.shippingEnabled) {
      rows = [{ label: 'الاستلام من الفرع', value: 'مجاني', variable: false }];
    } else if (totals.shippingMode === 'variable') {
      rows = [{ label: 'تكلفة الشحن', value: Horus.shipping.VARIABLE_STOREFRONT, variable: true }];
    } else if (totals.shippingMode === 'mixed') {
      const fixedLabel = totals.shippingCost > 0 ? utils.formatEGP(totals.shippingCost) : 'مجاني';
      rows = [
        { label: 'تكلفة الشحن (قطع بسعر ثابت)', value: fixedLabel, variable: false },
        { label: 'تكلفة الشحن (قطع بسعر متغير)', value: Horus.shipping.VARIABLE_STOREFRONT, variable: true }
      ];
    } else {
      rows = [{ label: 'تكلفة الشحن', value: totals.shippingCost > 0 ? utils.formatEGP(totals.shippingCost) : 'مجاني 🎉', variable: false }];
    }
    return rows.map((r) => `<div class="summary-row ${r.variable ? 'summary-row--variable' : ''}"><span>${utils.escapeHtml(r.label)}</span><span>${utils.escapeHtml(r.value)}</span></div>`).join('');
  }

  function summaryVariableNoteHtml(totals) {
    if (!totals.shippingVariable) return '';
    return `<p class="summary-variable-note">${icon('info', '', 14)} <span>الشحن المتغير مش مضاف على الإجمالي — هيتحدد حسب المحافظة عند التواصل على واتساب.</span></p>`;
  }

  function renderCart() {
    const body = $('#cartDrawerBody');
    const foot = $('#cartDrawerFoot');
    const subtitle = $('#cartDrawerSubtitle');
    const title = $('#cartDrawerTitle');
    if (!body || !foot) return;

    const totals = getTotals();
    if (title) title.textContent = 'سلة الحجوزات';

    if (!totals.lines.length) {
      if (subtitle) subtitle.textContent = 'لسه مضفتش أي قطع';
      body.innerHTML = `
        <div class="cart-empty">
          <span class="cart-empty__icon">${icon('shopping-bag', '', 40)}</span>
          <h3>سلة الحجوزات فاضية</h3>
          <p>اختار القطع اللي محتاجها من تشكيلة حورس واحجزها في خطوة واحدة عبر واتساب.</p>
          <button type="button" class="btn btn--primary" data-cart-action="browse">${icon('grid', '', 18)} تصفح القطع المتاحة</button>
        </div>`;
      foot.hidden = true;
      foot.innerHTML = '';
      return;
    }

    if (subtitle) subtitle.textContent = `${totals.count === 1 ? 'قطعة واحدة' : totals.count === 2 ? 'قطعتان' : `${utils.toArabicDigits(totals.count)} قطع`} جاهزة للحجز`;

    const d = app.checkoutDraft || {};
    const errors = app.formErrors || {};
    const fieldError = (key) => errors[key] ? `<span class="field__error">${icon('alert-circle', '', 13)} ${utils.escapeHtml(errors[key])}</span>` : '';
    const govSelected = d.governorate || '';

    body.innerHTML = `
      <div class="cart-items">
        ${totals.lines.map(cartItemHtml).join('')}
      </div>

      <form class="checkout-form" id="checkoutForm" novalidate autocomplete="on">
        <div class="form-card">
          <div class="form-card__title">${icon('user', '', 18)} بيانات الحجز <small>كل الحقول المطلوبة عليها *</small></div>
          <div class="form-grid">
            <div class="field field--full ${errors.name ? 'has-error' : ''}">
              <label for="coName">الاسم بالكامل <span class="req">*</span></label>
              <input id="coName" name="name" type="text" placeholder="مثال: أحمد محمد علي" maxlength="80" autocomplete="name" value="${utils.escapeHtml(d.name || '')}">
              ${fieldError('name')}
            </div>
            <div class="field field--full ${errors.phone ? 'has-error' : ''}">
              <label for="coPhone">رقم الموبايل / واتساب <span class="req">*</span></label>
              <input id="coPhone" name="phone" type="tel" inputmode="tel" placeholder="01xxxxxxxxx" maxlength="16" autocomplete="tel" value="${utils.escapeHtml(d.phone || '')}">
              <span class="field__hint">هنستخدم الرقم ده للتواصل معاك وتأكيد الحجز على واتساب.</span>
              ${fieldError('phone')}
            </div>
          </div>
        </div>

        <div class="form-card">
          <div class="form-card__title">${icon(state.settings.shippingEnabled ? 'truck' : 'store', '', 18)} طريقة الاستلام</div>
          ${state.settings.shippingEnabled ? `
            <div class="form-grid">
              <div class="field field--full ${errors.governorate ? 'has-error' : ''}">
                <label for="coGov">المحافظة <span class="req">*</span></label>
                <select id="coGov" name="governorate">
                  <option value="">اختر المحافظة</option>
                  ${Horus.GOVERNORATES.map((g) => `<option value="${utils.escapeHtml(g)}" ${govSelected === g ? 'selected' : ''}>${utils.escapeHtml(g)}</option>`).join('')}
                </select>
                ${fieldError('governorate')}
              </div>
              <div class="field field--full ${errors.address ? 'has-error' : ''}">
                <label for="coAddress">العنوان بالتفصيل <span class="req">*</span></label>
                <input id="coAddress" name="address" type="text" placeholder="الحي / الشارع / رقم العقار" maxlength="160" autocomplete="street-address" value="${utils.escapeHtml(d.address || '')}">
                ${fieldError('address')}
              </div>
            </div>` : `
            <div class="form-grid">
              <div class="field field--full">
                <label for="coBranch">مكان الاستلام</label>
                <input id="coBranch" type="text" value="${utils.escapeHtml(state.settings.pickupAddress || 'فرع حورس ستور')}" readonly tabindex="-1" style="background:#F8FAFC;color:#334155;font-weight:600">
              </div>
            </div>`}
          ${shippingNoteHtml(totals)}
        </div>

        <div class="form-card">
          <div class="form-card__title">${icon('message-circle', '', 18)} ملاحظات إضافية <small>اختياري</small></div>
          <div class="field">
            <textarea id="coNotes" name="notes" placeholder="مثال: محتاج القطعة تكون متوافقة مع لوحة B650، أو موعد مناسب للتوصيل…" maxlength="400">${utils.escapeHtml(d.notes || '')}</textarea>
          </div>
        </div>
      </form>`;

    foot.hidden = false;
    foot.innerHTML = `
      <div class="order-summary">
        <div class="summary-row"><span>المجموع الفرعي (${totals.count === 1 ? 'قطعة واحدة' : `${utils.toArabicDigits(totals.count)} قطع`})</span><span>${utils.formatEGP(totals.subtotal)}</span></div>
        ${totals.savings > 0 ? `<div class="summary-row summary-row--discount"><span>وفرت مع خصومات حورس</span><span>− ${utils.formatEGP(totals.savings)}</span></div>` : ''}
        ${summaryShippingRowsHtml(totals)}
        <div class="summary-row summary-row--total"><span>الإجمالي المطلوب</span><span>${utils.formatEGP(totals.total)}</span></div>
      </div>
      ${summaryVariableNoteHtml(totals)}
      <button type="button" class="btn btn--primary btn--lg btn--block" id="confirmOrderBtn" data-confirm-order>
        ${icon('whatsapp', '', 21)} تأكيد الحجز عبر واتساب
      </button>
      <p class="foot-note">${icon('shield-check', '', 15)} <span>بالضغط على الزر يتم حفظ حجزك وفتح واتساب برسالة جاهزة فيها تفاصيل طلبك — راجعها واضغط إرسال.</span></p>`;
  }

  /* ----------------------------- التحقق من البيانات ----------------------------- */
  function readCheckoutForm() {
    const form = $('#checkoutForm');
    if (!form) return null;
    const data = {};
    new FormData(form).forEach((value, key) => {
      data[key] = typeof value === 'string' ? value.trim() : value;
    });
    return data;
  }

  function validateCheckout(data) {
    const errors = {};
    if (!data.name || data.name.length < 3) errors.name = 'اكتب اسمك بالكامل (3 أحرف على الأقل).';
    if (!utils.isValidEgyptPhone(data.phone)) errors.phone = 'اكتب رقم موبايل مصري صحيح مثل 01012345678.';
    if (state.settings.shippingEnabled) {
      if (!data.governorate || !Horus.GOVERNORATES.includes(data.governorate)) errors.governorate = 'اختر المحافظة.';
      if (!data.address || data.address.length < 10) errors.address = 'اكتب العنوان بالتفصيل (الحي، الشارع، رقم العقار).';
    }
    return errors;
  }

  function showFormErrors(errors) {
    app.formErrors = errors || {};
    if (Object.keys(app.formErrors).length) {
      renderCart();
      const firstKey = Object.keys(app.formErrors)[0];
      const fieldMap = { name: '#coName', phone: '#coPhone', governorate: '#coGov', address: '#coAddress' };
      const input = $(fieldMap[firstKey] || '#coName');
      if (input) {
        try { input.focus({ preventScroll: false }); input.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (err) { /* تجاهل */ }
      }
      Horus.ui.toast('error', 'راجع البيانات المطلوبة', app.formErrors[firstKey]);
      return true;
    }
    return false;
  }

  /* ----------------------------- بناء الطلب ورسالة واتساب ----------------------------- */
  function generateOrderId() {
    const now = new Date();
    const y = String(now.getFullYear()).slice(-2);
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let rand = '';
    for (let i = 0; i < 4; i++) rand += chars[Math.floor(Math.random() * chars.length)];
    return `HR-${y}${m}${d}-${rand}`;
  }

  function buildOrderMessage(order) {
    const lines = [];
    const c = order.customer;
    lines.push('🛒 *طلب حجز جديد – حورس ستور*');
    lines.push('━━━━━━━━━━━━━━━━━━');
    lines.push(`🧾 رقم الحجز: *${order.id}*`);
    lines.push(`👤 الاسم: ${c.name}`);
    lines.push(`📱 واتساب: ${c.phone}`);
    const shipSummary = Horus.shipping.orderSummary(order);
    if (order.shippingEnabled) {
      lines.push(`📍 المحافظة: ${c.governorate}`);
      lines.push(`🏠 العنوان: ${c.address}`);
    } else {
      lines.push('🏬 الاستلام: استلام مجاني من الفرع');
      if (c.pickupAddress) lines.push(`📌 عنوان الفرع: ${c.pickupAddress}`);
    }
    lines.push('━━━━━━━━━━━━━━━━━━');
    lines.push('📦 *القطع المحجوزة:*');
    order.items.forEach((item, index) => {
      const cond = item.condition === 'new' ? 'جديد' : 'مستعمل';
      lines.push(`${index + 1}) ${item.name}`);
      lines.push(`   الحالة: ${cond} | الكمية: ${item.qty} | السعر: ${utils.formatEGP(item.price)}`);
      if (item.warranty) lines.push(`   الضمان: ${item.warranty}`);
      if (item.shippingType) {
        lines.push(`   الشحن: ${item.shippingType === 'fixed' ? (Number(item.shippingCost) > 0 ? utils.formatEGP(item.shippingCost) : 'مجاني') : Horus.shipping.VARIABLE_WA}`);
      }
    });
    lines.push('━━━━━━━━━━━━━━━━━━');
    if (c.notes) lines.push(`📝 ملاحظات: ${c.notes}`);
    lines.push(`💰 المجموع الفرعي: ${utils.formatEGP(order.subtotal)}`);
    if (order.savings > 0) lines.push(`🎁 إجمالي الخصم: ${utils.formatEGP(order.savings)}`);
    if (order.shippingEnabled) {
      // الشحن المتغير: «تكلفة الشحن: متغيرة (يتم تحديدها عند التواصل)» بدون إضافة أي مبلغ على الإجمالي
      shipSummary.rows.forEach((row) => {
        lines.push(`🚚 ${row.label}: ${row.value}`);
      });
    } else {
      lines.push('🚚 الاستلام من الفرع: مجاني');
    }
    lines.push(`✅ *الإجمالي النهائي: ${utils.formatEGP(order.total)}*`);
    lines.push(`🕒 التاريخ: ${utils.formatDateTime(order.createdAt)}`);
    lines.push('');
    lines.push('من فضلكم أكدوا توفر الحجز وموعد الاستلام/الشحن. شكراً 🙏');
    return lines.join('\n');
  }

  async function submitOrder(event) {
    if (event) event.preventDefault();
    const btn = $('#confirmOrderBtn');
    const data = readCheckoutForm();
    if (!data) return;

    app.checkoutDraft = { name: data.name, phone: data.phone, governorate: data.governorate || '', address: data.address || '', notes: data.notes || '' };
    saveCheckoutDraft();

    // إذا كان الشحن متوقفاً نحذف حقول العنوان من المسودة
    if (!state.settings.shippingEnabled) {
      app.checkoutDraft.governorate = '';
      app.checkoutDraft.address = '';
    }

    const errors = validateCheckout(data);
    if (showFormErrors(errors)) return;

    // إعادة التحقق من توفر القطع قبل الحفظ
    const totals = getTotals();
    if (!totals.lines.length) {
      Horus.ui.toast('warn', 'السلة فاضية', 'أضف قطعة واحدة على الأقل قبل تأكيد الحجز.');
      renderCart();
      return;
    }
    for (const line of totals.lines) {
      if (!line.stockState.buyable || line.qty > line.stockState.stock) {
        Horus.ui.toast('error', 'تغيرت الكمية المتاحة', `قطعة «${line.product.name}» غير متاحة بالكمية المطلوبة حالياً. راجع السلة.`);
        repo.reconcileCart();
        renderCart();
        updateCartCount(false);
        renderProducts();
        return;
      }
    }

    if (btn) {
      btn.disabled = true;
      btn.innerHTML = `${icon('refresh', '', 19)} جاري حفظ الحجز…`;
    }

    const prevProducts = JSON.parse(JSON.stringify(state.products));
    const prevOrders = JSON.parse(JSON.stringify(state.orders));

    try {
      const now = new Date().toISOString();
      const order = {
        id: generateOrderId(),
        customer: {
          name: data.name,
          phone: utils.normalizePhone(data.phone, false),
          phoneIntl: utils.normalizePhone(data.phone, true),
          governorate: state.settings.shippingEnabled ? data.governorate : '',
          address: state.settings.shippingEnabled ? data.address : '',
          pickupAddress: state.settings.shippingEnabled ? '' : (state.settings.pickupAddress || ''),
          notes: data.notes || ''
        },
        items: totals.lines.map((line) => ({
          productId: line.product.id,
          name: line.product.name,
          category: line.product.category,
          condition: line.product.condition,
          price: line.price,
          qty: line.qty,
          warranty: line.product.warranty || '',
          shippingType: line.shipping.type,
          shippingCost: line.shipping.variable ? 0 : line.shipping.cost,
          image: line.product.image || '',
          imageFit: line.product.imageFit || 'contain'
        })),
        subtotal: totals.subtotal,
        savings: totals.savings,
        shippingEnabled: totals.shippingEnabled,
        shippingMode: totals.shippingMode,
        shippingVariable: totals.shippingVariable,
        shippingCost: totals.shippingCost,
        total: totals.total,
        status: 'pending',
        stockRestored: false,
        createdAt: now
      };

      // خصم الكميات من المخزون
      order.items.forEach((item) => {
        const product = state.products.find((p) => p.id === item.productId);
        if (!product) return;
        product.stock = Math.max(0, Math.floor(Number(product.stock) || 0) - item.qty);
        if (product.stock === 0) product.availability = 'sold_out';
      });

      state.orders.unshift(order);
      // Save orders to Firestore
      const orderRef = Horus.db.collection('orders');
      const orderDocRef = orderRef.doc(order.id);
      await orderDocRef.set({
        id: order.id,
        customer: order.customer,
        items: order.items,
        subtotal: order.subtotal,
        shippingEnabled: order.shippingEnabled,
        shippingCost: order.shippingCost,
        shippingMode: order.shippingMode,
        shippingVariable: order.shippingVariable,
        total: order.total,
        status: order.status,
        stockRestored: order.stockRestored,
        createdAt: order.createdAt
      }, { merge: true });
      // Save products to Firestore
      const productRef = Horus.db.collection('products');
      const productBatch = Horus.db.batch();
      state.products.forEach((product) => {
        const docRef = productRef.doc(product.id);
        productBatch.update(docRef, {
          id: product.id,
          name: product.name,
          category: product.category,
          condition: product.condition,
          stock: product.stock,
          availability: product.availability,
          warranty: product.warranty,
          price: product.price,
          oldPrice: product.oldPrice,
          specs: product.specs,
          image: product.image,
          imageFit: product.imageFit,
          createdAt: product.createdAt
        });
      });
      await productBatch.commit();

      // تفريغ السلة والمسودة
      state.cart = [];
      repo.saveCart();
      app.checkoutDraft = {};
      saveCheckoutDraft();
      app.formErrors = {};

      const message = buildOrderMessage(order);
      const url = utils.whatsappUrl(state.settings.whatsappNumber, message);

      // تحديث الواجهة
      updateCartCount(false);
      renderHeroStats();
      renderProducts();
      closeDrawer(true);

      let popupBlocked = false;
      try {
        const win = window.open(url, '_blank');
        if (win) { try { win.opener = null; } catch (err) { /* تجاهل */ } }
        else popupBlocked = true;
      } catch (err) {
        popupBlocked = true;
      }

      showOrderSuccess(order, url, popupBlocked);
    } catch (err) {
      console.error('[Horus Store] فشل حفظ الطلب:', err);
      state.products = prevProducts;
      state.orders = prevOrders;
      try {
        // Save orders to Firestore
        const orderRef = Horus.db.collection('orders');
        await orderRef.doc(order.id).set({
          id: order.id,
          customer: order.customer,
          items: order.items,
          subtotal: order.subtotal,
          shippingEnabled: order.shippingEnabled,
          shippingCost: order.shippingCost,
          shippingMode: order.shippingMode,
          shippingVariable: order.shippingVariable,
          total: order.total,
          status: order.status,
          stockRestored: order.stockRestored,
          createdAt: order.createdAt
        }, { merge: true });
        // Save products to Firestore
        const productRef = Horus.db.collection('products');
        const productBatch = Horus.db.batch();
        state.products.forEach((product) => {
          const docRef = productRef.doc(product.id);
          productBatch.update(docRef, {
            id: product.id,
            name: product.name,
            category: product.category,
            condition: product.condition,
            stock: product.stock,
            availability: product.availability,
            warranty: product.warranty,
            price: product.price,
            oldPrice: product.oldPrice,
            specs: product.specs,
            image: product.image,
            imageFit: product.imageFit,
            createdAt: product.createdAt
          });
        });
        await productBatch.commit();
      } catch (e2) { /* تجاهل */ }
      Horus.ui.toast('error', 'تعذر حفظ الحجز', (err && err.message) || 'حدث خطأ غير متوقع، حاول مرة أخرى.');
      renderCart();
    }
  }

  function showOrderSuccess(order, url, popupBlocked) {
    const shipSummary = Horus.shipping.orderSummary(order);
    const invoiceRows = shipSummary.rows.map((r) => `
      <div class="summary-row ${r.variable ? 'summary-row--variable' : ''}"><span>${utils.escapeHtml(r.label)}</span><span>${utils.escapeHtml(r.value)}</span></div>`).join('');
    const html = `
      <div class="modal__body" style="padding-top:24px">
        <div style="text-align:center;display:flex;flex-direction:column;align-items:center;gap:8px">
          <span style="width:78px;height:78px;border-radius:50%;display:grid;place-items:center;background:var(--green-bg);color:var(--green);border:1px solid var(--green-border)">
            ${icon('check-circle', '', 40)}
          </span>
          <h3 style="font-size:21px;font-weight:800;margin-top:6px">تم حفظ حجزك بنجاح 🎉</h3>
          <p style="color:var(--muted);font-size:14px;line-height:1.9;max-width:420px">
            رقم الحجز <b style="color:var(--navy);direction:ltr;display:inline-block">${utils.escapeHtml(order.id)}</b> —
            ${popupBlocked
              ? 'المتصفح منع فتح واتساب تلقائياً. اضغط الزر بالأسفل لإرسال رسالة الطلب لفريق حورس.'
              : 'فتحنا لك واتساب برسالة جاهزة فيها تفاصيل طلبك. راجع الرسالة واضغط <b>إرسال</b> لتأكيد الحجز مع فريق حورس.'}
          </p>
          <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin-top:4px">
            <span class="badge badge--neutral">الإجمالي: <b style="color:var(--navy)">${utils.formatEGP(order.total)}</b></span>
            <span class="badge badge--neutral">${order.items.length === 1 ? 'قطعة واحدة' : `${utils.toArabicDigits(order.items.length)} قطع`}</span>
            <span class="badge badge--stock">${icon('shield-check', '', 13)} بياناتك محفوظة</span>
          </div>
          <div class="order-summary success-invoice">
            <div class="summary-row"><span>المجموع الفرعي</span><span>${utils.formatEGP(order.subtotal)}</span></div>
            ${order.savings > 0 ? `<div class="summary-row summary-row--discount"><span>إجمالي الخصم</span><span>− ${utils.formatEGP(order.savings)}</span></div>` : ''}
            ${invoiceRows}
            <div class="summary-row summary-row--total"><span>الإجمالي المطلوب</span><span>${utils.formatEGP(order.total)}</span></div>
          </div>
          ${shipSummary.variable ? `<p class="summary-variable-note">${icon('info', '', 14)} <span>الشحن المتغير مش مضاف على الإجمالي — هيتحدد حسب المحافظة عند التواصل على واتساب.</span></p>` : ''}
        </div>
      </div>
      <div class="modal__foot" style="justify-content:center">
        <a class="btn btn--primary btn--lg" href="${utils.escapeHtml(url)}" target="_blank" rel="noopener" data-autofocus>
          ${icon('whatsapp', '', 20)} فتح واتساب وإرسال الطلب
        </a>
        <button type="button" class="btn btn--ghost btn--lg" data-modal-close>إغلاق</button>
      </div>`;
    Horus.ui.openModal(html, { size: 'sm', label: 'تم تأكيد الحجز' });
    Horus.ui.toast('success', 'تم حفظ الحجز', `رقم الحجز ${order.id} — كمل الإرسال على واتساب.`, { duration: 5200 });
  }

  /* ----------------------------- نافذة تفاصيل المنتج ----------------------------- */
  function productModalHtml(product) {
    const st = getStockState(product);
    const discount = utils.discountPercent(product.price, product.oldPrice);
    const cat = categoryById(product.category);
    const isNew = product.condition === 'new';
    const img = safeImage(product.image);
    const fitClass = product.imageFit === 'cover' ? 'fit-cover' : '';
    const specs = Array.isArray(product.specs) ? product.specs.filter(Boolean) : [];
    const maxQty = st.buyable ? Math.max(1, st.stock) : 1;
    const qty = Math.min(Math.max(1, app.pmQty || 1), maxQty);
    const save = discount > 0 ? Number(product.oldPrice) - Number(product.price) : 0;
    const ship = Horus.shipping.normalizeProduct(product);
    const shipLabel = utils.productShippingLabel(product);
    const askUrl = utils.whatsappUrl(state.settings.whatsappNumber,
      `السلام عليكم 👋\nعايز أستفسر عن: ${product.name}\nالسعر المعروض: ${utils.formatEGP(product.price)}\nالحالة: ${isNew ? 'جديد' : 'مستعمل'}${product.warranty ? `\nالضمان: ${product.warranty}` : ''}\nتكلفة الشحن: ${Horus.shipping.productWaLabel(product)}\nهل متاح حالياً؟`);

    return `
      <div class="modal__head">
        <div>
          <h2 class="modal__title">${icon('eye', '', 20)} تفاصيل القطعة</h2>
          <p class="modal__subtitle">${utils.escapeHtml(cat.name)} • ${productCode(product)}</p>
        </div>
        <button type="button" class="icon-btn" data-modal-close aria-label="إغلاق النافذة">${icon('x', '', 20)}</button>
      </div>
      <div class="modal__body">
        <div class="pm">
          <div class="pm__media">
            <img src="${utils.escapeHtml(img)}" alt="${utils.escapeHtml(product.name)}" class="${fitClass}" onerror="this.onerror=null;this.src='${PLACEHOLDER}'">
            <div class="pm__badges">
              <span class="badge badge--condition-${isNew ? 'new' : 'used'}">${isNew ? icon('sparkles', '', 13) : icon('refresh', '', 13)}${isNew ? 'جديد' : 'مستعمل'}</span>
              ${discount > 0 ? `<span class="badge badge--discount">خصم ${discount}%</span>` : ''}
            </div>
          </div>
          <div class="pm__info">
            <div class="pm__meta">
              <span class="product-card__cat">${icon(cat.icon, '', 15)} ${utils.escapeHtml(cat.name)}</span>
              <span class="badge ${st.badgeClass}">${stockStateIcon(st.key)}${utils.escapeHtml(st.label)}</span>
            </div>
            <h3 class="pm__title">${utils.escapeHtml(product.name)}</h3>
            <div class="pm__warranty-row">
              ${product.warranty ? `<span class="warranty-badge">${icon('shield-check', '', 14)} ${utils.escapeHtml(product.warranty)}</span>` : ''}
              <span class="warranty-badge shipping-badge shipping-badge--${ship.variable ? 'variable' : 'fixed'}">${icon('truck', '', 14)} الشحن: ${utils.escapeHtml(shipLabel)}</span>
              <span class="warranty-badge" style="background:var(--green-bg);border-color:var(--green-border);color:var(--green)">${icon('badge-check', '', 14)} مفحوصة قبل التسليم</span>
            </div>
            <p class="pm__desc">${isNew
              ? 'قطعة جديدة أصلية 100% بالضمان المعلن، متوفرة للاستلام من فرع حورس ستور أو الشحن لكل المحافظات.'
              : 'قطعة مستعملة بحالة ممتازة، تم فحصها واختبارها بالكامل من فريق حورس وهي مغطاة بضمان التست المعلن.'}</p>

            ${specs.length ? `
              <div class="pm__specs">
                <h4>${icon('clipboard-list', '', 16)} المواصفات والتفاصيل</h4>
                <ul>${specs.map((s) => `<li>${utils.escapeHtml(s)}</li>`).join('')}</ul>
              </div>` : ''}

            <div class="pm__price-box">
              <div class="pm__price">
                <strong>${formatPriceParts(product.price)}<span>ج.م</span></strong>
                ${discount > 0 ? `<del>${utils.formatEGP(product.oldPrice)}</del>` : ''}
              </div>
              ${save > 0 ? `<span class="pm__save">${icon('tag', '', 14)} توفر ${utils.formatEGP(save)}</span>` : ''}
            </div>

            ${st.buyable ? `
              <div class="pm__actions">
                <div class="qty qty--lg" role="group" aria-label="اختيار الكمية">
                  <button type="button" data-pm-qty="inc" ${qty >= maxQty ? 'disabled' : ''} aria-label="زيادة الكمية">${icon('plus', '', 16)}</button>
                  <span id="pmQtyValue">${utils.toArabicDigits(qty)}</span>
                  <button type="button" data-pm-qty="dec" ${qty <= 1 ? 'disabled' : ''} aria-label="تقليل الكمية">${icon('minus', '', 16)}</button>
                </div>
                <button type="button" class="btn btn--primary btn--lg" data-pm-add="${utils.escapeHtml(product.id)}">
                  ${icon('shopping-bag', '', 19)} أضف إلى الحجز
                </button>
              </div>
              ${st.stock <= 3 ? `<p class="field__hint" style="color:var(--amber);font-weight:700">${icon('alert-triangle', '', 13)} الكمية محدودة — متبقي ${st.stock} ${st.stock === 1 ? 'قطعة' : 'قطع'} فقط.</p>` : ''}
            ` : `
              <div class="delivery-note ${st.key === 'reserved' ? '' : 'delivery-note--muted'}">
                ${icon(st.key === 'reserved' ? 'lock' : 'alert-circle', '', 18)}
                <div>${st.key === 'reserved'
                  ? '<strong>القطعة محبوسة حالياً</strong> — محجوزة مؤقتاً لحين تأكيد أحد العملاء. تقدر تتواصل معنا على واتساب لمعرفة موعد توفرها.'
                  : '<strong>نفذت الكمية حالياً</strong> — تواصل معنا على واتساب لمعرفة موعد وصول شحنة جديدة من هذه القطعة.'}</div>
              </div>
              <div class="pm__actions">
                <a class="btn btn--wa btn--lg" href="${utils.escapeHtml(askUrl)}" target="_blank" rel="noopener">${icon('whatsapp', '', 19)} اسأل عن التوفر</a>
              </div>
            `}

            <div class="products-foot" style="margin-top:2px;padding:10px 13px">
              <span>${icon('shield-check', '', 16)} ضمان موثق ومعتمد</span>
              <span>${icon('message-circle', '', 16)} الحجز والتأكيد عبر واتساب</span>
            </div>
          </div>
        </div>
      </div>`;
  }

  function openProductModal(productId) {
    const product = state.products.find((p) => p.id === productId);
    if (!product) return;
    app.pmQty = 1;
    app.pmProductId = productId;
    Horus.ui.openModal(productModalHtml(product), { size: 'lg', label: `تفاصيل ${product.name}` });
  }

  function updateProductModalQty(delta) {
    const product = state.products.find((p) => p.id === app.pmProductId);
    if (!product) return;
    const st = getStockState(product);
    const maxQty = st.buyable ? Math.max(1, st.stock) : 1;
    app.pmQty = utils.clamp((app.pmQty || 1) + delta, 1, maxQty);
    const val = $('#pmQtyValue');
    if (val) val.textContent = utils.toArabicDigits(app.pmQty);
    $$('[data-pm-qty]').forEach((btn) => {
      const isInc = btn.getAttribute('data-pm-qty') === 'inc';
      btn.disabled = isInc ? app.pmQty >= maxQty : app.pmQty <= 1;
    });
  }

  /* ============================================================
     بيع بالوسيط – نافذة عرض القطعة وإرسال الطلب على واتساب
     ============================================================ */
  function consignmentModalHtml() {
    const conditions = Array.isArray(Horus.CONSIGNMENT_CONDITIONS) ? Horus.CONSIGNMENT_CONDITIONS : [];
    return `
      <div class="modal__head">
        <div>
          <h2 class="modal__title">${icon('tag', '', 20)} بيع بالوسيط</h2>
          <p class="modal__subtitle">عندك قطعة وعايز تبيعها؟ اعرضها بالوسيط عن طريق حورس ستور — املأ البيانات وهنبعت طلبك على واتساب.</p>
        </div>
        <button type="button" class="icon-btn" data-modal-close aria-label="إغلاق النافذة">${icon('x', '', 20)}</button>
      </div>
      <div class="modal__body">
        <div class="consign-steps">
          <div class="consign-step"><b>1</b><span>ابعتلنا بيانات القطعة والسعر المطلوب</span></div>
          <div class="consign-step"><b>2</b><span>فريق حورس يراجع الطلب ويتواصل معاك على واتساب</span></div>
          <div class="consign-step"><b>3</b><span>نعرض قطعتك للعملاء ونتابع تأكيد توفرها كل 15 يوم</span></div>
        </div>
        <form class="consign-form" id="consignForm" novalidate autocomplete="on">
          <div class="form-grid">
            <div class="field">
              <label for="csName">اسم البائع <span class="req">*</span></label>
              <input id="csName" name="sellerName" type="text" maxlength="80" placeholder="مثال: أحمد محمد" autocomplete="name" data-autofocus>
            </div>
            <div class="field">
              <label for="csCondition">حالة القطعة <span class="req">*</span></label>
              <select id="csCondition" name="condition">
                ${conditions.map((c) => `<option value="${utils.escapeHtml(c)}">${utils.escapeHtml(c)}</option>`).join('')}
              </select>
            </div>
            <div class="field field--full">
              <label for="csItem">اسم القطعة والموديل <span class="req">*</span></label>
              <input id="csItem" name="itemName" type="text" maxlength="140" placeholder="مثال: كارت شاشة ASUS GeForce RTX 3060 Ti 8GB">
            </div>
            <div class="field field--full">
              <label for="csPrice">السعر المطلوب بالجنيه <span class="req">*</span></label>
              <input id="csPrice" name="price" type="number" inputmode="numeric" min="1" step="1" placeholder="مثال: 12500">
            </div>
            <div class="field field--full">
              <label for="csNotes">ملاحظات إضافية <small>المتعلقات، الضمان، المحافظة…</small></label>
              <textarea id="csNotes" name="notes" maxlength="500" placeholder="مثال: بالعلبة والضمان — محافظة الجيزة"></textarea>
            </div>
          </div>
        </form>
        <div class="consign-fallback" id="csFallback" hidden>
          ${icon('alert-circle', '', 16)}
          <div>المتصفح منع فتح واتساب تلقائياً — اضغط الزر ده لإرسال طلبك: <a href="#" target="_blank" rel="noopener" id="csFallbackLink">فتح واتساب</a></div>
        </div>
      </div>
      <div class="modal__foot">
        <button type="button" class="btn btn--wa btn--lg" data-consign-submit>${icon('whatsapp', '', 20)} إرسال الطلب على واتساب</button>
        <button type="button" class="btn btn--ghost btn--lg" data-modal-close>إلغاء</button>
      </div>`;
  }

  function openConsignmentModal() {
    if (app.drawerOpen) closeDrawer(true);
    Horus.ui.openModal(consignmentModalHtml(), { size: 'lg', label: 'بيع بالوسيط' });
  }

  function setConsignFieldError(id, message) {
    const input = $(id);
    if (!input) return;
    const field = input.closest('.field');
    if (!field) return;
    field.classList.toggle('has-error', !!message);
    const old = field.querySelector('.field__error');
    if (old) old.remove();
    if (message) {
      const err = document.createElement('span');
      err.className = 'field__error';
      err.innerHTML = `${icon('alert-circle', '', 13)} ${utils.escapeHtml(message)}`;
      field.appendChild(err);
    }
  }

  function submitConsignmentRequest() {
    const val = (id) => { const el = $(id); return el ? String(el.value || '').trim() : ''; };
    const sellerName = val('#csName');
    const itemName = val('#csItem');
    const condition = val('#csCondition');
    const priceRaw = val('#csPrice');
    const notes = val('#csNotes');
    const conditions = Array.isArray(Horus.CONSIGNMENT_CONDITIONS) ? Horus.CONSIGNMENT_CONDITIONS : [];
    const errors = {};

    if (sellerName.length < 3) errors['#csName'] = 'اكتب اسم البائع بالكامل (3 أحرف على الأقل).';
    if (itemName.length < 3) errors['#csItem'] = 'اكتب اسم القطعة والموديل.';
    if (!conditions.includes(condition)) errors['#csCondition'] = 'اختر حالة القطعة.';
    const price = Number(priceRaw);
    if (!priceRaw || !Number.isFinite(price) || price <= 0) errors['#csPrice'] = 'اكتب السعر المطلوب بالجنيه (رقم أكبر من صفر).';
    if (notes.length > 500) errors['#csNotes'] = 'الملاحظات طويلة جداً (الحد 500 حرف).';

    ['#csName', '#csCondition', '#csItem', '#csPrice', '#csNotes'].forEach((id) => setConsignFieldError(id, errors[id] || ''));
    const fallback = $('#csFallback');
    if (fallback) fallback.hidden = true;

    const firstError = Object.keys(errors)[0];
    if (firstError) {
      const el = $(firstError);
      if (el) { try { el.focus(); } catch (err) { /* تجاهل */ } }
      Horus.ui.toast('error', 'راجع البيانات المطلوبة', errors[firstError]);
      return;
    }

    const message = [
      '📦 *طلب بيع بالوسيط – حورس ستور*',
      '━━━━━━━━━━━━━━━━━━',
      `👤 اسم البائع: ${sellerName}`,
      `🔧 القطعة والموديل: ${itemName}`,
      `🏷️ حالة القطعة: ${condition}`,
      `💰 السعر المطلوب: ${utils.formatEGP(price)}`,
      notes ? `📝 ملاحظات: ${notes}` : '',
      '━━━━━━━━━━━━━━━━━━',
      'أرجو التواصل معايا لتأكيد تفاصيل عرض القطعة بالوسيط. شكراً 🙏'
    ].filter(Boolean).join('\n');

    const url = utils.whatsappUrl(CONSIGNMENT_MERCHANT_WHATSAPP, message);
    let popupBlocked = false;
    try {
      const win = window.open(url, '_blank');
      if (win) { try { win.opener = null; } catch (err) { /* تجاهل */ } }
      else popupBlocked = true;
    } catch (err) {
      popupBlocked = true;
    }

    if (popupBlocked) {
      if (fallback) {
        const link = $('#csFallbackLink');
        if (link) link.setAttribute('href', url);
        fallback.hidden = false;
      }
      Horus.ui.toast('info', 'طلبك جاهز على واتساب', 'المتصفح منع الفتح التلقائي — اضغط زر «فتح واتساب» الظاهر في النافذة.');
      return;
    }
    Horus.ui.closeModal(true);
    Horus.ui.toast('success', 'تم تجهيز طلبك على واتساب', 'راجع الرسالة واضغط إرسال عشان فريق حورس يستلم طلبك.', { duration: 5200 });
  }

  /* ----------------------------- فتح/إغلاق السلة ----------------------------- */
  function openDrawer() {
    const drawer = $('#cartDrawer');
    const backdrop = $('#drawerBackdrop');
    if (!drawer || app.drawerOpen) return;
    if (Horus.ui.isModalOpen()) Horus.ui.closeModal(true);
    app.formErrors = {};
    app.drawerOpen = true;
    renderCart();
    backdrop.hidden = false;
    drawer.classList.add('is-open');
    drawer.setAttribute('aria-hidden', 'false');
    Horus.ui.lockScroll();
    setTimeout(() => {
      try { drawer.focus({ preventScroll: true }); } catch (err) { /* تجاهل */ }
    }, 60);
  }

  function closeDrawer(silent) {
    const drawer = $('#cartDrawer');
    const backdrop = $('#drawerBackdrop');
    if (!drawer || !app.drawerOpen) return;
    app.drawerOpen = false;
    drawer.classList.remove('is-open');
    drawer.setAttribute('aria-hidden', 'true');
    if (backdrop) backdrop.hidden = true;
    Horus.ui.unlockScroll();
    if (!silent) {
      const btn = $('#cartOpenBtn');
      if (btn) { try { btn.focus({ preventScroll: true }); } catch (err) { /* تجاهل */ } }
    }
  }

  /* ============================================================
     ربط الأحداث
     ============================================================ */
  function bindEvents() {
    // البحث الفوري
    const searchInput = $('#searchInput');
    const searchClear = $('#searchClear');
    const onSearch = utils.debounce(() => {
      const value = searchInput.value.trim();
      const patch = { search: value };
      const resetCategory = value && state.filters.category !== 'all';
      setFilter(patch, { resetCategory });
    }, 120);
    if (searchInput) {
      searchInput.addEventListener('input', () => {
        if (searchClear) searchClear.hidden = !searchInput.value;
        onSearch();
      });
      searchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && searchInput.value) {
          searchInput.value = '';
          if (searchClear) searchClear.hidden = true;
          setFilter({ search: '' });
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          scrollToProducts();
        }
      });
    }
    if (searchClear) {
      searchClear.addEventListener('click', () => {
        if (searchInput) { searchInput.value = ''; searchInput.focus(); }
        searchClear.hidden = true;
        setFilter({ search: '' });
      });
    }
    // اختصار / للبحث
    document.addEventListener('keydown', (e) => {
      const target = e.target;
      const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);
      if (e.key === '/' && !typing && !app.drawerOpen && !Horus.ui.isModalOpen() && !document.body.classList.contains('admin-open')) {
        if (searchInput && searchInput.offsetParent !== null) {
          e.preventDefault();
          searchInput.focus();
          searchInput.select();
        }
      }
    });

    // الفلاتر السريعة
    $$('.quick-filter').forEach((btn) => {
      btn.addEventListener('click', () => setFilter({ condition: btn.getAttribute('data-condition') || 'all' }));
    });

    // الترتيب
    const sortSelect = $('#sortSelect');
    if (sortSelect) sortSelect.addEventListener('change', () => setFilter({ sort: sortSelect.value }));

    // أقسام الهيدر وشبكة الأقسام
    ['#categoryNav', '#categoryGrid'].forEach((sel) => {
      const root = $(sel);
      if (!root) return;
      root.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-category]');
        if (!btn) return;
        const category = btn.getAttribute('data-category');
        setFilter({ category });
        if (sel === '#categoryGrid') scrollToProducts();
      });
    });

    // روابط الأقسام الأخرى (فوتر / بانر التجميع)
    document.addEventListener('click', (e) => {
      const btn = e.target.closest('.footer-link-btn[data-category], .build-card [data-category]');
      if (!btn) return;
      setFilter({ category: btn.getAttribute('data-category') });
      scrollToProducts();
    });

    // إزالة الفلاتر
    const activeFilters = $('#activeFilters');
    if (activeFilters) {
      activeFilters.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-remove-filter]');
        if (!btn) return;
        const key = btn.getAttribute('data-remove-filter');
        if (key === 'all') {
          const search = $('#searchInput');
          if (search) search.value = '';
          if (searchClear) searchClear.hidden = true;
          setFilter({ search: '', condition: 'all', category: 'all' });
          return;
        }
        if (key === 'search') {
          const search = $('#searchInput');
          if (search) search.value = '';
          if (searchClear) searchClear.hidden = true;
          setFilter({ search: '' });
        }
        if (key === 'condition') setFilter({ condition: 'all' });
        if (key === 'category') setFilter({ category: 'all' });
      });
    }

    const clearFiltersBtn = $('#clearFiltersBtn');
    if (clearFiltersBtn) {
      clearFiltersBtn.addEventListener('click', () => {
        const search = $('#searchInput');
        if (search) search.value = '';
        if (searchClear) searchClear.hidden = true;
        setFilter({ search: '', condition: 'all', category: 'all' });
      });
    }

    // زر تصفح القطع
    const heroBrowse = $('#heroBrowseBtn');
    if (heroBrowse) heroBrowse.addEventListener('click', scrollToProducts);

    // شبكة المنتجات
    const productGrid = $('#productGrid');
    if (productGrid) {
      productGrid.addEventListener('click', (e) => {
        const actionEl = e.target.closest('[data-action]');
        if (!actionEl) return;
        const card = actionEl.closest('.product-card');
        if (!card) return;
        const id = card.getAttribute('data-id');
        const action = actionEl.getAttribute('data-action');
        if (action === 'view') openProductModal(id);
        if (action === 'add') {
          if (addToCart(id, 1)) openDrawer();
        }
      });
    }

    // السلة
    const cartOpenBtn = $('#cartOpenBtn');
    if (cartOpenBtn) cartOpenBtn.addEventListener('click', openDrawer);
    const cartCloseBtn = $('#cartCloseBtn');
    if (cartCloseBtn) cartCloseBtn.addEventListener('click', () => closeDrawer());
    const backdrop = $('#drawerBackdrop');
    if (backdrop) backdrop.addEventListener('click', () => closeDrawer());

    // زر تأكيد الحجز (نستخدم click مباشرة ليعمل حتى داخل المعاينات المقيّدة)
    const cartDrawer = $('#cartDrawer');
    if (cartDrawer) {
      cartDrawer.addEventListener('click', (e) => {
        if (e.target.closest('#confirmOrderBtn')) submitOrder();
      });
      cartDrawer.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        const t = e.target;
        if (!t || !t.closest || !t.closest('#checkoutForm')) return;
        if (t.tagName === 'TEXTAREA' || t.tagName === 'BUTTON') return;
        e.preventDefault();
        submitOrder();
      });
    }

    const cartBody = $('#cartDrawerBody');
    if (cartBody) {
      cartBody.addEventListener('click', (e) => {
        const browse = e.target.closest('[data-cart-action="browse"]');
        if (browse) {
          closeDrawer(true);
          window.scrollTo({ top: 0, behavior: 'smooth' });
          setTimeout(scrollToProducts, 180);
          return;
        }
        const item = e.target.closest('.cart-item');
        if (!item) return;
        const id = item.getAttribute('data-id');
        const qtyBtn = e.target.closest('[data-qty-action]');
        if (qtyBtn) {
          const entry = state.cart.find((ci) => ci.productId === id);
          if (!entry) return;
          setCartQty(id, entry.qty + (qtyBtn.getAttribute('data-qty-action') === 'inc' ? 1 : -1));
          return;
        }
        if (e.target.closest('[data-remove-item]')) {
          removeFromCart(id);
        }
      });

      // حفظ المسودة أولاً بأول
      const syncDraft = (e) => {
        const field = e.target;
        if (!field || !field.name) return;
        app.checkoutDraft = app.checkoutDraft || {};
        app.checkoutDraft[field.name] = field.value;
        saveCheckoutDraft();
        if (app.formErrors && app.formErrors[field.name]) {
          delete app.formErrors[field.name];
          const wrap = field.closest('.field');
          if (wrap) {
            wrap.classList.remove('has-error');
            const err = wrap.querySelector('.field__error');
            if (err) err.remove();
          }
        }
      };
      cartBody.addEventListener('input', syncDraft);
      cartBody.addEventListener('change', syncDraft);
      cartBody.addEventListener('submit', (e) => { e.preventDefault(); submitOrder(); });
    }

    // النوافذ المنبثقة (تفاصيل المنتج + نجاح الطلب)
    const modalRoot = $('#modalRoot');
    if (modalRoot) {
      modalRoot.addEventListener('click', (e) => {
        const qtyBtn = e.target.closest('[data-pm-qty]');
        if (qtyBtn) {
          updateProductModalQty(qtyBtn.getAttribute('data-pm-qty') === 'inc' ? 1 : -1);
          return;
        }
        const addBtn = e.target.closest('[data-pm-add]');
        if (addBtn) {
          const id = addBtn.getAttribute('data-pm-add');
          const qty = app.pmQty || 1;
          if (addToCart(id, qty)) {
            Horus.ui.closeModal(true);
            openDrawer();
          }
          return;
        }
        // زر متابعة/إغلاق نافذة نجاح الطلب
        if (e.target.closest('[data-success-close]')) {
          Horus.ui.closeModal();
        }
        // إرسال طلب «بيع بالوسيط» على واتساب
        if (e.target.closest('[data-consign-submit]')) {
          submitConsignmentRequest();
        }
      });
      // مسح خطأ الحقل أول ما المستخدم يعدّل قيمته + منع الإرسال التقليدي للنموذج
      modalRoot.addEventListener('input', (e) => {
        const field = e.target && e.target.closest ? e.target.closest('.field.has-error') : null;
        if (field) {
          field.classList.remove('has-error');
          const err = field.querySelector('.field__error');
          if (err) err.remove();
        }
      });
      modalRoot.addEventListener('change', (e) => {
        const field = e.target && e.target.closest ? e.target.closest('.field.has-error') : null;
        if (field) {
          field.classList.remove('has-error');
          const err = field.querySelector('.field__error');
          if (err) err.remove();
        }
      });
      modalRoot.addEventListener('submit', (e) => {
        if (e.target && e.target.id === 'consignForm') {
          e.preventDefault();
          submitConsignmentRequest();
        }
      });
    }

    // زر «بيع بالوسيط» في الهيدر
    const consignOpenBtn = $('#consignOpenBtn');
    if (consignOpenBtn) consignOpenBtn.addEventListener('click', openConsignmentModal);
  }

  /* ============================================================
     الإقلاع
     ============================================================ */
  async function init() {
    try {
      await repo.init();
    } catch (err) {
      console.error('[Horus Store] فشل تحميل البيانات:', err);
      Horus.ui.toast('error', 'تعذر تحميل بيانات المتجر', 'حاول تحديث الصفحة، أو تأكد من إعدادات الاتصال بقاعدة البيانات.');
    }
    // Initialize Firebase
    const firebaseConfig = {
      apiKey: "AIzaSyDva3oIloKcrqPfwl8HPof_62oktDGnOFO",
      authDomain: "horus-store-3935e.firebaseapp.com",
      projectId: "horus-store-3935e",
      storageBucket: "horus-store-3935e.firebasestorage.app",
      messagingSenderId: "325488759186",
      appId: "1:325488759186:web:8459bc21719a4284cbe438",
      measurementId: "G-KY84X3W6L0"
    };
    try {
      firebase.initializeApp(firebaseConfig);
      Horus.db = firebase.firestore();
      // Set Firestore settings
      Horus.db.settings({ retryWrites: true, cacheSizeBytes: firebase.firestore.CACHE_SIZE_UNLIMITED });
    } catch (err) {
      console.error('[Horus Store] ???? ????? ??????? ?????? Firebase:', err);
    }
    Horus.hydrate(document);
    bindEvents();
    refreshStore();
    syncFilterControls();
    Horus.state.ready = true;
    document.documentElement.classList.add('app-ready');
    if (typeof app._resolveReady === 'function') app._resolveReady();
  }

  Horus.readyPromise = new Promise((resolve) => { app._resolveReady = resolve; });

  app.refreshStore = refreshStore;
  app.openDrawer = openDrawer;
  app.closeDrawer = closeDrawer;
  app.addToCart = addToCart;
  app.getStockState = getStockState;
  app.getTotals = getTotals;
  app.openProductModal = openProductModal;
  app.openConsignmentModal = openConsignmentModal;
  app.CONSIGNMENT_MERCHANT_WHATSAPP = CONSIGNMENT_MERCHANT_WHATSAPP;
  app.scrollToProducts = scrollToProducts;
  app.setFilter = setFilter;
  app.updateCartCount = updateCartCount;
  app.categoryById = categoryById;
  app.safeImage = safeImage;
  app.productCode = productCode;
  app.localPhone = localPhone;
  app.buildOrderMessage = buildOrderMessage;
  app.updateDrawerAfterExternalChange = function () {
    repo.reconcileCart();
    updateCartCount(false);
    if (app.drawerOpen) renderCart();
  };

  Horus.app = app;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
