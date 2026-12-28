/* ============================================================
   حورس ستور – لوحة التحكم (تسجيل الدخول، الطلبات، المنتجات، الإعدادات)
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
  const PLACEHOLDER = 'assets/images/products/placeholder.svg';

  const SESSION_KEY = `${CFG.storagePrefix || 'horus_store_v1'}_admin_session`;

  const ui = {
    open: false,
    authed: false,
    tab: 'orders',
    loginError: '',
    ordersSearch: '',
    ordersStatus: 'all',
    productsSearch: '',
    productsCategory: 'all',
    productsCondition: 'all',
    productsStock: 'all',
    consignmentsFilter: 'all',
    orderStatusBusy: false,
    pf: null
  };

  function sessionGet() {
    try { return sessionStorage.getItem(SESSION_KEY) === '1'; } catch (err) { return false; }
  }
  function sessionSet(value) {
    try {
      if (value) sessionStorage.setItem(SESSION_KEY, '1');
      else sessionStorage.removeItem(SESSION_KEY);
    } catch (err) { /* تجاهل */ }
  }

  function escapeHtml(value) {
    return utils.escapeHtml(value);
  }

  function getStockState(product) {
    if (Horus.app && typeof Horus.app.getStockState === 'function') {
      // نستخدم منطق المتجر نفسه لضمان تطابق الحالة المعروضة
      const stock = Math.max(0, Math.floor(Number(product.stock) || 0));
      if (product.availability === 'sold_out' || stock <= 0) return { key: 'out', buyable: false, stock: 0 };
      if (product.availability === 'reserved') return { key: 'reserved', buyable: false, stock };
      return { key: stock === 1 ? 'low' : 'in', buyable: true, stock };
    }
    return { key: 'in', buyable: true, stock: Number(product.stock) || 0 };
  }

  function categoryName(id) {
    const cat = Horus.CATEGORIES.find((c) => c.id === id);
    return cat ? cat.name : 'أخرى';
  }

  function productImage(product) {
    return Horus.app && Horus.app.safeImage ? Horus.app.safeImage(product.image) : utils.safeImageUrl(product.image);
  }

  function productCode(product) {
    if (Horus.app && Horus.app.productCode) return Horus.app.productCode(product);
    return `HR-${String(product.id || '').slice(-6).toUpperCase()}`;
  }

  function isDefaultPassword() {
    try {
      return state.settings.adminPasswordHash === utils.sha256(Horus.DEFAULT_ADMIN_PASSWORD);
    } catch (err) {
      return false;
    }
  }

  /** قراءة أحدث الإعدادات (وكلمة المرور) مباشرة من Firestore قبل التحقق من الدخول */
  async function readRemoteSettings() {
    try {
      const db = Horus.db || (window.firebase && typeof firebase.firestore === 'function' ? firebase.firestore() : null);
      if (db) {
        const snap = await db.collection('settings').doc('1').get();
        if (snap && snap.exists) {
          const raw = snap.data() || {};
          return (raw.settings && typeof raw.settings === 'object' && !raw.adminPasswordHash)
            ? raw.settings
            : raw;
        }
      }
    } catch (err) {
      console.warn('[Horus Store] تعذر قراءة كلمة المرور من Firestore:', err);
    }
    return state.settings || {};
  }

  /* ============================================================
     فتح / إغلاق لوحة التحكم
     ============================================================ */
  async function open() {
    if (!state.ready && Horus.readyPromise) {
      try { await Horus.readyPromise; } catch (err) { /* تجاهل */ }
    }
    ui.open = true;
    
    // إذا كان الرابط #admin ودون جلسة مسجّلة، نظهر شاشة الدخول بدلاً من إعادة التوجيه
    if (isAdminUrl() && !sessionGet()) {
      ui.authed = false;
    } else {
      ui.authed = sessionGet();
    }
    ui.orderStatusBusy = false;
    if (Horus.app && typeof Horus.app.closeDrawer === 'function') Horus.app.closeDrawer(true);
    Horus.ui.closeModal(true);
    const store = $('#storeApp');
    const adminApp = $('#adminApp');
    if (store) store.hidden = true;
    if (adminApp) adminApp.hidden = false;
    document.body.classList.add('admin-open');
    window.scrollTo(0, 0);
    document.title = 'لوحة التحكم | حورس ستور';
    render();
  }

  function close() {
    if (!ui.open) return;
    ui.open = false;
    const store = $('#storeApp');
    const adminApp = $('#adminApp');
    if (adminApp) adminApp.hidden = true;
    if (store) store.hidden = false;
    document.body.classList.remove('admin-open');
    document.title = 'حورس ستور';
    if (Horus.app) {
      Horus.app.updateDrawerAfterExternalChange();
      Horus.app.refreshStore();
    }
    window.scrollTo(0, 0);
  }

  function exitToStore() {
    close();
    if (isAdminUrl()) stripAdminUrl();
  }

  /** لوحة الإدارة تفتح فقط عن طريق كتابة الرابط مباشرة (#admin أو /admin) */
  function isAdminUrl() {
    try {
      if (location.hash === '#admin') return true;
      return /(^|\/)admin$/.test(location.pathname);
    } catch (err) { return false; }
  }

  /** إزالة مسار الإدارة من الرابط (نحو صفحة المتجر) */
  function stripAdminUrl() {
    try {
      if (location.hash === '#admin') {
        history.replaceState(null, '', location.pathname + location.search);
      } else {
        // مسار مباشر مثل /admin: نزيل الجزء admin من المسار
        const p = location.pathname.replace(/\/+$/, '');
        const i = p.lastIndexOf('/');
        const base = i > 0 ? p.slice(0, i) : '';
        history.replaceState(null, '', (base ? base : '/') + location.search);
      }
    } catch (err) { try { location.hash = ''; } catch (e) {} }
  }

  /* ============================================================
     الهيكل العام
     ============================================================ */
  function topbarHtml() {
    const isSupabase = repo.adapter && repo.adapter.type === 'supabase';
    return `
      <header class="admin-topbar">
        <div class="container admin-topbar__inner">
          <div class="admin-topbar__brand">
            <span class="brand__mark">${Horus.brandMark(42)}</span>
            <span class="admin-topbar__brand-text">
              <strong>حورس <em>ستور</em> — لوحة التحكم</strong>
              <small>إدارة المنتجات والحجوزات وإعدادات المتجر</small>
            </span>
          </div>
          <div class="admin-topbar__actions">
            <span class="db-live" title="مكان حفظ البيانات حالياً"><i></i> ${isSupabase ? 'متصل بـ Supabase' : 'حفظ محلي LocalStorage'}</span>
            <button type="button" class="btn btn--topbar" data-admin-action="exit">${icon('store', '', 17)} <span class="btn-label-long">العودة للمتجر</span></button>
            ${ui.authed ? `<button type="button" class="btn btn--topbar btn--topbar-gold" data-admin-action="logout">${icon('logout', '', 17)} خروج</button>` : ''}
          </div>
        </div>
      </header>`;
  }

  function render() {
    const root = $('#adminApp');
    if (!root) return;
    root.innerHTML = topbarHtml() + (ui.authed ? dashboardHtml() : loginHtml());
    if (ui.authed) renderPanel();
  }

  /* ============================================================
     شاشة تسجيل الدخول
     ============================================================ */
  function loginHtml() {
    const defaultPwd = isDefaultPassword();
    return `
      <div class="admin-login">
        <div class="login-card">
          <div class="login-card__icon">${icon('lock', '', 32)}</div>
          <h1>لوحة تحكم حورس ستور</h1>
          <p>منطقة محمية لإدارة القطع والطلبات وإعدادات المتجر.</p>
          <form id="adminLoginForm" novalidate>
            <div class="field ${ui.loginError ? 'has-error' : ''}">
              <label for="adminPassword">كلمة المرور <span class="req">*</span></label>
              <div class="password-wrap">
                <input id="adminPassword" name="password" type="password" placeholder="اكتب كلمة المرور" autocomplete="current-password" data-autofocus>
                <button type="button" class="password-toggle" data-admin-action="toggle-password" aria-label="إظهار أو إخفاء كلمة المرور">${icon('eye', '', 18)}</button>
              </div>
              ${ui.loginError ? `<span class="field__error">${icon('alert-circle', '', 13)} ${escapeHtml(ui.loginError)}</span>` : ''}
            </div>
            <button type="button" class="btn btn--primary btn--lg btn--block" data-admin-action="login">${icon('lock', '', 18)} تسجيل الدخول</button>
          </form>
          ${defaultPwd ? `
            <div class="login-hint">
              ${icon('info', '', 17)}
              <div>كلمة المرور الافتراضية للتجربة: <code>${escapeHtml(Horus.DEFAULT_ADMIN_PASSWORD)}</code><br>يُفضّل تغييرها من تبويب «الإعدادات» بعد أول دخول.</div>
            </div>` : ''}
          <button type="button" class="login-back" data-admin-action="exit">${icon('arrow-right', '', 17)} العودة إلى المتجر</button>
        </div>
      </div>`;
  }

  async function handleLogin(event) {
    if (event && typeof event.preventDefault === 'function') event.preventDefault();
    const input = $('#adminPassword');
    const password = input ? input.value : '';
    if (!password) {
      ui.loginError = 'اكتب كلمة المرور أولاً.';
      render();
      const el = $('#adminPassword');
      if (el) el.focus();
      return;
    }
    const remote = await readRemoteSettings();
    const savedHash = (remote && remote.adminPasswordHash) || utils.sha256(Horus.DEFAULT_ADMIN_PASSWORD);
    if (utils.sha256(password) !== savedHash) {
      ui.loginError = 'كلمة المرور غير صحيحة، حاول مرة أخرى.';
      render();
      const el = $('#adminPassword');
      if (el) el.focus();
      return;
    }
    state.settings = Object.assign({}, state.settings, remote);
    sessionSet(true);
    ui.authed = true;
    ui.loginError = '';
    ui.tab = 'orders';
    render();
    Horus.ui.toast('success', 'أهلاً بك في لوحة التحكم', 'تقدر دلوقتي تدير الطلبات والقطع والإعدادات.');
  }

  function handleLogout() {
    sessionSet(false);
    ui.authed = false;
    ui.loginError = '';
    render();
    Horus.ui.toast('info', 'تم تسجيل الخروج', 'نراك قريباً.');
  }

  /* ============================================================
     لوحة المعلومات
     ============================================================ */
  function computeStats() {
    const orders = state.orders || [];
    const products = state.products || [];
    const activeOrders = orders.filter((o) => o.status !== 'cancelled');
    const ordersValue = activeOrders.reduce((sum, o) => sum + (Number(o.total) || 0), 0);
    const pending = orders.filter((o) => o.status === 'pending').length;
    const delivered = orders.filter((o) => o.status === 'delivered').length;
    const units = products.reduce((sum, p) => {
      const st = getStockState(p);
      return sum + (st.buyable ? st.stock : 0);
    }, 0);
    const alerts = products.filter((p) => {
      const st = getStockState(p);
      return st.key === 'out' || st.key === 'low' || st.key === 'reserved' || (st.buyable && st.stock <= 2);
    }).length;
    const consignments = state.consignments || [];
    const consignmentsOverdue = consignments.filter((c) => Horus.consignment.status(c).overdue).length;
    return {
      ordersValue, pending, delivered, units, alerts,
      ordersCount: orders.length, productsCount: products.length,
      consignmentsCount: consignments.length, consignmentsOverdue
    };
  }

  function dashboardHtml() {
    const s = computeStats();
    const tabs = [
      { id: 'orders', label: 'الطلبات', icon: 'clipboard-list', count: s.ordersCount },
      { id: 'products', label: 'المنتجات', icon: 'package', count: s.productsCount },
      { id: 'consignments', label: 'بيع بالوسيط', icon: 'tag', count: s.consignmentsCount, alert: s.consignmentsOverdue },
      { id: 'settings', label: 'الإعدادات', icon: 'settings', count: null }
    ];
    return `
      <div class="admin-main">
        <div class="container">
          <div class="admin-hello">
            <div>
              <h1>أهلاً بك في لوحة تحكم حورس ستور 👋</h1>
              <p>إدارة كاملة للطلبات والقطع والإعدادات — كل التغييرات تظهر في المتجر فوراً.</p>
            </div>
            <span class="admin-hello__date">${icon('calendar', '', 16)} ${utils.formatDate(new Date().toISOString(), { weekday: 'long' })}</span>
          </div>

          <div class="admin-stats">
            <div class="stat-card">
              <span class="stat-card__icon stat-card__icon--blue">${icon('wallet', '', 23)}</span>
              <div class="stat-card__body">
                <span class="stat-card__label">قيمة الطلبات (غير الملغية)</span>
                <span class="stat-card__value">${utils.formatNumber(s.ordersValue)} <small>ج.م</small></span>
                <span class="stat-card__hint">${s.ordersCount === 0 ? 'لا توجد طلبات بعد' : `من إجمالي ${utils.toArabicDigits(s.ordersCount)} طلب`}</span>
              </div>
            </div>
            <div class="stat-card">
              <span class="stat-card__icon stat-card__icon--gold">${icon('clock', '', 23)}</span>
              <div class="stat-card__body">
                <span class="stat-card__label">طلبات قيد المراجعة</span>
                <span class="stat-card__value">${utils.toArabicDigits(s.pending)}</span>
                <span class="stat-card__hint">${s.pending ? 'تحتاج متابعة وتأكيد مع العميل' : 'لا توجد طلبات معلقة 👌'}</span>
              </div>
            </div>
            <div class="stat-card">
              <span class="stat-card__icon stat-card__icon--green">${icon('box', '', 23)}</span>
              <div class="stat-card__body">
                <span class="stat-card__label">وحدات متاحة للبيع</span>
                <span class="stat-card__value">${utils.toArabicDigits(s.units)}</span>
                <span class="stat-card__hint">موزعة على ${utils.toArabicDigits(s.productsCount)} ${s.productsCount === 1 ? 'قطعة' : 'قطع'} في المتجر</span>
              </div>
            </div>
            <div class="stat-card">
              <span class="stat-card__icon stat-card__icon--red">${icon('alert-triangle', '', 23)}</span>
              <div class="stat-card__body">
                <span class="stat-card__label">تنبيهات المخزون</span>
                <span class="stat-card__value">${utils.toArabicDigits(s.alerts)}</span>
                <span class="stat-card__hint">قطع نفذت أو كميتها محدودة أو محبوسة</span>
              </div>
            </div>
          </div>

          <div class="admin-tabs" role="tablist" aria-label="أقسام لوحة التحكم">
            ${tabs.map((t) => `
              <button type="button" role="tab" aria-selected="${ui.tab === t.id}" class="admin-tab ${ui.tab === t.id ? 'is-active' : ''}" data-admin-tab="${t.id}">
                ${icon(t.icon, '', 18)} ${t.label}
                ${t.count != null ? `<span class="admin-tab__count">${utils.toArabicDigits(t.count)}</span>` : ''}
                ${t.alert ? `<span class="admin-tab__alert" title="${utils.toArabicDigits(t.alert)} قطعة عدّى عليها 15 يوم ومحتاجة تأكيد">${icon('alert-triangle', '', 13)} ${utils.toArabicDigits(t.alert)}</span>` : ''}
              </button>`).join('')}
          </div>

          <div id="adminPanel" class="admin-panel" role="tabpanel"></div>
        </div>
      </div>`;
  }

  function renderPanel() {
    const panel = $('#adminPanel');
    if (!panel) return;
    if (ui.tab === 'products') panel.innerHTML = productsPanelHtml();
    else if (ui.tab === 'consignments') panel.innerHTML = consignmentsPanelHtml();
    else if (ui.tab === 'settings') panel.innerHTML = settingsPanelHtml();
    else panel.innerHTML = ordersPanelHtml();
  }

  function renderDashboard() {
    if (!ui.open) return;
    render();
  }

  /* ============================================================
     تبويب الطلبات
     ============================================================ */
  function orderItemsSummary(order, max) {
    const items = Array.isArray(order.items) ? order.items : [];
    const limit = max || 3;
    const shown = items.slice(0, limit).map((item) => `
      <span class="cell-item">
        <span class="badge badge--condition-${item.condition === 'used' ? 'used' : 'new'}">${item.condition === 'used' ? 'مستعمل' : 'جديد'}</span>
        <span class="cell-item__name" title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</span>
        <b>×${item.qty}</b>
      </span>`).join('');
    const rest = items.length > limit ? `<span class="cell-item-more">+ ${utils.toArabicDigits(items.length - limit)} قطع أخرى</span>` : '';
    return shown + rest;
  }

  function getFilteredOrders() {
    let list = (state.orders || []).slice().sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    if (ui.ordersStatus !== 'all') list = list.filter((o) => o.status === ui.ordersStatus);
    const q = utils.normalizeArabic(ui.ordersSearch || '');
    if (q) {
      list = list.filter((o) => {
        const hay = [
          o.id,
          o.customer && o.customer.name,
          o.customer && o.customer.phone,
          o.customer && o.customer.phoneIntl,
          o.customer && o.customer.governorate,
          o.customer && o.customer.address,
          (o.items || []).map((i) => i.name).join(' ')
        ].join(' ');
        return utils.normalizeArabic(hay).includes(q);
      });
    }
    return list;
  }

  function ordersTableHtml() {
    const list = getFilteredOrders();
    const totalOrders = (state.orders || []).length;
    if (!totalOrders) {
      return `
        <div class="table-wrap" id="ordersTableWrap">
          <table class="data-table"><tbody><tr><td colspan="6" class="table-empty">
            ${icon('clipboard-list', '', 38)}
            <strong>لا توجد طلبات حجز بعد</strong>
            أول ما عميل يأكد حجز من المتجر عبر واتساب، الطلب هيظهر هنا تلقائياً.
          </td></tr></tbody></table>
        </div>`;
    }
    if (!list.length) {
      return `
        <div class="table-wrap" id="ordersTableWrap">
          <table class="data-table"><tbody><tr><td colspan="6" class="table-empty">
            ${icon('search', '', 38)}
            <strong>لا توجد طلبات مطابقة للفلتر</strong>
            جرّب كلمة بحث مختلفة أو اختر «كل الحالات».
          </td></tr></tbody></table>
        </div>`;
    }
    const rows = list.map((order) => {
      const c = order.customer || {};
      const status = Horus.ORDER_STATUSES[order.status] ? order.status : 'pending';
      const waMessage = buildCustomerMessage(order);
      const waLink = utils.whatsappUrl((c.phoneIntl || c.phone || ''), waMessage);
      const phoneLocal = c.phone || (c.phoneIntl ? `0${String(c.phoneIntl).replace(/^20/, '')}` : '');
      const shipSummary = Horus.shipping.orderSummary(order);
      const shipFixedText = shipSummary.fixedCost > 0 ? utils.formatEGP(shipSummary.fixedCost) : 'مجاني';
      const shipLabel = shipSummary.mode === 'variable'
        ? 'شحن متغير'
        : shipSummary.mode === 'mixed'
          ? `شحن ${shipFixedText} + متغير`
          : `شحن ${shipFixedText}`;
      const shipHint = order.shippingEnabled
        ? `${shipLabel}${c.governorate ? ` – ${escapeHtml(c.governorate)}` : ''}`
        : 'استلام من الفرع';
      return `
        <tr class="${status === 'cancelled' ? 'is-cancelled' : ''}" data-order-row="${escapeHtml(order.id)}">
          <td>
            <div class="cell-buyer">
              <strong>${escapeHtml(c.name || '—')}</strong>
              <small>${escapeHtml(phoneLocal || '—')}</small>
              <span class="order-id">${escapeHtml(order.id)}</span>
            </div>
          </td>
          <td>
            <div class="cell-items">
              ${orderItemsSummary(order, 3)}
              ${c.notes ? `<span class="order-note" title="${escapeHtml(c.notes)}">${icon('message-circle', '', 12)} ${escapeHtml(c.notes)}</span>` : ''}
            </div>
          </td>
          <td class="cell-price">
            <strong>${utils.formatEGP(order.total)}</strong>
            <span class="cell-muted">${shipHint}</span>
          </td>
          <td class="cell-nowrap">
            <span class="cell-muted" style="color:var(--navy-3)">${utils.formatDateTime(order.createdAt)}</span>
          </td>
          <td>
            <select class="status-select status-select--${status}" data-order-status="${escapeHtml(order.id)}" aria-label="تغيير حالة الطلب ${escapeHtml(order.id)}" ${ui.orderStatusBusy ? 'disabled' : ''}>
              ${Object.values(Horus.ORDER_STATUSES).map((st) => `<option value="${st.id}" ${status === st.id ? 'selected' : ''}>${st.label}</option>`).join('')}
            </select>
          </td>
          <td class="cell-actions">
            <a class="btn btn--wa btn--sm" href="${escapeHtml(waLink)}" target="_blank" rel="noopener" title="مراسلة العميل على واتساب">${icon('whatsapp', '', 15)} واتساب</a>
            <button type="button" class="icon-btn icon-btn--sm icon-btn--bordered" data-order-view="${escapeHtml(order.id)}" title="عرض تفاصيل الطلب" aria-label="عرض تفاصيل الطلب ${escapeHtml(order.id)}">${icon('eye', '', 17)}</button>
            <button type="button" class="icon-btn icon-btn--sm icon-btn--danger" data-order-delete="${escapeHtml(order.id)}" title="حذف الطلب" aria-label="حذف الطلب ${escapeHtml(order.id)}">${icon('trash', '', 17)}</button>
          </td>
        </tr>`;
    }).join('');

    return `
      <div class="table-wrap" id="ordersTableWrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>العميل</th>
              <th>قطع الحجز</th>
              <th>الإجمالي</th>
              <th>تاريخ الحجز</th>
              <th>الحالة</th>
              <th style="text-align:left">إجراءات</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`;
  }

  function ordersPanelHtml() {
    const counts = { all: (state.orders || []).length };
    Object.keys(Horus.ORDER_STATUSES).forEach((k) => {
      counts[k] = (state.orders || []).filter((o) => o.status === k).length;
    });
    return `
      <div class="panel-card">
        <div class="panel-card__head">
          <div>
            <h2>${icon('clipboard-list', '', 20)} إدارة طلبات الحجز</h2>
            <p>تابع حجوزات العملاء، غيّر حالة الطلب، وتواصل مع العميل على واتساب بضغطة واحدة.</p>
          </div>
          <div class="tbl-toolbar">
            <div class="tbl-search">
              ${icon('search', '', 17)}
              <input id="admOrdersSearch" type="search" placeholder="ابحث باسم العميل أو الرقم أو رقم الحجز…" value="${escapeHtml(ui.ordersSearch)}" aria-label="بحث في الطلبات">
            </div>
            <select id="admOrdersStatus" class="tbl-filter" aria-label="فلترة الطلبات حسب الحالة">
              <option value="all" ${ui.ordersStatus === 'all' ? 'selected' : ''}>كل الحالات (${counts.all})</option>
              ${Object.values(Horus.ORDER_STATUSES).map((st) => `<option value="${st.id}" ${ui.ordersStatus === st.id ? 'selected' : ''}>${st.label} (${counts[st.id] || 0})</option>`).join('')}
            </select>
          </div>
        </div>
        ${ordersTableHtml()}
      </div>`;
  }

  function refreshOrdersTable() {
    const wrap = $('#ordersTableWrap');
    if (!wrap) return;
    const tmp = document.createElement('div');
    tmp.innerHTML = ordersTableHtml();
    const next = tmp.firstElementChild;
    if (next) wrap.replaceWith(next);
  }

  /* ----------------------------- رسالة واتساب للعميل ----------------------------- */
  function buildCustomerMessage(order) {
    const c = order.customer || {};
    const lines = [];
    lines.push(`أهلاً ${c.name || 'عميلنا العزيز'} 👋`);
    lines.push('معك فريق *حورس ستور* لقطع الكمبيوتر والهاردوير.');
    lines.push('');
    lines.push(`بخصوص حجزك رقم: *${order.id}*`);
    if ((order.items || []).length) {
      lines.push('القطع المحجوزة:');
      order.items.forEach((item, i) => {
        lines.push(`${i + 1}) ${item.name} — ${item.condition === 'used' ? 'مستعمل' : 'جديد'} × ${item.qty} (${utils.formatEGP(item.price)})`);
      });
    }
    const shipSummary = Horus.shipping.orderSummary(order);
    if (order.shippingEnabled) {
      shipSummary.rows.forEach((row) => lines.push(`${row.variable ? '🚚' : '•'} ${row.label}: ${row.value}`));
      lines.push(`الإجمالي: *${utils.formatEGP(order.total)}*${shipSummary.variable ? ' (غير شامل تكلفة الشحن المتغيرة)' : ' (شامل الشحن)'}`);
    } else {
      lines.push(`الإجمالي: *${utils.formatEGP(order.total)}* (استلام من الفرع)`);
    }
    lines.push('');
    if (order.status === 'delivered') {
      lines.push('تم تسليم طلبك بنجاح ✅ نورتنا، ونتمنى تكون التجربة عجبتك. لو في أي استفسار عن الضمان احنا تحت أمرك.');
    } else if (order.status === 'cancelled') {
      lines.push('نأسف لإبلاغك إنه تم إلغاء الحجز. لو حابب تعرف السبب أو تحجز قطعة بديلة، رد علينا هنا وهنساعدك فوراً.');
    } else {
      if (order.shippingEnabled) {
        lines.push(`بخصوص الشحن إلى ${c.governorate || '—'} (${c.address || '—'}):`);
        if (shipSummary.variable) {
          lines.push(`تكلفة الشحن: ${Horus.shipping.VARIABLE_STOREFRONT} — مش بتتضاف على الإجمالي، وهنأكدلك التكلفة النهائية حسب محافظتك مع موعد الشحن إن شاء الله.`);
        } else {
          lines.push('حجزك تحت المراجعة حالياً وهنأكدلك موعد الشحن خلال وقت قصير إن شاء الله.');
        }
      } else {
        lines.push('حجزك تحت المراجعة حالياً وهنأكدلك جاهزية القطع للاستلام من الفرع خلال وقت قصير إن شاء الله.');
      }
    }
    lines.push('');
    lines.push('شكراً لثقتك في حورس ستور 🙏');
    return lines.join('\n');
  }

  function openOrderDetails(orderId) {
    const order = (state.orders || []).find((o) => o.id === orderId);
    if (!order) return;
    const c = order.customer || {};
    const status = Horus.ORDER_STATUSES[order.status] || Horus.ORDER_STATUSES.pending;
    const waLink = utils.whatsappUrl((c.phoneIntl || c.phone || ''), buildCustomerMessage(order));
    const statusBadgeClass = order.status === 'delivered' ? 'badge--green' : order.status === 'cancelled' ? 'badge--stock-out' : 'badge--reserved';
    const shipSummary = Horus.shipping.orderSummary(order);
    const shipBadgeHtml = order.shippingEnabled
      ? `<span class="badge badge--neutral">${icon('truck', '', 13)} ${shipSummary.mode === 'pickup' ? 'شحن' : shipSummary.mode === 'variable' ? 'شحن متغير' : shipSummary.mode === 'mixed' ? 'شحن ثابت + متغير' : 'شحن ثابت'}${c.governorate ? ` – ${escapeHtml(c.governorate)}` : ''}</span>`
      : `<span class="badge badge--neutral">${icon('store', '', 13)} استلام من الفرع</span>`;
    const shipRowsHtml = shipSummary.rows.map((row) => `
      <div class="summary-row ${row.variable ? 'summary-row--variable' : ''}"><span>${escapeHtml(row.label)}</span><span>${escapeHtml(row.value)}</span></div>`).join('');
    const itemsHtml = (order.items || []).map((item) => {
      let itemShipText = '';
      if (item.shippingType === 'fixed') {
        const cst = Math.max(0, Number(item.shippingCost) || 0);
        itemShipText = ` • الشحن: ${cst > 0 ? utils.formatEGP(cst) : 'مجاني'}`;
      } else if (item.shippingType === 'variable') {
        itemShipText = ' • الشحن: متغير';
      }
      return `
      <div class="order-line">
        <span class="order-line__img"><img src="${escapeHtml(utils.safeImageUrl(item.image))}" alt="" onerror="this.onerror=null;this.src='${PLACEHOLDER}'" class="${item.imageFit === 'cover' ? 'fit-cover' : ''}"></span>
        <span class="order-line__text">
          <strong title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</strong>
          <small>${item.condition === 'used' ? 'مستعمل' : 'جديد'} • الكمية: ${utils.toArabicDigits(item.qty)}${item.warranty ? ` • ${escapeHtml(item.warranty)}` : ''}${itemShipText}</small>
        </span>
        <span class="order-line__price">${utils.formatEGP(Number(item.price) * Number(item.qty))}</span>
      </div>`;
    }).join('');

    const html = `
      <div class="modal__head">
        <div>
          <h2 class="modal__title">${icon('clipboard-list', '', 20)} تفاصيل الطلب <span style="direction:ltr;font-size:14px;color:var(--muted)">${escapeHtml(order.id)}</span></h2>
          <p class="modal__subtitle">${utils.formatDateTime(order.createdAt)}</p>
        </div>
        <button type="button" class="icon-btn" data-modal-close aria-label="إغلاق">${icon('x', '', 20)}</button>
      </div>
      <div class="modal__body">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:14px">
          <span class="badge ${statusBadgeClass}">${icon('clock', '', 13)} ${status.label}</span>
          ${shipBadgeHtml}
        </div>
        <div class="order-detail-grid">
          <div class="detail-box"><small>${icon('user', '', 13)} اسم العميل</small><strong>${escapeHtml(c.name || '—')}</strong></div>
          <div class="detail-box"><small>${icon('phone', '', 13)} رقم الموبايل / واتساب</small><strong style="direction:ltr;text-align:right">${escapeHtml(c.phone || '—')}</strong></div>
          ${order.shippingEnabled
            ? `<div class="detail-box"><small>${icon('map-pin', '', 13)} المحافظة</small><strong>${escapeHtml(c.governorate || '—')}</strong></div>
               <div class="detail-box"><small>${icon('map-pin', '', 13)} العنوان</small><strong>${escapeHtml(c.address || '—')}</strong></div>`
            : `<div class="detail-box" style="grid-column:1/-1"><small>${icon('store', '', 13)} مكان الاستلام</small><strong>${escapeHtml((state.settings.pickupAddress) || 'فرع حورس ستور')}</strong></div>`}
          ${c.notes ? `<div class="detail-box" style="grid-column:1/-1"><small>${icon('message-circle', '', 13)} ملاحظات العميل</small><strong>${escapeHtml(c.notes)}</strong></div>` : ''}
        </div>

        <h3 style="font-size:14px;font-weight:800;margin:4px 0 9px">القطع المحجوزة (${utils.toArabicDigits((order.items || []).length)})</h3>
        <div class="order-items-list">${itemsHtml || '<p class="cell-muted">لا توجد قطع مسجلة في هذا الطلب.</p>'}</div>

        <div class="order-summary" style="margin-top:16px;padding-top:12px;border-top:1px dashed var(--border-strong)">
          <div class="summary-row"><span>المجموع الفرعي</span><span>${utils.formatEGP(order.subtotal)}</span></div>
          ${Number(order.savings) > 0 ? `<div class="summary-row summary-row--discount"><span>خصم حورس</span><span>− ${utils.formatEGP(order.savings)}</span></div>` : ''}
          ${shipRowsHtml}
          <div class="summary-row summary-row--total"><span>الإجمالي</span><span>${utils.formatEGP(order.total)}</span></div>
        </div>
        ${shipSummary.variable ? `<p class="summary-variable-note">${icon('info', '', 14)} <span>تكلفة الشحن المتغيرة مش مضافة على الإجمالي — بتتحدد حسب المحافظة عند التواصل مع العميل.</span></p>` : ''}
      </div>
      <div class="modal__foot">
        <a class="btn btn--wa" href="${escapeHtml(waLink)}" target="_blank" rel="noopener">${icon('whatsapp', '', 18)} مراسلة العميل على واتساب</a>
        <button type="button" class="btn btn--ghost" data-modal-close>إغلاق</button>
      </div>`;
    Horus.ui.openModal(html, { size: 'lg', label: `تفاصيل الطلب ${order.id}` });
  }

  /* ----------------------------- تغيير حالة الطلب ----------------------------- */
  function restoreStockForOrder(order) {
    (order.items || []).forEach((item) => {
      const product = (state.products || []).find((p) => p.id === item.productId);
      if (!product) return;
      product.stock = Math.max(0, Math.floor(Number(product.stock) || 0)) + (Number(item.qty) || 0);
      if (product.availability === 'sold_out' && product.stock > 0) product.availability = 'available';
    });
  }

  async function changeOrderStatus(orderId, nextStatus) {
    const order = (state.orders || []).find((o) => o.id === orderId);
    if (!order || !Horus.ORDER_STATUSES[nextStatus]) return;
    const prevStatus = order.status;
    if (prevStatus === nextStatus) return;

    ui.orderStatusBusy = true;
    const prevProducts = JSON.parse(JSON.stringify(state.products));
    try {
      if (nextStatus === 'cancelled' && !order.stockRestored) {
        restoreStockForOrder(order);
        order.stockRestored = true;
        // Save products to Firestore
        const productRef = Horus.db.collection('products');
        const batch = Horus.db.batch();
        state.products.forEach((product) => {
          const docRef = productRef.doc(product.id);
          batch.update(docRef, {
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
        await batch.commit();
      } else if (prevStatus === 'cancelled' && nextStatus !== 'cancelled') {
        // إعادة حجز الكميات من المخزون
        const insufficient = (order.items || []).find((item) => {
          const p = state.products.find((x) => x.id === item.productId);
          if (!p) return true;
          const st = getStockState(p);
          return st.key === 'reserved' || st.key === 'out' || st.stock < Number(item.qty || 0);
        });
        if (insufficient) {
          ui.orderStatusBusy = false;
          Horus.ui.toast('warn', 'لا يمكن إعادة تنشيط الطلب', `القطعة «${insufficient.name}» غير متاحة حالياً بالكمية المطلوبة (المخزون تغيّر).`);
          renderDashboard();
          return;
        }
        (order.items || []).forEach((item) => {
          const p = state.products.find((x) => x.id === item.productId);
          if (!p) return;
          p.stock = Math.max(0, Math.floor(Number(p.stock) || 0) - Number(item.qty || 0));
          if (p.stock === 0) p.availability = 'sold_out';
        });
        order.stockRestored = false;
        await repo.persistProducts();
      }
      order.status = nextStatus;
      order.updatedAt = new Date().toISOString();
      await repo.persistOrders();
      ui.orderStatusBusy = false;

      const labels = { pending: 'قيد المراجعة', delivered: 'تم التسليم', cancelled: 'ملغي' };
      let extra = '';
      if (nextStatus === 'cancelled') extra = 'ورجعنا الكميات المحجوزة للمخزون تلقائياً.';
      if (prevStatus === 'cancelled' && nextStatus !== 'cancelled') extra = 'وتم خصم الكميات من المخزون مرة أخرى.';
      Horus.ui.toast('success', `تم تحديث حالة الطلب إلى «${labels[nextStatus]}»`, `الطلب ${order.id} ${extra}`.trim());
      syncStore();
      renderDashboard();
    } catch (err) {
      console.error('[Horus Store] فشل تحديث حالة الطلب:', err);
      state.products = prevProducts;
      order.status = prevStatus;
      ui.orderStatusBusy = false;
      Horus.ui.toast('error', 'تعذر تحديث حالة الطلب', (err && err.message) || 'حاول مرة أخرى.');
      renderDashboard();
    }
  }

  async function deleteOrder(orderId) {
    const order = (state.orders || []).find((o) => o.id === orderId);
    if (!order) return;
    const shouldRestore = order.status === 'pending' && !order.stockRestored;
    confirmDialog({
      title: 'حذف الطلب نهائياً؟',
      message: `سيتم حذف الطلب ${escapeHtml(order.id)} الخاص بالعميل «${escapeHtml((order.customer || {}).name || '—')}» نهائياً ولا يمكن التراجع.${shouldRestore ? ' <b>سيتم إرجاع القطع المحجوزة إلى المخزون تلقائياً.</b>' : ''}`,
      confirmLabel: 'نعم، احذف الطلب',
      icon: 'trash',
      tone: 'danger',
      onConfirm: async () => {
        const prevOrders = JSON.parse(JSON.stringify(state.orders));
        const prevProducts = JSON.parse(JSON.stringify(state.products));
        try {
          if (shouldRestore) {
            restoreStockForOrder(order);
            await repo.persistProducts();
          }
          state.orders = state.orders.filter((o) => o.id !== orderId);
          await repo.persistOrders();
          Horus.ui.closeModal(true);
          Horus.ui.toast('success', 'تم حذف الطلب', shouldRestore ? 'واترجعت القطع المحجوزة للمخزون.' : `الطلب ${orderId} اتحذف.`);
          syncStore();
          renderDashboard();
        } catch (err) {
          state.orders = prevOrders;
          state.products = prevProducts;
          Horus.ui.toast('error', 'تعذر حذف الطلب', (err && err.message) || 'حاول مرة أخرى.');
          renderDashboard();
        }
      }
    });
  }

  /* ============================================================
     أدوات مشتركة: مزامنة المتجر + نافذة تأكيد
     ============================================================ */
  function syncStore() {
    if (!Horus.app) return;
    try {
      Horus.app.updateDrawerAfterExternalChange();
      Horus.app.refreshStore();
    } catch (err) { console.warn('[Horus Store] تعذر تحديث واجهة المتجر:', err); Horus.app.refreshProducts(); }
  }

  function confirmDialog(options) {
    const opts = options || {};
    const tone = opts.tone || 'danger';
    const toneClass = tone === 'warn' ? 'confirm-body__icon--warn' : tone === 'blue' ? 'confirm-body__icon--blue' : '';
    const btnClass = tone === 'blue' ? 'btn--primary' : tone === 'warn' ? 'btn--gold' : 'btn--danger';
    const html = `
      <div class="modal__body" style="padding-top:22px">
        <div class="confirm-body">
          <span class="confirm-body__icon ${toneClass}">${icon(opts.icon || 'alert-triangle', '', 24)}</span>
          <div>
            <h3>${escapeHtml(opts.title || 'تأكيد الإجراء')}</h3>
            <p>${opts.message || ''}</p>
          </div>
        </div>
      </div>
      <div class="modal__foot">
        <button type="button" class="btn btn--ghost" data-modal-close data-autofocus>${escapeHtml(opts.cancelLabel || 'إلغاء')}</button>
        <button type="button" class="btn ${btnClass}" id="adminConfirmBtn">${escapeHtml(opts.confirmLabel || 'تأكيد')}</button>
      </div>`;
    Horus.ui.openModal(html, { size: 'sm', label: opts.title || 'تأكيد' });
    const btn = $('#adminConfirmBtn');
    if (btn) {
      btn.addEventListener('click', async () => {
        if (btn.disabled) return;
        btn.disabled = true;
        const original = btn.innerHTML;
        btn.innerHTML = `${icon('refresh', '', 17)} جاري التنفيذ…`;
        try {
          await opts.onConfirm();
        } catch (err) {
          console.error(err);
          btn.disabled = false;
          btn.innerHTML = original;
          Horus.ui.toast('error', 'تعذر تنفيذ الإجراء', (err && err.message) || 'حاول مرة أخرى.');
        }
      });
    }
  }

  /* ============================================================
     تبويب المنتجات
     ============================================================ */
  function getFilteredProductsAdmin() {
    let list = (state.products || []).slice();
    if (ui.productsCategory !== 'all') list = list.filter((p) => p.category === ui.productsCategory);
    if (ui.productsCondition !== 'all') list = list.filter((p) => p.condition === ui.productsCondition);
    if (ui.productsStock !== 'all') {
      list = list.filter((p) => {
        const st = getStockState(p);
        if (ui.productsStock === 'in') return st.buyable;
        if (ui.productsStock === 'low') return st.buyable && st.stock <= 3;
        if (ui.productsStock === 'reserved') return st.key === 'reserved';
        if (ui.productsStock === 'out') return st.key === 'out';
        return true;
      });
    }
    const q = utils.normalizeArabic(ui.productsSearch || '');
    if (q) {
      list = list.filter((p) => utils.normalizeArabic([
        p.name, p.warranty, categoryName(p.category), (p.specs || []).join(' '), p.id
      ].join(' ')).includes(q));
    }
    return list;
  }

  function productsTableHtml() {
    const list = getFilteredProductsAdmin();
    const totalProducts = (state.products || []).length;
    if (!totalProducts) {
      return `
        <div class="table-wrap" id="productsTableWrap">
          <table class="data-table"><tbody><tr><td colspan="7" class="table-empty">
            ${icon('package', '', 38)}
            <strong>لا توجد قطع في المتجر حالياً</strong>
            اضغط على «إضافة قطعة جديدة» لبدء إضافة منتجاتك، أو أعد تعيين البيانات التجريبية من الإعدادات.
          </td></tr></tbody></table>
        </div>`;
    }
    if (!list.length) {
      return `
        <div class="table-wrap" id="productsTableWrap">
          <table class="data-table"><tbody><tr><td colspan="7" class="table-empty">
            ${icon('search', '', 38)}
            <strong>لا توجد قطع مطابقة للفلتر</strong>
            جرّب تعديل البحث أو الفلاتر لعرض باقي المنتجات.
          </td></tr></tbody></table>
        </div>`;
    }
    const rows = list.map((p) => {
      const st = getStockState(p);
      const isNew = p.condition === 'new';
      const discount = utils.discountPercent(p.price, p.oldPrice);
      const stock = Math.max(0, Math.floor(Number(p.stock) || 0));
      const avail = p.availability || 'available';
      const img = productImage(p);
      const fitClass = p.imageFit === 'cover' ? 'fit-cover' : '';
      const availLabel = { available: 'متاح للبيع', reserved: 'محبوس', sold_out: 'نفذت الكمية' }[avail] || 'متاح للبيع';
      const ship = Horus.shipping.normalizeProduct(p);
      const shipText = ship.variable ? 'شحن متغير' : `شحن ${ship.cost > 0 ? utils.formatEGP(ship.cost) : 'مجاني'}`;
      return `
        <tr data-product-row="${escapeHtml(p.id)}">
          <td>
            <div class="cell-product">
              <span class="cell-thumb"><img src="${escapeHtml(img)}" alt="" class="${fitClass}" onerror="this.onerror=null;this.src='${PLACEHOLDER}'"></span>
              <span class="cell-product__text">
                <strong title="${escapeHtml(p.name)}">${escapeHtml(p.name)}</strong>
                <small>${productCode(p)}${p.warranty ? ` • ${escapeHtml(p.warranty)}` : ''}</small>
              </span>
            </div>
          </td>
          <td class="cell-nowrap">${escapeHtml(categoryName(p.category))}</td>
          <td><span class="badge badge--condition-${isNew ? 'new' : 'used'}">${isNew ? 'جديد' : 'مستعمل'}</span></td>
          <td class="cell-price">
            <strong>${utils.formatEGP(p.price)}</strong>
            ${discount > 0 ? `<del>${utils.formatEGP(p.oldPrice)}</del>` : '<span class="cell-muted">بدون خصم</span>'}
            <span class="cell-shipping ${ship.variable ? 'is-variable' : ''}" title="تكلفة الشحن">${icon('truck', '', 12)} ${shipText}</span>
          </td>
          <td>
            <input type="number" class="stock-input" min="0" max="99999" step="1" value="${stock}" data-stock-input="${escapeHtml(p.id)}" aria-label="كمية المخزون لـ ${escapeHtml(p.name)}" ${avail === 'sold_out' ? 'disabled title="القطعة محددة كنفذت الكمية — غيّر التوفر لإعادة تفعيلها"' : 'title="عدّل الكمية ثم اضغط Enter أو انقر خارج الحقل"'}>
          </td>
          <td>
            <select class="tbl-filter availability-select availability-select--${avail}" data-product-availability="${escapeHtml(p.id)}" aria-label="توفر ${escapeHtml(p.name)}">
              <option value="available" ${avail === 'available' ? 'selected' : ''}>${availLabel && avail === 'available' ? 'متاح للبيع' : 'متاح للبيع'}</option>
              <option value="reserved" ${avail === 'reserved' ? 'selected' : ''}>محبوس (محجوز)</option>
              <option value="sold_out" ${avail === 'sold_out' ? 'selected' : ''}>نفذت الكمية</option>
            </select>
            <span class="cell-muted" style="display:block;margin-top:4px">${st.key === 'out' ? 'نفذت الكمية' : st.key === 'reserved' ? 'محبوس' : st.stock === 1 ? 'كمية محدودة' : `متوفر ${st.stock} قطع`}</span>
          </td>
          <td class="cell-actions">
            <button type="button" class="icon-btn icon-btn--sm icon-btn--bordered" data-product-edit="${escapeHtml(p.id)}" title="تعديل القطعة" aria-label="تعديل ${escapeHtml(p.name)}">${icon('edit', '', 16)}</button>
            <button type="button" class="icon-btn icon-btn--sm icon-btn--danger" data-product-delete="${escapeHtml(p.id)}" title="حذف القطعة" aria-label="حذف ${escapeHtml(p.name)}">${icon('trash', '', 16)}</button>
          </td>
        </tr>`;
    }).join('');

    return `
      <div class="table-wrap" id="productsTableWrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>القطعة</th>
              <th>القسم</th>
              <th>النوع</th>
              <th>السعر</th>
              <th>المخزون</th>
              <th>التوفر</th>
              <th style="text-align:left">إجراءات</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`;
  }

  function productsPanelHtml() {
    return `
      <div class="panel-card">
        <div class="panel-card__head">
          <div>
            <h2>${icon('package', '', 20)} إدارة المنتجات</h2>
            <p>أضف قطع جديدة أو عدّل الأسعار والمواصفات، وحدّث المخزون مباشرة من الجدول.</p>
          </div>
          <button type="button" class="btn btn--primary" data-admin-action="add-product">${icon('plus', '', 18)} إضافة قطعة جديدة</button>
        </div>
        <div style="padding:12px 18px;border-bottom:1px solid var(--border);background:#FBFDFF">
          <div class="tbl-toolbar">
            <div class="tbl-search">
              ${icon('search', '', 17)}
              <input id="admProductsSearch" type="search" placeholder="ابحث بالاسم أو القسم أو المواصفات…" value="${escapeHtml(ui.productsSearch)}" aria-label="بحث في المنتجات">
            </div>
            <select id="admProductsCategory" class="tbl-filter" aria-label="فلترة حسب القسم">
              <option value="all" ${ui.productsCategory === 'all' ? 'selected' : ''}>كل الأقسام</option>
              ${Horus.CATEGORIES.map((c) => `<option value="${c.id}" ${ui.productsCategory === c.id ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('')}
            </select>
            <select id="admProductsCondition" class="tbl-filter" aria-label="فلترة حسب النوع">
              <option value="all" ${ui.productsCondition === 'all' ? 'selected' : ''}>جديد ومستعمل</option>
              <option value="new" ${ui.productsCondition === 'new' ? 'selected' : ''}>جديد فقط</option>
              <option value="used" ${ui.productsCondition === 'used' ? 'selected' : ''}>مستعمل فقط</option>
            </select>
            <select id="admProductsStock" class="tbl-filter" aria-label="فلترة حسب حالة المخزون">
              <option value="all" ${ui.productsStock === 'all' ? 'selected' : ''}>كل حالات المخزون</option>
              <option value="in" ${ui.productsStock === 'in' ? 'selected' : ''}>متاح للبيع</option>
              <option value="low" ${ui.productsStock === 'low' ? 'selected' : ''}>كمية محدودة (≤ 3)</option>
              <option value="reserved" ${ui.productsStock === 'reserved' ? 'selected' : ''}>محبوس</option>
              <option value="out" ${ui.productsStock === 'out' ? 'selected' : ''}>نفذت الكمية</option>
            </select>
          </div>
        </div>
        ${productsTableHtml()}
      </div>`;
  }

  function refreshProductsTable() {
    const wrap = $('#productsTableWrap');
    if (!wrap) return;
    const tmp = document.createElement('div');
    tmp.innerHTML = productsTableHtml();
    const next = tmp.firstElementChild;
    if (next) wrap.replaceWith(next);
  }

  /* ----------------------------- تحديث المخزون مباشرة ----------------------------- */
  async function changeProductStock(productId, rawValue) {
    const product = (state.products || []).find((p) => p.id === productId);
    if (!product) return;
    const stock = Math.floor(Number(utils.toEnglishDigits(rawValue)));
    const prev = JSON.parse(JSON.stringify(product));
    if (!Number.isFinite(stock) || stock < 0 || stock > 99999) {
      Horus.ui.toast('error', 'قيمة مخزون غير صالحة', 'اكتب عدداً صحيحاً بين 0 و 99999.');
      renderDashboard();
      return;
    }
    if (stock === (Number(product.stock) || 0)) return;

    product.stock = stock;
    if (stock === 0 && product.availability === 'available') product.availability = 'sold_out';
    if (stock > 0 && product.availability === 'sold_out') product.availability = 'available';

    try {
      await repo.persistProducts();
      let msg = `مخزون «${product.name}» أصبح ${stock}.`;
      if (prev.availability === 'available' && product.availability === 'sold_out') msg += ' تم تحويل حالة القطعة إلى «نفذت الكمية».';
      if (prev.availability === 'sold_out' && product.availability === 'available') msg += ' القطعة رجعت «متاح للبيع» تلقائياً.';
      Horus.ui.toast('success', 'تم تحديث المخزون', msg);
      syncStore();
      renderDashboard();
    } catch (err) {
      Object.assign(product, prev);
      Horus.ui.toast('error', 'تعذر حفظ المخزون', (err && err.message) || 'حاول مرة أخرى.');
      renderDashboard();
    }
  }

  async function changeProductAvailability(productId, nextValue) {
    const product = (state.products || []).find((p) => p.id === productId);
    if (!product || !['available', 'reserved', 'sold_out'].includes(nextValue)) return;
    const prev = JSON.parse(JSON.stringify(product));
    const stock = Math.max(0, Math.floor(Number(product.stock) || 0));

    if (nextValue !== 'sold_out' && stock <= 0) {
      Horus.ui.toast('warn', 'أضف كمية للمخزون أولاً', 'لا يمكن تفعيل القطعة أو حبسها بدون كمية أكبر من صفر. عدّل خانة المخزون أولاً.');
      renderDashboard();
      return;
    }
    product.availability = nextValue;
    try {
      await repo.persistProducts();
      const labels = { available: 'متاح للبيع', reserved: 'محبوس (محجوز مؤقتاً)', sold_out: 'نفذت الكمية' };
      Horus.ui.toast('success', 'تم تحديث حالة التوفر', `«${product.name}» أصبحت: ${labels[nextValue]}.`);
      syncStore();
      renderDashboard();
    } catch (err) {
      Object.assign(product, prev);
      Horus.ui.toast('error', 'تعذر تحديث حالة التوفر', (err && err.message) || 'حاول مرة أخرى.');
      renderDashboard();
    }
  }

  async function deleteProduct(productId) {
    const product = (state.products || []).find((p) => p.id === productId);
    if (!product) return;
    confirmDialog({
      title: 'حذف القطعة من المتجر؟',
      message: `سيتم حذف «${escapeHtml(product.name)}» نهائياً من المتجر وإزالتها من سلال العملاء. لا يمكن التراجع عن هذا الإجراء.`,
      confirmLabel: 'نعم، احذف القطعة',
      icon: 'trash',
      tone: 'danger',
      onConfirm: async () => {
        const prevProducts = JSON.parse(JSON.stringify(state.products));
        try {
          state.products = state.products.filter((p) => p.id !== productId);
          await repo.persistProducts();
          Horus.ui.closeModal(true);
          Horus.ui.toast('success', 'تم حذف القطعة', `«${product.name}» اتحذفت من المتجر.`);
          syncStore();
          renderDashboard();
        } catch (err) {
          state.products = prevProducts;
          Horus.ui.toast('error', 'تعذر حذف القطعة', (err && err.message) || 'حاول مرة أخرى.');
          renderDashboard();
        }
      }
    });
  }

  /* ----------------------------- نموذج إضافة / تعديل منتج ----------------------------- */
  function isDataImage(url) {
    return /^data:image\//i.test(String(url || ''));
  }

  function pfPreviewSrc() {
    const img = ui.pf && ui.pf.image ? ui.pf.image : '';
    if (!img) return PLACEHOLDER;
    return isDataImage(img) ? img : utils.safeImageUrl(img);
  }

  function pfUpdatePreview() {
    const preview = $('#pfPreview');
    const fitSelect = $('#pfImageFit');
    if (!preview) return;
    const src = pfPreviewSrc();
    preview.src = src && src !== PLACEHOLDER ? src : PLACEHOLDER;
    preview.classList.toggle('fit-cover', ui.pf.imageFit === 'cover' && src !== PLACEHOLDER);
    if (fitSelect) fitSelect.value = ui.pf.imageFit || 'contain';
    const removeBtn = $('[data-pf-action="clear-image"]');
    if (removeBtn) removeBtn.disabled = !ui.pf.image;
  }

  function handlePfImageUrlInput(input) {
    if (!ui.pf || !input) return;
    const value = input.value.trim();
    if (!value) { ui.pf.image = ''; pfUpdatePreview(); return; }
    if (/^(https?:\/\/|assets\/|\.\/|data:image\/)/i.test(value)) {
      ui.pf.image = value;
      pfUpdatePreview();
    }
  }

  function openProductForm(productId) {
    const existing = productId ? (state.products || []).find((p) => p.id === productId) : null;
    const p = existing || {
      name: '', category: 'cpu', condition: 'new', stock: 1, availability: 'available',
      warranty: '', price: '', oldPrice: '', image: '', imageFit: 'contain', specs: [],
      shippingType: 'variable', shippingCost: 0
    };
    const ship = Horus.shipping.normalizeProduct(p);
    ui.pf = {
      editingId: existing ? existing.id : null,
      image: p.image || '',
      imageFit: p.imageFit || 'contain'
    };
    const isNew = !existing;
    const imageIsData = isDataImage(p.image);
    const html = `
      <div class="modal__head">
        <div>
          <h2 class="modal__title">${icon(isNew ? 'plus' : 'edit', '', 20)} ${isNew ? 'إضافة قطعة جديدة' : 'تعديل بيانات القطعة'}</h2>
          <p class="modal__subtitle">${isNew ? 'املأ بيانات القطعة وستظهر في المتجر فور الحفظ.' : `تعديل: ${escapeHtml(p.name)}`}</p>
        </div>
        <button type="button" class="icon-btn" data-modal-close aria-label="إغلاق">${icon('x', '', 20)}</button>
      </div>
      <div class="modal__body">
        <form id="productForm" class="product-form" novalidate>
          <div class="form-section-title">${icon('info', '', 16)} البيانات الأساسية</div>
          <div class="form-grid">
            <div class="field field--full">
              <label for="pfName">اسم القطعة <span class="req">*</span></label>
              <input id="pfName" name="name" type="text" maxlength="140" placeholder="مثال: معالج AMD Ryzen 5 7600 – 6 أنوية" value="${escapeHtml(p.name)}" data-autofocus>
            </div>
            <div class="field">
              <label for="pfCategory">القسم <span class="req">*</span></label>
              <select id="pfCategory" name="category">
                ${Horus.CATEGORIES.map((c) => `<option value="${c.id}" ${p.category === c.id ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label for="pfCondition">حالة القطعة <span class="req">*</span></label>
              <select id="pfCondition" name="condition">
                <option value="new" ${p.condition !== 'used' ? 'selected' : ''}>جديد</option>
                <option value="used" ${p.condition === 'used' ? 'selected' : ''}>مستعمل</option>
              </select>
            </div>
            <div class="field field--full">
              <label for="pfWarranty">الضمان <span class="req">*</span></label>
              <input id="pfWarranty" name="warranty" type="text" list="warrantyPresets" maxlength="80" placeholder="مثال: ضمان الوكيل 3 سنوات" value="${escapeHtml(p.warranty || '')}">
              <datalist id="warrantyPresets">
                ${Horus.WARRANTY_PRESETS.map((w) => `<option value="${escapeHtml(w)}"></option>`).join('')}
              </datalist>
              <span class="field__hint">اكتب مدة الضمان كما تريد أن تظهر أسفل اسم القطعة (مثال: ضمان الوكيل 3 سنوات، ضمان تست أسبوعين).</span>
            </div>
          </div>

          <div class="form-section-title">${icon('tag', '', 16)} السعر والمخزون</div>
          <div class="form-grid">
            <div class="field">
              <label for="pfPrice">السعر الحالي (ج.م) <span class="req">*</span></label>
              <input id="pfPrice" name="price" type="number" min="1" step="1" inputmode="numeric" placeholder="مثال: 17900" value="${p.price === '' || p.price == null ? '' : Number(p.price)}">
            </div>
            <div class="field">
              <label for="pfOldPrice">السعر قبل الخصم (ج.م) <small>اختياري</small></label>
              <input id="pfOldPrice" name="oldPrice" type="number" min="0" step="1" inputmode="numeric" placeholder="اتركه فارغاً لو بدون خصم" value="${p.oldPrice == null || p.oldPrice === '' ? '' : Number(p.oldPrice)}">
              <span class="field__hint">لو أكبر من السعر الحالي هيظهر الخصم تلقائياً كنسبة مئوية.</span>
            </div>
            <div class="field">
              <label for="pfStock">الكمية المتاحة <span class="req">*</span></label>
              <input id="pfStock" name="stock" type="number" min="0" max="99999" step="1" inputmode="numeric" value="${Math.max(0, Math.floor(Number(p.stock) || 0))}">
            </div>
            <div class="field">
              <label for="pfAvailability">حالة التوفر <span class="req">*</span></label>
              <select id="pfAvailability" name="availability">
                <option value="available" ${(p.availability || 'available') === 'available' ? 'selected' : ''}>متاح للبيع</option>
                <option value="reserved" ${p.availability === 'reserved' ? 'selected' : ''}>محبوس (محجوز مؤقتاً)</option>
                <option value="sold_out" ${p.availability === 'sold_out' ? 'selected' : ''}>نفذت الكمية</option>
              </select>
              <span class="field__hint">«محبوس» = محجوز مؤقتاً لعميل وغير متاح للحجز الجديد.</span>
            </div>
          </div>

          <div class="form-section-title">${icon('truck', '', 16)} الشحن</div>
          <div class="form-grid">
            <div class="field">
              <label for="pfShippingType">تكلفة الشحن <span class="req">*</span></label>
              <select id="pfShippingType" name="shippingType">
                <option value="variable" ${ship.type === 'variable' ? 'selected' : ''}>متغيرة</option>
                <option value="fixed" ${ship.type === 'fixed' ? 'selected' : ''}>سعر ثابت</option>
              </select>
              <span class="field__hint">«متغيرة» = تُحدد حسب المحافظة عند التواصل مع العميل، ومفيش مبلغ شحن بيتضاف على الإجمالي.</span>
            </div>
            <div class="field" id="pfShippingCostField" ${ship.type === 'fixed' ? '' : 'hidden'}>
              <label for="pfShippingCost">قيمة الشحن الثابتة (ج.م) <span class="req">*</span></label>
              <input id="pfShippingCost" name="shippingCost" type="number" min="0" step="1" inputmode="numeric" placeholder="مثال: 150" value="${ship.type === 'fixed' ? ship.cost : ''}">
              <span class="field__hint">تُضاف مرة واحدة على إجمالي الطلب لكل قطعة بسعر شحن ثابت (اكتب 0 لو الشحن مجاني).</span>
            </div>
          </div>

          <div class="form-section-title">${icon('clipboard-list', '', 16)} المواصفات</div>
          <div class="field">
            <label for="pfSpecs">المواصفات المختصرة <small>كل مواصفة في سطر</small></label>
            <textarea id="pfSpecs" name="specs" rows="4" placeholder="8 أنوية و16 خيط&#10;تردد يصل إلى 5.0GHz&#10;مقبس AM5">${escapeHtml((p.specs || []).join('\n'))}</textarea>
            <span class="field__hint">تظهر أول مواصفتين في بطاقة المنتج، وكل المواصفات في نافذة التفاصيل.</span>
          </div>

          <div class="form-section-title">${icon('image', '', 16)} صورة القطعة</div>
          <div class="image-picker">
            <div class="image-preview"><img id="pfPreview" src="${escapeHtml(pfPreviewSrc())}" alt="معاينة صورة القطعة" onerror="this.onerror=null;this.src='${PLACEHOLDER}'"></div>
            <div class="image-controls">
              <div class="field">
                <label for="pfImageUrl">رابط الصورة <small>أو ارفع صورة</small></label>
                <input id="pfImageUrl" name="image" type="text" dir="ltr" placeholder="https://example.com/image.webp" value="${imageIsData ? '' : escapeHtml(p.image || '')}" style="text-align:left">
              </div>
              <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">
                <label class="btn btn--soft btn--sm upload-btn">
                  ${icon('upload', '', 16)} رفع صورة من الجهاز
                  <input id="pfImageFile" type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif">
                </label>
                <button type="button" class="btn btn--ghost btn--sm" data-pf-action="clear-image">${icon('trash', '', 15)} إزالة الصورة</button>
              </div>
              <div class="field">
                <label for="pfImageFit">طريقة عرض الصورة</label>
                <select id="pfImageFit" name="imageFit">
                  <option value="contain" ${ui.pf.imageFit !== 'cover' ? 'selected' : ''}>احتواء الصورة بالكامل (مناسب للصور الشفافة)</option>
                  <option value="cover" ${ui.pf.imageFit === 'cover' ? 'selected' : ''}>ملء الإطار (مناسب للصور الخلفية الملونة)</option>
                </select>
              </div>
              <small>الصور المرفوعة يتم ضغطها تلقائياً (بحد أقصى 900 بكسل) وتُحفظ داخل بيانات المتجر. وبدون صورة ستظهر صورة افتراضية.</small>
            </div>
          </div>
        </form>
      </div>
      <div class="modal__foot">
        <span class="foot-spacer"></span>
        <button type="button" class="btn btn--ghost" data-modal-close>إلغاء</button>
        <button type="button" class="btn btn--primary" id="pfSubmitBtn" data-pf-submit>${icon('save', '', 18)} ${isNew ? 'إضافة القطعة للمتجر' : 'حفظ التعديلات'}</button>
      </div>`;
    Horus.ui.openModal(html, {
      size: 'lg',
      label: isNew ? 'إضافة قطعة جديدة' : 'تعديل القطعة',
      onClose: () => { ui.pf = null; }
    });
    pfUpdatePreview();
  }

  function pfFieldError(input, message) {
    if (!input) return;
    const field = input.closest('.field');
    if (!field) return;
    field.classList.add('has-error');
    const old = field.querySelector('.field__error');
    if (old) old.remove();
    const span = document.createElement('span');
    span.className = 'field__error';
    span.innerHTML = `${icon('alert-circle', '', 13)} ${escapeHtml(message)}`;
    field.appendChild(span);
  }

  function pfClearErrors(form) {
    if (!form) return;
    form.querySelectorAll('.field.has-error').forEach((f) => f.classList.remove('has-error'));
    form.querySelectorAll('.field__error').forEach((e) => e.remove());
  }

  function compressImageFile(file) {
    return new Promise((resolve, reject) => {
      if (!file || !/^image\//i.test(file.type)) {
        reject(new Error('الملف المختار ليس صورة صالحة.'));
        return;
      }
      if (file.size > 8 * 1024 * 1024) {
        reject(new Error('حجم الصورة أكبر من 8 ميجابايت. اختر صورة أصغر.'));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة.'));
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          try {
            const MAX = 900;
            const scale = Math.min(1, MAX / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
            const w = Math.max(1, Math.round((img.naturalWidth || img.width) * scale));
            const h = Math.max(1, Math.round((img.naturalHeight || img.height) * scale));
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(img, 0, 0, w, h);
            let dataUrl = canvas.toDataURL('image/webp', 0.86);
            if (!dataUrl.startsWith('data:image/webp')) dataUrl = canvas.toDataURL('image/jpeg', 0.86);
            if (!dataUrl || dataUrl.length < 32) throw new Error('empty');
            resolve(dataUrl);
          } catch (err) {
            reject(new Error('تعذر معالجة الصورة، جرّب صورة أخرى.'));
          }
        };
        img.onerror = () => reject(new Error('تعذر قراءة الصورة، جرّب صورة أخرى.'));
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  async function handleProductImageUpload(fileInput) {
    const file = fileInput.files && fileInput.files[0];
    if (!file || !ui.pf) return;
    try {
      Horus.ui.toast('info', 'جاري معالجة الصورة…', '', { duration: 1600 });
      const dataUrl = await compressImageFile(file);
      if (!ui.pf) return;
      ui.pf.image = dataUrl;
      const urlInput = $('#pfImageUrl');
      if (urlInput) urlInput.value = '';
      pfUpdatePreview();
      Horus.ui.toast('success', 'تم تجهيز الصورة', `تم ضغط الصورة (${Math.round(dataUrl.length / 1024)} ك.ب تقريباً) وهي جاهزة للحفظ.`);
    } catch (err) {
      Horus.ui.toast('error', 'تعذر رفع الصورة', (err && err.message) || 'جرّب صورة أخرى.');
    } finally {
      fileInput.value = '';
    }
  }

  async function saveProductForm(form) {
    if (!ui.pf) return;
    pfClearErrors(form);
    const val = (id) => { const el = $('#' + id); return el ? el.value.trim() : ''; };
    const name = val('pfName');
    const category = val('pfCategory');
    const condition = val('pfCondition') === 'used' ? 'used' : 'new';
    const warranty = val('pfWarranty');
    const priceRaw = utils.toEnglishDigits(val('pfPrice'));
    const oldRaw = utils.toEnglishDigits(val('pfOldPrice'));
    const stockRaw = utils.toEnglishDigits(val('pfStock'));
    const availability = val('pfAvailability');
    const shippingType = val('pfShippingType') === 'fixed' ? 'fixed' : 'variable';
    let shippingCost = 0;
    const specs = val('pfSpecs').split(/\r?\n/).map((s) => s.trim()).filter(Boolean).slice(0, 14);

    let firstInvalid = null;
    const fail = (input, msg) => { pfFieldError(input, msg); if (!firstInvalid) firstInvalid = input; };

    const nameInput = $('#pfName');
    const priceInput = $('#pfPrice');
    const oldInput = $('#pfOldPrice');
    const stockInput = $('#pfStock');
    const warrantyInput = $('#pfWarranty');
    const availInput = $('#pfAvailability');
    const urlInput = $('#pfImageUrl');

    if (name.length < 3) fail(nameInput, 'اكتب اسم القطعة (3 أحرف على الأقل).');
    if (!Horus.CATEGORIES.some((c) => c.id === category)) fail($('#pfCategory'), 'اختر قسماً صحيحاً.');
    if (warranty.length < 2) fail(warrantyInput, 'اكتب مدة الضمان (مثال: ضمان الوكيل 3 سنوات).');

    const price = Number(priceRaw);
    if (!priceRaw || !Number.isFinite(price) || price <= 0) fail(priceInput, 'اكتب سعراً صحيحاً أكبر من صفر.');
    let oldPrice = null;
    if (oldRaw !== '') {
      const parsedOld = Number(oldRaw);
      if (!Number.isFinite(parsedOld) || parsedOld <= 0) fail(oldInput, 'سعر قبل الخصم غير صالح.');
      else if (Number.isFinite(price) && parsedOld <= price) fail(oldInput, 'السعر قبل الخصم يجب أن يكون أكبر من السعر الحالي (أو اتركه فارغاً).');
      else oldPrice = parsedOld;
    }

    const stock = Number(stockRaw);
    if (stockRaw === '' || !Number.isInteger(stock) || stock < 0 || stock > 99999) fail(stockInput, 'اكتب كمية صحيحة (0 أو أكثر).');
    if (availability !== 'sold_out' && Number.isFinite(stock) && stock <= 0) {
      fail(stockInput, availability === 'reserved' ? 'لازم تكون الكمية أكبر من 0 لحبس القطعة.' : 'لازم تكون الكمية أكبر من 0، أو اختر «نفذت الكمية».');
    }

    // الشحن: «متغيرة» (افتراضي، بدون مبلغ) أو «سعر ثابت» بمبلغ يزيد عن أو يساوي صفر
    const shippingCostInput = $('#pfShippingCost');
    if (shippingType === 'fixed') {
      const scRaw = utils.toEnglishDigits(val('pfShippingCost'));
      const scNum = Number(scRaw);
      if (scRaw === '' || !Number.isFinite(scNum) || scNum < 0 || scNum > 100000) {
        fail(shippingCostInput, 'اكتب قيمة شحن ثابتة صحيحة (0 أو أكثر).');
      } else {
        shippingCost = Math.round(scNum);
      }
    }

    // الصورة: رابط مكتوب في الحقل يأخذ الأولوية على الصورة المحفوظة
    const urlValue = urlInput ? urlInput.value.trim() : '';
    let image = ui.pf.image || '';
    if (urlValue) {
      if (!/^(https?:\/\/|assets\/|\.\/)/i.test(urlValue)) {
        fail(urlInput, 'رابط الصورة غير صالح — يجب أن يبدأ بـ https:// أو assets/');
      } else {
        image = urlValue;
      }
    } else if (image && !isDataImage(image) && urlInput && !ui.pf.image) {
      image = '';
    }

    if (firstInvalid) {
      try { firstInvalid.focus(); firstInvalid.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (err) { /* تجاهل */ }
      const firstField = firstInvalid.closest('.field');
      const msg = firstField ? (firstField.querySelector('.field__error') || {}).textContent : 'راجع البيانات المطلوبة.';
      Horus.ui.toast('error', 'راجع بيانات القطعة', (msg || '').trim() || 'في حقول مطلوبة محتاجة تصحيح.');
      return;
    }

    const btn = $('#pfSubmitBtn');
    if (btn) { btn.disabled = true; btn.innerHTML = `${icon('refresh', '', 18)} جاري الحفظ…`; }

    const prevProducts = JSON.parse(JSON.stringify(state.products));
    try {
      const data = {
        name,
        category,
        condition,
        stock,
        availability,
        warranty,
        price,
        oldPrice,
        shippingType,
        shippingCost,
        image,
        imageFit: ui.pf.imageFit === 'cover' ? 'cover' : 'contain',
        specs
      };
      if (ui.pf.editingId) {
        const target = state.products.find((p) => p.id === ui.pf.editingId);
        if (!target) throw new Error('القطعة غير موجودة، ربما تم حذفها.');
        Object.assign(target, data);
        target.updatedAt = new Date().toISOString();
      } else {
        state.products.unshift(Object.assign({
          id: utils.uid('p'),
          createdAt: new Date().toISOString()
        }, data));
      }
      await repo.persistProducts();
      const wasEditing = !!ui.pf.editingId;
      Horus.ui.closeModal(true);
      Horus.ui.toast('success', wasEditing ? 'تم حفظ تعديلات القطعة' : 'تمت إضافة القطعة للمتجر', `«${name}» ${wasEditing ? 'اتحدثت بياناتها' : 'ظهرت دلوقتي في المتجر'}.`);
      syncStore();
      renderDashboard();
    } catch (err) {
      console.error('[Horus Store] فشل حفظ المنتج:', err);
      state.products = prevProducts;
      Horus.ui.toast('error', 'تعذر حفظ القطعة', (err && err.message) || 'حاول مرة أخرى.');
      if (btn) { btn.disabled = false; btn.innerHTML = `${icon('save', '', 18)} حفظ`; }
    }
  }

  /* ============================================================
     تبويب «بيع بالوسيط» – متابعة تأكيد القطع كل 15 يوم
     ============================================================ */
  /** رسالة الواتساب الجاهزة لتأكيد توفر قطعة الوسيط مع البائع */
  function consignmentConfirmMessage(item) {
    return `أهلاً يا ${item.sellerName}، معاك حورس ستور، بنطمن هل قطعة ${item.itemName} المعروضة بالوسيط لسه متاحة للبيع ولا اتباعت؟`;
  }

  function getFilteredConsignments() {
    let list = (state.consignments || []).slice();
    if (ui.consignmentsFilter === 'overdue') list = list.filter((c) => Horus.consignment.status(c).overdue);
    else if (ui.consignmentsFilter === 'ok') list = list.filter((c) => !Horus.consignment.status(c).overdue);
    // القطع اللي عدّى عليها 15 يوم تظهر أولاً (الأقدم تأكيداً أولاً)، وبعدها الأحدث تأكيداً
    list.sort((a, b) => {
      const sa = Horus.consignment.status(a);
      const sb = Horus.consignment.status(b);
      if (sa.overdue !== sb.overdue) return sa.overdue ? -1 : 1;
      return sb.days - sa.days;
    });
    return list;
  }

  function consignmentsTableHtml() {
    const list = getFilteredConsignments();
    const total = (state.consignments || []).length;
    if (!total) {
      return `
        <div class="table-wrap" id="consignmentsTableWrap">
          <table class="data-table"><tbody><tr><td colspan="5" class="table-empty">
            ${icon('tag', '', 38)}
            <strong>لا توجد قطع وسيط حالياً</strong>
            أضف أول قطعة من النموذج بالأعلى (اسم البائع، رقم واتسابه، واسم القطعة) وابدأ متابعة تأكيد توفرها كل 15 يوم.
          </td></tr></tbody></table>
        </div>`;
    }
    if (!list.length) {
      return `
        <div class="table-wrap" id="consignmentsTableWrap">
          <table class="data-table"><tbody><tr><td colspan="5" class="table-empty">
            ${icon('search', '', 38)}
            <strong>لا توجد قطع مطابقة للفلتر</strong>
            جرّب اختيار «كل القطع» لعرض باقي قطع الوسيط.
          </td></tr></tbody></table>
        </div>`;
    }
    const rows = list.map((item) => {
      const st = Horus.consignment.status(item);
      const waLink = utils.whatsappUrl(item.sellerPhone || '', consignmentConfirmMessage(item));
      const sellerPhoneLocal = item.sellerPhone ? utils.normalizePhone(item.sellerPhone, false) : '';
      const statusHtml = st.overdue
        ? `<span class="badge consign-badge consign-badge--overdue">⚠️ عدى 15 يوم - محتاج تأكيد</span>
           <span class="cell-muted consign-meta">آخر تأكيد من ${st.days} يوم — محتاج تطمن عليه</span>`
        : `<span class="badge consign-badge consign-badge--ok">${icon('check-circle', '', 13)} متأكد (منذ ${st.days} يوم)</span>
           <span class="cell-muted consign-meta">متبقي ${st.daysLeft} يوم للتأكيد الجديد</span>`;
      const itemMeta = [
        item.condition ? escapeHtml(item.condition) : '',
        item.price != null && item.price !== '' && Number.isFinite(Number(item.price)) ? utils.formatEGP(item.price) : ''
      ].filter(Boolean).join(' • ');
      return `
        <tr data-consignment-row="${escapeHtml(item.id)}" class="${st.overdue ? 'is-overdue' : ''}">
          <td>
            <div class="cell-buyer">
              <strong>${escapeHtml(item.sellerName || '—')}</strong>
              <small style="direction:ltr;text-align:right">${escapeHtml(sellerPhoneLocal || '—')}</small>
            </div>
          </td>
          <td>
            <div class="cell-items">
              <span class="cell-item"><span class="cell-item__name" title="${escapeHtml(item.itemName)}">${escapeHtml(item.itemName || '—')}</span></span>
              ${itemMeta ? `<span class="cell-muted">${itemMeta}</span>` : ''}
              ${item.notes ? `<span class="order-note" title="${escapeHtml(item.notes)}">${icon('message-circle', '', 12)} ${escapeHtml(item.notes)}</span>` : ''}
            </div>
          </td>
          <td class="cell-nowrap">
            <span class="cell-muted" style="color:var(--navy-3)">${item.lastConfirmedAt ? utils.formatDateTime(item.lastConfirmedAt) : '—'}</span>
            <span class="cell-muted" style="display:block;margin-top:3px">أُضيفت: ${utils.formatDate(item.createdAt)}</span>
          </td>
          <td class="consign-status-cell">${statusHtml}</td>
          <td class="cell-actions">
            <a class="btn btn--wa btn--sm" href="${escapeHtml(waLink)}" target="_blank" rel="noopener" data-consignment-confirm="${escapeHtml(item.id)}" title="فتح واتساب برسالة التأكيد للبائع وتصفير عداد الـ 15 يوم">${icon('whatsapp', '', 15)} تأكيد عبر واتساب</a>
            <button type="button" class="btn btn--danger-soft btn--sm" data-consignment-delete="${escapeHtml(item.id)}" title="حذف القطعة من الوسيط بعد بيعها">${icon('trash', '', 15)} حذف / اتباعت</button>
          </td>
        </tr>`;
    }).join('');

    return `
      <div class="table-wrap" id="consignmentsTableWrap">
        <table class="data-table consign-table">
          <thead>
            <tr>
              <th>اسم البائع</th>
              <th>اسم القطعة</th>
              <th>تاريخ آخر تأكيد</th>
              <th>حالة القطعة</th>
              <th style="text-align:left">إجراءات</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`;
  }

  function consignmentsPanelHtml() {
    const all = state.consignments || [];
    const overdueCount = all.filter((c) => Horus.consignment.status(c).overdue).length;
    const okCount = all.length - overdueCount;
    const conditions = Array.isArray(Horus.CONSIGNMENT_CONDITIONS) ? Horus.CONSIGNMENT_CONDITIONS : [];
    return `
      <div class="panel-card">
        <div class="panel-card__head">
          <div>
            <h2>${icon('tag', '', 20)} بيع بالوسيط <small class="consign-head-note">متابعة تأكيد القطع كل 15 يوم</small></h2>
            <p>سجّل قطع العملاء المعروضة بالوسيط، وتابع تأكيد توفرها كل 15 يوم برسالة واتساب جاهزة للبائع — أول ما يعدّي 15 يوم من غير تأكيد القطعة بتظهر بتحذير أحمر.</p>
          </div>
          <div class="consign-counters">
            <span class="badge badge--green">${icon('check-circle', '', 14)} متأكد: ${utils.toArabicDigits(okCount)}</span>
            <span class="badge badge--stock-out">⚠️ محتاج تأكيد: ${utils.toArabicDigits(overdueCount)}</span>
          </div>
        </div>
        <div class="panel-card__body consign-add-wrap">
          <h3 class="consign-subtitle">${icon('plus', '', 17)} إضافة قطعة وسيط جديدة</h3>
          <form id="consignmentForm" class="consign-add-form" novalidate autocomplete="off">
            <div class="form-grid">
              <div class="field">
                <label for="cnSellerName">اسم البائع <span class="req">*</span></label>
                <input id="cnSellerName" name="sellerName" type="text" maxlength="80" placeholder="مثال: محمود عبد الرحمن">
              </div>
              <div class="field">
                <label for="cnSellerPhone">رقم الواتساب الخاص به <span class="req">*</span></label>
                <input id="cnSellerPhone" name="sellerPhone" type="tel" inputmode="tel" dir="ltr" style="text-align:left" maxlength="16" placeholder="01xxxxxxxxx">
                <span class="field__hint">هنستخدمه لإرسال رسالة التأكيد للبائع على واتساب.</span>
              </div>
              <div class="field field--full">
                <label for="cnItemName">اسم القطعة <span class="req">*</span></label>
                <input id="cnItemName" name="itemName" type="text" maxlength="140" placeholder="مثال: كارت شاشة MSI RTX 3060 Ti 8GB">
              </div>
              <div class="field">
                <label for="cnCondition">حالة القطعة <small>اختياري</small></label>
                <select id="cnCondition" name="condition">
                  <option value="">— بدون تحديد —</option>
                  ${conditions.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('')}
                </select>
              </div>
              <div class="field">
                <label for="cnPrice">السعر المطلوب (ج.م) <small>اختياري</small></label>
                <input id="cnPrice" name="price" type="number" min="0" step="1" inputmode="numeric" placeholder="مثال: 12500">
              </div>
            </div>
            <div class="consign-add-actions">
              <span class="field__hint">${icon('calendar', '', 14)} تاريخ الإضافة وآخر تأكيد بيتسجلوا تلقائياً، والعداد بيبدأ من لحظة الإضافة.</span>
              <button type="button" class="btn btn--primary" data-admin-action="add-consignment">${icon('plus', '', 18)} إضافة للوسيط</button>
            </div>
          </form>
        </div>
        <div class="consign-toolbar">
          <span class="consign-toolbar__title">${icon('list', '', 16)} قائمة قطع الوسيط <b>(${utils.toArabicDigits(all.length)})</b></span>
          <select id="admConsignmentsFilter" class="tbl-filter" aria-label="فلترة قطع الوسيط حسب حالة التأكيد">
            <option value="all" ${ui.consignmentsFilter === 'all' ? 'selected' : ''}>كل القطع (${all.length})</option>
            <option value="overdue" ${ui.consignmentsFilter === 'overdue' ? 'selected' : ''}>⚠️ محتاج تأكيد (${overdueCount})</option>
            <option value="ok" ${ui.consignmentsFilter === 'ok' ? 'selected' : ''}>متأكد (${okCount})</option>
          </select>
        </div>
        ${consignmentsTableHtml()}
      </div>`;
  }

  async function addConsignment(form) {
    pfClearErrors(form);
    const sellerName = ($('#cnSellerName') || {}).value ? $('#cnSellerName').value.trim() : '';
    const phoneInput = $('#cnSellerPhone');
    const phoneRaw = phoneInput ? phoneInput.value.trim() : '';
    const itemInput = $('#cnItemName');
    const itemName = itemInput ? itemInput.value.trim() : '';
    const condition = $('#cnCondition') ? $('#cnCondition').value : '';
    const priceRaw = utils.toEnglishDigits((($('#cnPrice') || {}).value || '')).trim();

    let firstInvalid = null;
    const fail = (input, msg) => { pfFieldError(input, msg); if (!firstInvalid) firstInvalid = input; };

    if (sellerName.length < 3) fail($('#cnSellerName'), 'اكتب اسم البائع (3 أحرف على الأقل).');
    if (!utils.isValidEgyptPhone(phoneRaw)) fail(phoneInput, 'اكتب رقم واتساب مصري صحيح للبائع مثل 01012345678.');
    if (itemName.length < 2) fail(itemInput, 'اكتب اسم القطعة.');
    let price = null;
    if (priceRaw !== '') {
      const parsed = Number(priceRaw);
      if (!Number.isFinite(parsed) || parsed < 0 || parsed > 10000000) fail($('#cnPrice'), 'اكتب سعراً صحيحاً (0 أو أكثر) أو اتركه فارغاً.');
      else price = Math.round(parsed);
    }

    if (firstInvalid) {
      try { firstInvalid.focus(); firstInvalid.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (err) { /* تجاهل */ }
      const errEl = firstInvalid.closest('.field') && firstInvalid.closest('.field').querySelector('.field__error');
      Horus.ui.toast('error', 'راجع بيانات قطعة الوسيط', (errEl && errEl.textContent.trim()) || 'في حقول محتاجة تصحيح.');
      return;
    }

    const nowIso = new Date().toISOString();
    const item = Horus.consignment.normalize({
      id: utils.uid('cs'),
      sellerName,
      sellerPhone: utils.normalizePhone(phoneRaw, false),
      itemName,
      condition: condition || '',
      price,
      notes: '',
      status: 'available',
      source: 'admin',
      createdAt: nowIso,
      lastConfirmedAt: nowIso
    });

    const btn = form.querySelector('[data-admin-action="add-consignment"]');
    if (btn) { btn.disabled = true; btn.innerHTML = `${icon('refresh', '', 18)} جاري الإضافة…`; }
    const prev = JSON.parse(JSON.stringify(state.consignments || []));
    try {
      state.consignments = [item].concat(state.consignments || []);
      await repo.persistConsignments();
      Horus.ui.toast('success', 'تمت إضافة قطعة الوسيط', `«${item.itemName}» للبائع ${item.sellerName} — هنفكرك بالتأكيد بعد 15 يوم.`);
      renderDashboard();
    } catch (err) {
      state.consignments = prev;
      Horus.ui.toast('error', 'تعذر إضافة القطعة', (err && err.message) || 'حاول مرة أخرى.');
      renderDashboard();
    }
  }

  /** «تأكيد عبر واتساب»: يفتح شات البائع بالرسالة الجاهزة ويصفّر عداد الـ 15 يوم */
  function confirmConsignmentWhatsApp(id) {
    const item = (state.consignments || []).find((c) => c.id === id);
    if (!item) return;
    const prev = item.lastConfirmedAt;
    item.lastConfirmedAt = new Date().toISOString();
    repo.persistConsignments().then(() => {
      Horus.ui.toast('success', 'تم تسجيل التأكيد', `«${item.itemName}» — عداد الـ 15 يوم اتصفّر وهيظهر «متأكد (منذ 0 يوم)».`);
      renderDashboard();
    }).catch((err) => {
      item.lastConfirmedAt = prev;
      Horus.ui.toast('error', 'تعذر حفظ التأكيد', (err && err.message) || 'حاول مرة أخرى.');
      renderDashboard();
    });
  }

  function deleteConsignment(id) {
    const item = (state.consignments || []).find((c) => c.id === id);
    if (!item) return;
    confirmDialog({
      title: 'حذف القطعة من الوسيط؟',
      message: `سيتم حذف «${escapeHtml(item.itemName)}» للبائع ${escapeHtml(item.sellerName)} من قائمة الوسيط نهائياً (بعد ما اتباعت أو سحبها البائع). لا يمكن التراجع.`,
      confirmLabel: 'نعم، احذف / اتباعت',
      icon: 'trash',
      tone: 'danger',
      onConfirm: async () => {
        const prev = JSON.parse(JSON.stringify(state.consignments || []));
        try {
          state.consignments = (state.consignments || []).filter((c) => c.id !== id);
          await repo.persistConsignments();
          Horus.ui.toast('success', 'تم حذف القطعة من الوسيط', `«${item.itemName}» اتشالت من قائمة المتابعة.`);
          renderDashboard();
        } catch (err) {
          state.consignments = prev;
          Horus.ui.toast('error', 'تعذر حذف القطعة', (err && err.message) || 'حاول مرة أخرى.');
          renderDashboard();
        }
      }
    });
  }

  /* ============================================================
     تبويب الإعدادات
     ============================================================ */
  function shippingPreviewHtml(v) {
    const enabled = !!v.shippingEnabled;
    const products = state.products || [];
    const variableCount = products.filter((p) => Horus.shipping.normalizeProduct(p).variable).length;
    const fixedCount = products.length - variableCount;
    return `
      <h3>${icon('eye', '', 16)} معاينة ما يراه العميل في السلة</h3>
      ${enabled
        ? `<div class="shipping-preview__box">${icon('truck', '', 15)} الشحن <b>مفعّل</b> — تكلفة الشحن بتتحدد من إعدادات كل قطعة:<br>
            • <b>متغيرة</b> (${utils.toArabicDigits(variableCount)} ${variableCount === 1 ? 'قطعة' : 'قطع'}): تظهر «متغيرة (تُحدد حسب المحافظة)» ومش بتتضاف على الإجمالي.<br>
            • <b>سعر ثابت</b> (${utils.toArabicDigits(fixedCount)} ${fixedCount === 1 ? 'قطعة' : 'قطع'}): بتتضاف على إجمالي الطلب.<br>
            ستظهر للعميل خانات المحافظة والعنوان بالتفصيل.</div>`
        : `<div class="shipping-preview__box">${icon('store', '', 15)} الشحن <b>متوقف</b> — استلام مجاني من الفرع<br>${escapeHtml(v.pickupAddress || 'فرع حورس ستور')}</div>`}
      <p>${enabled
        ? 'رسالة واتساب الطلب هتذكر المحافظة والعنوان وتكلفة الشحن: «متغيرة (يتم تحديدها عند التواصل)» للقطع المتغيرة، أو المبلغ الثابت للقطع بسعر ثابت.'
        : 'خانات المحافظة والعنوان هتختفي تماماً من نموذج الحجز، ورسالة الطلب هتذكر الاستلام من الفرع.'}</p>`;
  }

  function settingsPanelHtml() {
    const s = state.settings || {};
    const previewValues = {
      shippingEnabled: !!s.shippingEnabled,
      pickupAddress: s.pickupAddress || ''
    };
    return `
      <div class="settings-grid">
        <div style="display:flex;flex-direction:column;gap:16px">
          <div class="panel-card">
            <div class="panel-card__head">
              <div>
                <h2>${icon('settings', '', 20)} إعدادات المتجر والشحن</h2>
                <p>تحكم في رقم واتساب المتجر، وتفعيل الشحن أو إيقافه، وبيانات الفرع. تكلفة الشحن نفسها بتتحدد لكل قطعة من نموذج المنتج (متغيرة أو سعر ثابت).</p>
              </div>
            </div>
            <div class="panel-card__body">
              <form id="settingsForm" class="settings-form" novalidate>
                <div class="field">
                  <label for="setWhatsapp">رقم واتساب المتجر (لاستقبال الطلبات) <span class="req">*</span></label>
                  <input id="setWhatsapp" name="whatsappNumber" type="tel" inputmode="tel" dir="ltr" style="text-align:left" placeholder="201012345678" value="${escapeHtml(s.whatsappNumber || '')}" maxlength="18">
                  <span class="field__hint">بالصيغة الدولية بدون + أو 00 — مثال: 201012345678. كل رسائل الحجز هتتبعت للرقم ده.</span>
                </div>

                <div class="switch-row ${s.shippingEnabled ? 'is-on' : ''}" data-shipping-row>
                  <div class="switch-row__text">
                    <strong>${icon('truck', '', 18)} تفعيل خدمة الشحن للمحافظات</strong>
                    <small id="setShippingHint">${s.shippingEnabled ? 'الشحن مفعّل — العميل يدخل المحافظة والعنوان، وتكلفة الشحن بتتحدد حسب نوع كل قطعة (متغيرة أو سعر ثابت).' : 'الشحن متوقف — العميل يستلم مجاناً من الفرع وتُخفى خانات الشحن.'}</small>
                  </div>
                  <label class="switch" aria-label="تفعيل أو إيقاف الشحن">
                    <input id="setShipping" name="shippingEnabled" type="checkbox" ${s.shippingEnabled ? 'checked' : ''}>
                    <span class="switch__track"></span>
                  </label>
                </div>

                <div class="form-grid">
                  <div class="field">
                    <label for="setHours">مواعيد العمل <small>تظهر للعميل</small></label>
                    <input id="setHours" name="storeHours" type="text" maxlength="120" placeholder="يومياً من 11 صباحاً حتى 10 مساءً" value="${escapeHtml(s.storeHours || '')}">
                  </div>
                  <div class="field field--full">
                    <label for="setPickup">عنوان الفرع (لاستلام المجاني) <span class="req">*</span></label>
                    <input id="setPickup" name="pickupAddress" type="text" maxlength="180" placeholder="فرع حورس ستور – 15 شارع عباس العقاد، مدينة نصر، القاهرة" value="${escapeHtml(s.pickupAddress || '')}">
                    <span class="field__hint">يظهر في نموذج الحجز عند إيقاف الشحن، وفي رسالة واتساب، وأسفل الموقع.</span>
                  </div>
                  <div class="field field--full">
                    <div class="delivery-note delivery-note--info">${icon('info', '', 17)}<div>لتحديد تكلفة شحن أي قطعة: افتح <b>المنتجات</b> ← تعديل القطعة ← قسم <b>الشحن</b>، واختر «متغيرة» أو «سعر ثابت» وحدد المبلغ.</div></div>
                  </div>
                </div>

                <div style="display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap">
                  <button type="button" class="btn btn--ghost" data-admin-action="reload-settings">${icon('refresh', '', 17)} استعادة القيم المحفوظة</button>
                  <button type="button" class="btn btn--primary" id="settingsSaveBtn" data-admin-action="save-settings">${icon('save', '', 18)} حفظ الإعدادات</button>
                </div>
              </form>
            </div>
          </div>

          <div class="panel-card">
            <div class="panel-card__head">
              <div>
                <h2>${icon('lock', '', 20)} تغيير كلمة مرور لوحة التحكم</h2>
                <p>${isDefaultPassword() ? 'أنت تستخدم كلمة المرور الافتراضية — يُنصح بتغييرها الآن.' : 'كلمة المرور الحالية مخصصة لك ومحفوظة بصيغة مشفرة (SHA-256).'}</p>
              </div>
            </div>
            <div class="panel-card__body">
              <form id="passwordForm" class="settings-form" novalidate>
                <div class="form-grid">
                  <div class="field">
                    <label for="setNewPass">كلمة المرور الجديدة <span class="req">*</span></label>
                    <input id="setNewPass" name="newPassword" type="password" autocomplete="new-password" placeholder="6 أحرف على الأقل" maxlength="64">
                  </div>
                  <div class="field">
                    <label for="setConfirmPass">تأكيد كلمة المرور <span class="req">*</span></label>
                    <input id="setConfirmPass" name="confirmPassword" type="password" autocomplete="new-password" placeholder="أعد كتابة كلمة المرور" maxlength="64">
                  </div>
                </div>
                <div style="display:flex;justify-content:flex-end">
                  <button type="button" class="btn btn--ghost" id="passwordSaveBtn" data-admin-action="save-password">${icon('lock', '', 17)} تحديث كلمة المرور</button>
                </div>
              </form>
            </div>
          </div>
        </div>

        <div class="settings-aside">
          <div class="shipping-preview" id="shippingPreview">${shippingPreviewHtml(previewValues)}</div>

          <div class="panel-card">
            <div class="panel-card__head"><div><h2>${icon('layers', '', 19)} النسخ الاحتياطي</h2><p>احفظ نسخة من بيانات المتجر أو استعدها في أي وقت.</p></div></div>
            <div class="panel-card__body" style="display:flex;flex-direction:column;gap:8px">
              <button type="button" class="btn btn--ghost btn--block" data-admin-action="export">${icon('upload', '', 17)} تصدير نسخة احتياطية (JSON)</button>
              <button type="button" class="btn btn--ghost btn--block" data-admin-action="import">${icon('save', '', 17)} استيراد نسخة احتياطية</button>
              <input type="file" id="adminImportInput" accept="application/json,.json" hidden>
              <span class="field__hint">النسخة تشمل المنتجات والطلبات وقطع «بيع بالوسيط» والإعدادات. الاستيراد يستبدل كل البيانات الحالية.</span>
            </div>
          </div>

          <div class="danger-zone">
            <h3>${icon('alert-triangle', '', 17)} منطقة الخطر</h3>
            <p>إعادة تعيين المتجر ترجّع البيانات التجريبية الافتراضية (6 قطع، بدون طلبات، قطع وسيط تجريبية، الإعدادات وكلمة المرور الافتراضية) وتحذف كل التعديلات.</p>
            <button type="button" class="btn btn--danger-soft btn--block" data-admin-action="reset-data">${icon('refresh', '', 17)} إعادة تعيين بيانات المتجر</button>
          </div>
        </div>
      </div>`;
  }

  function updateShippingPreviewFromForm() {
    const box = $('#shippingPreview');
    if (!box) return;
    box.innerHTML = shippingPreviewHtml({
      shippingEnabled: !!($('#setShipping') && $('#setShipping').checked),
      pickupAddress: ($('#setPickup') || {}).value || ''
    });
  }

  async function saveSettingsForm(form) {
    pfClearErrors(form || $('#settingsForm'));
    const waInput = $('#setWhatsapp');
    const pickupInput = $('#setPickup');
    const hoursInput = $('#setHours');
    const shippingOn = !!($('#setShipping') && $('#setShipping').checked);

    const wa = utils.normalizePhone(waInput ? waInput.value : '', true);
    const pickup = pickupInput ? pickupInput.value.trim() : '';
    const hours = hoursInput ? hoursInput.value.trim() : '';

    let firstInvalid = null;
    const fail = (input, msg) => { pfFieldError(input, msg); if (!firstInvalid) firstInvalid = input; };

    if (!/^20\d{10,11}$/.test(wa)) {
      fail(waInput, 'اكتب رقم واتساب صحيح بالصيغة الدولية، مثال: 201012345678.');
    }
    if (pickup.length < 5) fail(pickupInput, 'اكتب عنوان الفرع بشكل واضح.');

    if (firstInvalid) {
      try { firstInvalid.focus(); } catch (err) { /* تجاهل */ }
      const errEl = firstInvalid.closest('.field') && firstInvalid.closest('.field').querySelector('.field__error');
      Horus.ui.toast('error', 'راجع الإعدادات', (errEl && errEl.textContent.trim()) || 'في حقول محتاجة تصحيح.');
      return;
    }

    const prev = JSON.parse(JSON.stringify(state.settings));
    const btn = $('#settingsSaveBtn');
    if (btn) { btn.disabled = true; btn.innerHTML = `${icon('refresh', '', 18)} جاري الحفظ…`; }
    try {
      state.settings = Object.assign({}, state.settings, {
        whatsappNumber: wa,
        shippingEnabled: shippingOn,
        pickupAddress: pickup,
        storeHours: hours
      });
      await repo.persistSettings();
      Horus.ui.toast('success', 'تم حفظ إعدادات المتجر', shippingOn ? 'الشحن مفعّل — تكلفة الشحن بتتحدد من إعدادات كل قطعة (متغيرة أو سعر ثابت).' : 'الشحن متوقف — الاستلام متاح مجاناً من الفرع.');
      syncStore();
      renderDashboard();
    } catch (err) {
      state.settings = prev;
      Horus.ui.toast('error', 'تعذر حفظ الإعدادات', (err && err.message) || 'حاول مرة أخرى.');
      renderDashboard();
    }
  }

  async function savePasswordForm() {
    pfClearErrors($('#passwordForm'));
    const newInput = $('#setNewPass');
    const confirmInput = $('#setConfirmPass');
    const p1 = newInput ? newInput.value : '';
    const p2 = confirmInput ? confirmInput.value : '';
    if (p1.length < 6) {
      pfFieldError(newInput, 'كلمة المرور يجب أن تكون 6 أحرف على الأقل.');
      if (newInput) newInput.focus();
      return;
    }
    if (p1 !== p2) {
      pfFieldError(confirmInput, 'كلمتا المرور غير متطابقتين.');
      if (confirmInput) confirmInput.focus();
      return;
    }
    if (utils.sha256(p1) === state.settings.adminPasswordHash) {
      Horus.ui.toast('info', 'كلمة المرور كما هي', 'اختر كلمة مرور جديدة مختلفة عن الحالية.');
      return;
    }
    const prevHash = state.settings.adminPasswordHash;
    const newHash = utils.sha256(p1);
    state.settings.adminPasswordHash = newHash;
    try {
      await repo.persistSettings();
      // التأكد من وصول كلمة المرور الجديدة إلى Firestore قبل إظهار رسالة النجاح
      const db = Horus.db || (window.firebase && typeof firebase.firestore === 'function' ? firebase.firestore() : null);
      if (db) {
        const snap = await db.collection('settings').doc('1').get();
        const raw = snap && snap.exists ? (snap.data() || {}) : {};
        const saved = (raw.settings && typeof raw.settings === 'object' && !raw.adminPasswordHash) ? raw.settings : raw;
        if (!saved || saved.adminPasswordHash !== newHash) {
          throw new Error('لم يتم حفظ كلمة المرور في Firestore.');
        }
      }
      Horus.ui.toast('success', 'تم تغيير كلمة المرور', 'استخدم كلمة المرور الجديدة للدخول من أي جهاز أو متصفح.');
      renderDashboard();
    } catch (err) {
      state.settings.adminPasswordHash = prevHash;
      Horus.ui.toast('error', 'تعذر تغيير كلمة المرور', (err && err.message) || 'حاول مرة أخرى.');
    }
  }

  /* ----------------------------- النسخ الاحتياطي والاستعادة ----------------------------- */
  function exportBackup() {
    try {
      const payload = {
        app: 'horus-store',
        version: 2,
        exportedAt: new Date().toISOString(),
        products: state.products,
        orders: state.orders,
        consignments: state.consignments || [],
        settings: state.settings
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const d = new Date();
      const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
      a.href = url;
      a.download = `horus-store-backup-${stamp}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      Horus.ui.toast('success', 'تم تصدير النسخة الاحتياطية', 'هتلاقي الملف في مجلد التنزيلات.');
    } catch (err) {
      Horus.ui.toast('error', 'تعذر تصدير النسخة', (err && err.message) || 'حاول مرة أخرى.');
    }
  }

  function handleImportFile(fileInput) {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onerror = () => { Horus.ui.toast('error', 'تعذر قراءة الملف', 'جرّب ملفاً آخر.'); fileInput.value = ''; };
    reader.onload = () => {
      fileInput.value = '';
      let data;
      try {
        data = JSON.parse(String(reader.result || ''));
      } catch (err) {
        Horus.ui.toast('error', 'ملف غير صالح', 'الملف المختار ليس نسخة احتياطية بصيغة JSON صحيحة.');
        return;
      }
      if (!data || !Array.isArray(data.products) || (data.orders != null && !Array.isArray(data.orders)) || !data.settings || typeof data.settings !== 'object') {
        Horus.ui.toast('error', 'ملف غير متوافق', 'النسخة الاحتياطية يجب أن تحتوي على المنتجات والإعدادات.');
        return;
      }
      const productsCount = data.products.length;
      const ordersCount = Array.isArray(data.orders) ? data.orders.length : 0;
      const consignmentsCount = Array.isArray(data.consignments) ? data.consignments.length : 0;
      confirmDialog({
        title: 'استيراد النسخة الاحتياطية؟',
        message: `النسخة تحتوي على <b>${productsCount}</b> منتج و<b>${ordersCount}</b> طلب و<b>${consignmentsCount}</b> قطعة وسيط. سيتم استبدال جميع البيانات الحالية بالكامل.`,
        confirmLabel: 'نعم، استورد واستبدل البيانات',
        icon: 'upload',
        tone: 'warn',
        onConfirm: async () => {
          try {
            const baseSettings = Horus.createSeedData().settings;
            const mergedSettings = Object.assign({}, baseSettings, data.settings);
            if (!mergedSettings.adminPasswordHash) mergedSettings.adminPasswordHash = utils.sha256(Horus.DEFAULT_ADMIN_PASSWORD);
            const clean = {
              products: data.products.filter((p) => p && p.id && p.name).map((p) => {
                const merged = Object.assign({
                  category: 'cpu', condition: 'new', stock: 0, availability: 'available', warranty: '',
                  price: 0, oldPrice: null, shippingType: 'variable', shippingCost: 0, image: '', imageFit: 'contain', specs: [], createdAt: new Date().toISOString()
                }, p);
                const ship = Horus.shipping.normalizeProduct(merged);
                merged.shippingType = ship.type;
                merged.shippingCost = ship.cost;
                return merged;
              }),
              orders: Array.isArray(data.orders) ? data.orders.filter((o) => o && o.id) : [],
              consignments: (Array.isArray(data.consignments) ? data.consignments : [])
                .filter((c) => c && (c.itemName || c.sellerName))
                .map((c) => Horus.consignment.normalize(c)),
              settings: mergedSettings
            };
            await Horus.db.reset(clean);
            state.products = clean.products;
            state.orders = clean.orders;
            state.consignments = clean.consignments;
            state.settings = clean.settings;
            Horus.ui.closeModal(true);
            Horus.ui.toast('success', 'تم استيراد النسخة الاحتياطية', 'كل البيانات اتحدثت بنجاح.');
            ui.authed = sessionGet();
            syncStore();
            renderDashboard();
          } catch (err) {
            Horus.ui.toast('error', 'تعذر استيراد النسخة', (err && err.message) || 'تأكد من صحة الملف.');
          }
        }
      });
    };
    reader.readAsText(file, 'utf-8');
  }

  function resetStoreData() {
    confirmDialog({
      title: 'إعادة تعيين بيانات المتجر؟',
      message: 'سيتم حذف <b>كل المنتجات المضافة، وكل الطلبات، وكل قطع «بيع بالوسيط»، وكل الإعدادات المخصصة</b> واستعادة البيانات التجريبية الافتراضية (6 قطع، بدون طلبات، قطع وسيط تجريبية، كلمة المرور الافتراضية). لا يمكن التراجع عن هذا الإجراء.',
      confirmLabel: 'نعم، أعد تعيين كل شيء',
      icon: 'alert-triangle',
      tone: 'danger',
      onConfirm: async () => {
        try {
          await repo.resetAll();
          Horus.ui.closeModal(true);
          ui.ordersSearch = ''; ui.productsSearch = ''; ui.ordersStatus = 'all';
          ui.productsCategory = 'all'; ui.productsCondition = 'all'; ui.productsStock = 'all';
          ui.consignmentsFilter = 'all';
          Horus.ui.toast('success', 'تمت إعادة التعيين', 'رجعت البيانات التجريبية الافتراضية وكلمة المرور: horus2026.');
          syncStore();
          renderDashboard();
        } catch (err) {
          Horus.ui.toast('error', 'تعذر إعادة التعيين', (err && err.message) || 'حاول مرة أخرى.');
        }
      }
    });
  }

  /* ============================================================
     ربط الأحداث
     ============================================================ */
  function bindAdminEvents() {
    const root = $('#adminApp');
    if (!root) return;

    root.addEventListener('click', (e) => {
      const tabBtn = e.target.closest('[data-admin-tab]');
      if (tabBtn) {
        ui.tab = tabBtn.getAttribute('data-admin-tab') || 'orders';
        renderDashboard();
        return;
      }

      const actionEl = e.target.closest('[data-admin-action]');
      if (actionEl) {
        const action = actionEl.getAttribute('data-admin-action');
        if (action === 'exit') { exitToStore(); return; }
        if (action === 'logout') { handleLogout(); return; }
        if (action === 'login') { handleLogin(); return; }
        if (action === 'save-settings') { saveSettingsForm($('#settingsForm')); return; }
        if (action === 'save-password') { savePasswordForm(); return; }
        if (action === 'toggle-password') {
          const pwd = $('#adminPassword');
          if (pwd) {
            const show = pwd.type === 'password';
            pwd.type = show ? 'text' : 'password';
            actionEl.innerHTML = icon(show ? 'eye-off' : 'eye', '', 18);
            pwd.focus();
          }
          return;
        }
        if (action === 'add-product') { openProductForm(null); return; }
        if (action === 'add-consignment') { const cf = $('#consignmentForm'); if (cf) addConsignment(cf); return; }
        if (action === 'export') { exportBackup(); return; }
        if (action === 'import') { const inp = $('#adminImportInput'); if (inp) inp.click(); return; }
        if (action === 'reset-data') { resetStoreData(); return; }
        if (action === 'reload-settings') { renderDashboard(); Horus.ui.toast('info', 'تم استرجاع القيم المحفوظة', 'أي تعديلات غير محفوظة تم تجاهلها.'); return; }
      }

      const editBtn = e.target.closest('[data-product-edit]');
      if (editBtn) { openProductForm(editBtn.getAttribute('data-product-edit')); return; }

      const delBtn = e.target.closest('[data-product-delete]');
      if (delBtn) { deleteProduct(delBtn.getAttribute('data-product-delete')); return; }

      const viewBtn = e.target.closest('[data-order-view]');
      if (viewBtn) { openOrderDetails(viewBtn.getAttribute('data-order-view')); return; }

      const delOrderBtn = e.target.closest('[data-order-delete]');
      if (delOrderBtn) { deleteOrder(delOrderBtn.getAttribute('data-order-delete')); return; }

      // «تأكيد عبر واتساب»: نسيبه يفتح رابط واتساب في تاب جديد وبنصفّر العداد في نفس الوقت
      const confirmCsBtn = e.target.closest('[data-consignment-confirm]');
      if (confirmCsBtn) { confirmConsignmentWhatsApp(confirmCsBtn.getAttribute('data-consignment-confirm')); return; }

      const delCsBtn = e.target.closest('[data-consignment-delete]');
      if (delCsBtn) { deleteConsignment(delCsBtn.getAttribute('data-consignment-delete')); return; }
    });

    root.addEventListener('change', (e) => {
      const t = e.target;
      if (!t) return;

      if (t.id === 'setShipping') {
        const row = $('[data-shipping-row]');
        const hint = $('#setShippingHint');
        if (row) row.classList.toggle('is-on', t.checked);
        if (hint) hint.textContent = t.checked
          ? 'الشحن مفعّل — العميل يدخل المحافظة والعنوان، وتكلفة الشحن بتتحدد حسب نوع كل قطعة (متغيرة أو سعر ثابت).'
          : 'الشحن متوقف — العميل يستلم مجاناً من الفرع وتُخفى خانات الشحن.';
        updateShippingPreviewFromForm();
        return;
      }

      if (t.id === 'admConsignmentsFilter') { ui.consignmentsFilter = t.value; renderPanel(); return; }

      if (t.id === 'adminImportInput') { handleImportFile(t); return; }

      if (t.id === 'pfImageFit') {
        if (ui.pf) { ui.pf.imageFit = t.value === 'cover' ? 'cover' : 'contain'; pfUpdatePreview(); }
        return;
      }

      if (t.id === 'pfImageFile') { handleProductImageUpload(t); return; }

      if (t.hasAttribute('data-order-status')) {
        changeOrderStatus(t.getAttribute('data-order-status'), t.value);
        return;
      }

      if (t.hasAttribute('data-stock-input')) {
        changeProductStock(t.getAttribute('data-stock-input'), t.value);
        return;
      }

      if (t.hasAttribute('data-product-availability')) {
        changeProductAvailability(t.getAttribute('data-product-availability'), t.value);
        return;
      }

      if (t.id === 'admOrdersStatus') {
        ui.ordersStatus = t.value;
        renderPanel();
        return;
      }

      if (t.id === 'admProductsCategory') { ui.productsCategory = t.value; renderPanel(); return; }
      if (t.id === 'admProductsCondition') { ui.productsCondition = t.value; renderPanel(); return; }
      if (t.id === 'admProductsStock') { ui.productsStock = t.value; renderPanel(); return; }
    });

    root.addEventListener('input', (e) => {
      const t = e.target;
      if (!t) return;
      if (t.id === 'admOrdersSearch') { ui.ordersSearch = t.value; refreshOrdersTable(); return; }
      if (t.id === 'admProductsSearch') { ui.productsSearch = t.value; refreshProductsTable(); return; }
      if (t.id === 'pfImageUrl') { handlePfImageUrlInput(t); return; }
      if (t.id === 'setPickup') { updateShippingPreviewFromForm(); return; }
      if (t.closest && t.closest('.field.has-error')) {
        const field = t.closest('.field.has-error');
        field.classList.remove('has-error');
        const err = field.querySelector('.field__error');
        if (err) err.remove();
      }
      if (t.id === 'adminPassword' && ui.loginError) {
        ui.loginError = '';
        const field = t.closest('.field');
        if (field) { field.classList.remove('has-error'); const err = field.querySelector('.field__error'); if (err) err.remove(); }
      }
    });

    root.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      const t = e.target;
      if (!t || !t.closest) return;
      if (t.closest('#adminLoginForm')) {
        e.preventDefault();
        handleLogin();
        return;
      }
      if (t.closest('#settingsForm') && t.tagName === 'INPUT') {
        e.preventDefault();
        saveSettingsForm(t.closest('#settingsForm'));
        return;
      }
      if (t.closest('#passwordForm') && t.tagName === 'INPUT') {
        e.preventDefault();
        savePasswordForm();
        return;
      }
      if (t.closest('#consignmentForm') && t.tagName === 'INPUT') {
        e.preventDefault();
        addConsignment(t.closest('#consignmentForm'));
      }
    });

    root.addEventListener('submit', (e) => {
      const form = e.target;
      if (!form) return;
      e.preventDefault();
      if (form.id === 'adminLoginForm') { handleLogin(); return; }
      if (form.id === 'settingsForm') { saveSettingsForm(form); return; }
      if (form.id === 'passwordForm') { savePasswordForm(); return; }
      if (form.id === 'consignmentForm') { addConsignment(form); return; }
    });

    // أحداث النوافذ الخاصة بلوحة التحكم (نموذج المنتج)
    const modalRoot = $('#modalRoot');
    if (modalRoot) {
      modalRoot.addEventListener('click', (e) => {
        if (e.target.closest('[data-pf-submit]')) {
          const form = $('#productForm');
          if (form) saveProductForm(form);
          return;
        }
        const pfBtn = e.target.closest('[data-pf-action]');
        if (!pfBtn || !ui.pf) return;
        const action = pfBtn.getAttribute('data-pf-action');
        if (action === 'clear-image') {
          ui.pf.image = '';
          const urlInput = $('#pfImageUrl');
          if (urlInput) urlInput.value = '';
          pfUpdatePreview();
        }
      });
      const clearModalFieldError = (target) => {
        const field = target && target.closest ? target.closest('.field.has-error') : null;
        if (!field) return;
        field.classList.remove('has-error');
        const err = field.querySelector('.field__error');
        if (err) err.remove();
      };
      modalRoot.addEventListener('change', (e) => {
        if (!e.target) return;
        clearModalFieldError(e.target);
        if (e.target.id === 'pfImageFit' && ui.pf) {
          ui.pf.imageFit = e.target.value === 'cover' ? 'cover' : 'contain';
          pfUpdatePreview();
        }
        if (e.target.id === 'pfImageFile') handleProductImageUpload(e.target);
        // نموذج المنتج: إظهار/إخفاء حقل قيمة الشحن الثابتة حسب اختيار «متغيرة / سعر ثابت»
        if (e.target.id === 'pfShippingType') {
          const field = $('#pfShippingCostField');
          const input = $('#pfShippingCost');
          const isFixed = e.target.value === 'fixed';
          if (field) field.hidden = !isFixed;
          if (input && isFixed) {
            try { input.focus(); } catch (err) { /* تجاهل */ }
          }
        }
      });
      modalRoot.addEventListener('input', (e) => {
        clearModalFieldError(e.target);
      });
      modalRoot.addEventListener('submit', (e) => {
        if (e.target && e.target.id === 'productForm') {
          e.preventDefault();
          saveProductForm(e.target);
        }
      });
    }
  }

  /* ============================================================
     التوجيه والإقلاع
     ============================================================ */
  function handleHash() {
    if (isAdminUrl() && !sessionGet()) {
      // #{admin} بدون جلسة → نظهر شاشة الدخول ولا نخفي اللوحة (بما إن open() باشل-task دي Already)
      if (!ui.authed) return;
      open();
    }
    if (isAdminUrl() && sessionGet()) {
      if (!ui.open) open();
    } else if (ui.open && ui.authed) {
      ui.open = false;
      const store = $('#storeApp');
      const adminApp = $('#adminApp');
      if (adminApp) adminApp.hidden = true;
      if (store) store.hidden = false;
      document.body.classList.remove('admin-open');
      document.title = 'حورس ستور';
      if (Horus.app) {
        Horus.app.updateDrawerAfterExternalChange();
        Horus.app.refreshStore();
      }
      window.scrollTo(0, 0);
    }
  }

  function initAdmin() {
    ui.authed = sessionGet();
    bindAdminEvents();
    window.addEventListener('hashchange', handleHash);
    if (isAdminUrl()) {
      if (sessionGet()) open();
      else {
        // #{admin} بدون جلسة → نظهر شاشة الدخول بدلاً من redirect
        open();
      }
    }
  }

  Horus.admin = {
    open,
    close,
    exitToStore,
    isOpen: () => ui.open,
    render: renderDashboard
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAdmin);
  } else {
    initAdmin();
  }
})();
