/* ============================================================
   حورس ستور – عناصر الواجهة المشتركة (تنبيهات، نوافذ، أيقونات)
   ============================================================ */
(function () {
  'use strict';

  const Horus = (window.Horus = window.Horus || {});
  const utils = Horus.utils;

  /* ----------------------------- تهيئة الأيقونات الثابتة ----------------------------- */
  function hydrate(root) {
    const scope = root || document;
    scope.querySelectorAll('[data-icon]').forEach((el) => {
      const name = el.getAttribute('data-icon');
      const size = Number(el.getAttribute('data-icon-size')) || 20;
      el.innerHTML = Horus.icon(name, el.getAttribute('data-icon-class') || '', size);
      el.removeAttribute('data-icon');
      el.classList.add('icon-slot');
    });
    scope.querySelectorAll('[data-brand-mark]').forEach((el) => {
      const size = Number(el.getAttribute('data-brand-mark')) || 46;
      el.innerHTML = Horus.brandMark(size);
      el.removeAttribute('data-brand-mark');
    });
  }

  /* ----------------------------- قفل تمرير الصفحة ----------------------------- */
  let lockCount = 0;
  function lockScroll() {
    lockCount += 1;
    document.body.classList.add('no-scroll');
  }
  function unlockScroll() {
    lockCount = Math.max(0, lockCount - 1);
    if (lockCount === 0) document.body.classList.remove('no-scroll');
  }

  /* ----------------------------- التنبيهات ----------------------------- */
  const TOAST_META = {
    success: { icon: 'check-circle', title: 'تم بنجاح' },
    error: { icon: 'alert-circle', title: 'حدث خطأ' },
    info: { icon: 'info', title: 'معلومة' },
    warn: { icon: 'alert-triangle', title: 'تنبيه' }
  };

  function toast(type, title, message, options) {
    const root = document.getElementById('toastRoot');
    if (!root) return;
    const kind = TOAST_META[type] ? type : 'info';
    const meta = TOAST_META[kind];
    const el = document.createElement('div');
    el.className = `toast toast--${kind}`;
    el.setAttribute('role', kind === 'error' ? 'alert' : 'status');
    el.innerHTML = `
      <span class="toast__icon">${Horus.icon(meta.icon, '', 18)}</span>
      <div class="toast__content">
        <strong>${utils.escapeHtml(title || meta.title)}</strong>
        ${message ? `<span>${utils.escapeHtml(message)}</span>` : ''}
      </div>
      <button type="button" class="toast__close" aria-label="إغلاق التنبيه">${Horus.icon('x', '', 15)}</button>
    `;
    const remove = () => {
      if (!el.isConnected || el.classList.contains('is-leaving')) return;
      el.classList.add('is-leaving');
      setTimeout(() => el.remove(), 280);
    };
    el.querySelector('.toast__close').addEventListener('click', remove);
    root.appendChild(el);
    while (root.children.length > 4) root.firstElementChild.remove();
    const duration = (options && options.duration) || (kind === 'error' ? 6000 : 3800);
    setTimeout(remove, duration);
  }

  /* ----------------------------- النوافذ المنبثقة ----------------------------- */
  const modalState = { open: false, lastFocus: null, onClose: null, layer: null, previousOverflow: '' };

  function getModalLayer() {
    return document.querySelector('#modalRoot .modal-layer');
  }

  /**
   * فتح نافذة منبثقة
   * @param {string} innerHtml محتوى .modal بالكامل (بدون الغلاف)
   * @param {{size?: string, label?: string, onClose?: Function}} options
   */
  function openModal(innerHtml, options) {
    const opts = options || {};
    const root = document.getElementById('modalRoot');
    if (!root) return;
    if (modalState.open) closeModal(true);

    modalState.lastFocus = document.activeElement;
    modalState.onClose = opts.onClose || null;

    const layer = document.createElement('div');
    layer.className = 'modal-layer';
    layer.innerHTML = `<div class="modal ${opts.size ? `modal--${opts.size}` : ''}" role="dialog" aria-modal="true" aria-label="${utils.escapeHtml(opts.label || 'نافذة')}" tabindex="-1">${innerHtml}</div>`;
    root.appendChild(layer);
    modalState.layer = layer;
    modalState.open = true;
    lockScroll();

    layer.addEventListener('mousedown', (e) => {
      if (e.target === layer) closeModal();
    });
    layer.querySelectorAll('[data-modal-close]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal());
    });

    const focusTarget = layer.querySelector('[data-autofocus]') || layer.querySelector('input:not([type="hidden"]):not([type="file"]), select, textarea, button.btn--primary, button');
    setTimeout(() => {
      try {
        if (focusTarget && focusTarget.isConnected) focusTarget.focus({ preventScroll: true });
        else layer.querySelector('.modal').focus({ preventScroll: true });
      } catch (err) { /* تجاهل */ }
    }, 40);
  }

  function closeModal(silent) {
    if (!modalState.open) return;
    const layer = modalState.layer;
    const onClose = modalState.onClose;
    modalState.open = false;
    modalState.layer = null;
    modalState.onClose = null;
    if (layer) layer.remove();
    unlockScroll();
    if (!silent && typeof onClose === 'function') {
      try { onClose(); } catch (err) { console.error(err); }
    }
    if (modalState.lastFocus && modalState.lastFocus.isConnected) {
      try { modalState.lastFocus.focus({ preventScroll: true }); } catch (err) { /* تجاهل */ }
    }
    modalState.lastFocus = null;
  }

  function isModalOpen() {
    return modalState.open;
  }

  /* ----------------------------- حبس التركيز داخل النوافذ ----------------------------- */
  function getTopLayer() {
    const modal = getModalLayer();
    if (modal) return modal;
    const drawer = document.getElementById('cartDrawer');
    if (drawer && drawer.classList.contains('is-open')) return drawer;
    return null;
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (modalState.open) { e.preventDefault(); closeModal(); return; }
      const drawer = document.getElementById('cartDrawer');
      if (drawer && drawer.classList.contains('is-open')) {
        e.preventDefault();
        if (Horus.app && typeof Horus.app.closeDrawer === 'function') Horus.app.closeDrawer();
        return;
      }
    }
    if (e.key === 'Tab') {
      const layer = getTopLayer();
      if (!layer) return;
      const focusables = Array.from(layer.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'))
        .filter((el) => el.offsetParent !== null || el === document.activeElement);
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && (document.activeElement === first || !layer.contains(document.activeElement))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (document.activeElement === last || !layer.contains(document.activeElement))) {
        e.preventDefault();
        first.focus();
      }
    }
  });

  Horus.hydrate = hydrate;
  Horus.ui = {
    hydrate,
    toast,
    openModal,
    closeModal,
    isModalOpen,
    lockScroll,
    unlockScroll
  };
})();
