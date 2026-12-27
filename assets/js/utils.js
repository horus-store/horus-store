/* ============================================================
   حورس ستور – أدوات مساعدة عامة
   ============================================================ */
(function () {
  'use strict';

  const Horus = (window.Horus = window.Horus || {});

  const AR_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  const DAY_MS = 24 * 60 * 60 * 1000;

  /** تحويل الأرقام العربية إلى إنجليزية */
  function toEnglishDigits(value) {
    return String(value == null ? '' : value)
      .replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)))
      .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
  }

  /** تحويل الأرقام إلى أرقام عربية (للاستخدام في النصوص الجمالية) */
  function toArabicDigits(value) {
    return String(value == null ? '' : value).replace(/\d/g, (d) => AR_DIGITS[Number(d)]);
  }

  /** تنسيق رقم كسعر بالجنيه المصري */
  function formatEGP(value) {
    const num = Number(value) || 0;
    const formatted = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(num);
    return `${formatted} ج.م`;
  }

  /** تنسيق رقم بدون عملة */
  function formatNumber(value) {
    return new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(Number(value) || 0);
  }

  /** تنسيق التاريخ والوقت بالعربية */
  function formatDate(iso, options) {
    try {
      const date = iso ? new Date(iso) : new Date();
      if (Number.isNaN(date.getTime())) return '—';
      return new Intl.DateTimeFormat('ar-EG-u-nu-latn', Object.assign({
        day: 'numeric', month: 'short', year: 'numeric'
      }, options || {})).format(date);
    } catch (err) {
      return '—';
    }
  }

  function formatDateTime(iso) {
    return formatDate(iso, { hour: '2-digit', minute: '2-digit' });
  }

  /** نسبة الخصم */
  function discountPercent(price, oldPrice) {
    const p = Number(price) || 0;
    const o = Number(oldPrice) || 0;
    if (o <= p || o <= 0) return 0;
    return Math.round(((o - p) / o) * 100);
  }

  function clamp(num, min, max) {
    return Math.min(Math.max(num, min), max);
  }

  /** تنظيف النصوص من وسوم HTML */
  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /** تطبيع النص العربي للبحث */
  function normalizeArabic(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
      .replace(/[أإآٱ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/ة/g, 'ه')
      .replace(/ؤ/g, 'و')
      .replace(/ئ/g, 'ي')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /** تطبيع رقم الهاتف المصري للاستخدام مع واتساب */
  function normalizePhone(raw, forWhatsApp) {
    let d = toEnglishDigits(raw).replace(/\D/g, '');
    if (!d) return '';
    if (d.startsWith('00')) d = d.slice(2);
    if (d.startsWith('0')) {
      if (forWhatsApp !== false) d = '20' + d.slice(1);
    } else if (forWhatsApp !== false && d.length === 10 && d.startsWith('1')) {
      d = '20' + d;
    }
    return d;
  }

  /** التحقق من صحة رقم الهاتف المصري (موبايل) */
  function isValidEgyptPhone(raw) {
    const digits = normalizePhone(raw, true);
    return /^201[0125]\d{8}$/.test(digits);
  }

  /** رابط واتساب */
  function whatsappUrl(phone, message) {
    const number = normalizePhone(phone, true);
    const text = encodeURIComponent(message || '');
    return `https://wa.me/${number}${text ? `?text=${text}` : ''}`;
  }

  /** صورة آمنة */
  function safeImageUrl(url) {
    const fallback = 'assets/images/products/placeholder.svg';
    const value = String(url || '').trim();
    if (!value) return fallback;
    if (/^data:image\/(png|jpe?g|webp|gif|avif);base64,/i.test(value)) return value;
    if (/^(https?:\/\/|assets\/|\.\/)/i.test(value)) return value;
    return fallback;
  }

  /** تأخير بسيط */
  function debounce(fn, wait) {
    let timer = null;
    return function debounced() {
      const args = arguments;
      const ctx = this;
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(ctx, args), wait);
    };
  }

  /** توليد معرف محلي */
  function uid(prefix) {
    const random = Math.random().toString(36).slice(2, 8);
    return `${prefix || 'id'}-${Date.now().toString(36)}-${random}`;
  }

  /**
   * SHA-256 (تنفيذ JavaScript خالص ليعمل حتى بدون سياق آمن)
   * يُستخدم لتخزين كلمة مرور لوحة التحكم بصيغة hash وليس نصاً صريحاً.
   */
  function sha256(message) {
    const K = [
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
    ];
    const H = [
      0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
      0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
    ];
    const bytes = new TextEncoder().encode(String(message == null ? '' : message));
    const bitLen = bytes.length * 8;
    const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
    const data = new Uint8Array(paddedLen);
    data.set(bytes);
    data[bytes.length] = 0x80;
    const view = new DataView(data.buffer);
    view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
    view.setUint32(paddedLen - 4, bitLen >>> 0, false);

    const rotr = (x, n) => (x >>> n) | (x << (32 - n));
    const w = new Uint32Array(64);

    for (let offset = 0; offset < paddedLen; offset += 64) {
      for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4, false);
      for (let i = 16; i < 64; i++) {
        const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      let [a, b, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) {
        const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        const ch = (e & f) ^ (~e & g);
        const t1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
        const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0;
        d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0;
      H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
      H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0;
      H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
    }
    return H.map((x) => x.toString(16).padStart(8, '0')).join('');
  }

  /** تحويل عنوان URL إلى نص مقروء للبحث */
  function stripHtml(html) {
    const tmp = document.createElement('div');
    tmp.innerHTML = html;
    return tmp.textContent || tmp.innerText || '';
  }

  function serializeForm(form) {
    const data = {};
    new FormData(form).forEach((value, key) => {
      data[key] = typeof value === 'string' ? value.trim() : value;
    });
    return data;
  }

  /* ============================================================
     الشحن المتغير / الثابت
     ------------------------------------------------------------
     • «متغيرة» (الافتراضي): التكلفة تُحدد حسب المحافظة عند التواصل،
       ومفيش أي مبلغ شحن بيتضاف على إجمالي الطلب.
     • «سعر ثابت»: مبلغ محدد يُضاف مرة واحدة على إجمالي الطلب لكل قطعة.
     ============================================================ */
  const SHIPPING_VARIABLE_STOREFRONT = 'متغيرة (تُحدد حسب المحافظة)';
  const SHIPPING_VARIABLE_WA = 'متغيرة (يتم تحديدها عند التواصل)';

  /** تطبيع شحن القطعة → { type: 'variable'|'fixed', cost: number, variable: boolean } */
  function normalizeProductShipping(product) {
    const p = product || {};
    const type = p.shippingType === 'fixed' ? 'fixed' : 'variable';
    const cost = type === 'fixed' ? Math.max(0, Number(p.shippingCost) || 0) : 0;
    return { type, cost, variable: type === 'variable' };
  }

  /** نص شحن القطعة للعرض في المتجر */
  function productShippingLabel(product) {
    const ship = normalizeProductShipping(product);
    if (ship.variable) return SHIPPING_VARIABLE_STOREFRONT;
    return ship.cost > 0 ? formatEGP(ship.cost) : 'مجاني';
  }

  /** نص شحن القطعة لرسائل واتساب */
  function productShippingWaLabel(product) {
    const ship = normalizeProductShipping(product);
    if (ship.variable) return SHIPPING_VARIABLE_WA;
    return ship.cost > 0 ? formatEGP(ship.cost) : 'مجاني';
  }

  /**
   * ملخص شحن الطلب (يدعم الطلبات الجديدة والقديمة المحفوظة بتكلفة شحن ثابتة عامة)
   * mode: 'pickup' (استلام من الفرع) | 'variable' | 'fixed' | 'mixed'
   */
  function orderShippingSummary(order) {
    const o = order || {};
    if (!o.shippingEnabled) {
      return {
        mode: 'pickup', variable: false, fixedCost: 0, fixedLabel: 'مجاني', shortLabel: 'استلام من الفرع',
        rows: [{ label: 'الاستلام من الفرع', value: 'مجاني', variable: false }]
      };
    }
    const items = Array.isArray(o.items) ? o.items : [];
    let hasVariable = o.shippingVariable === true;
    let hasFixedItem = false;
    items.forEach((item) => {
      if (item && item.shippingType === 'variable') hasVariable = true;
      else if (item && item.shippingType === 'fixed') hasFixedItem = true;
    });
    const fixedCost = Math.max(0, Number(o.shippingCost) || 0);
    // الطلبات القديمة (قطع بدون shippingType): الشحن كان ثابتاً ويُضاف على الإجمالي
    const hasFixed = hasFixedItem || !hasVariable || fixedCost > 0;
    const fixedLabel = fixedCost > 0 ? formatEGP(fixedCost) : 'مجاني';
    if (hasVariable && hasFixed) {
      return {
        mode: 'mixed', variable: true, fixedCost, fixedLabel, shortLabel: `شحن ${fixedLabel} + متغير`,
        rows: [
          { label: 'تكلفة الشحن (قطع بسعر ثابت)', value: fixedLabel, variable: false },
          { label: 'تكلفة الشحن (قطع بسعر متغير)', value: SHIPPING_VARIABLE_STOREFRONT, variable: true }
        ]
      };
    }
    if (hasVariable) {
      return {
        mode: 'variable', variable: true, fixedCost: 0, fixedLabel: 'مجاني', shortLabel: 'شحن متغير',
        rows: [{ label: 'تكلفة الشحن', value: SHIPPING_VARIABLE_STOREFRONT, variable: true }]
      };
    }
    return {
      mode: 'fixed', variable: false, fixedCost, fixedLabel, shortLabel: `شحن ${fixedLabel}`,
      rows: [{ label: 'تكلفة الشحن', value: fixedLabel, variable: false }]
    };
  }

  Horus.shipping = {
    VARIABLE_STOREFRONT: SHIPPING_VARIABLE_STOREFRONT,
    VARIABLE_WA: SHIPPING_VARIABLE_WA,
    normalizeProduct: normalizeProductShipping,
    productLabel: productShippingLabel,
    productWaLabel: productShippingWaLabel,
    orderSummary: orderShippingSummary
  };

  /* ============================================================
     بيع بالوسيط – متابعة تأكيد القطع كل 15 يوم
     ============================================================ */
  const CONSIGNMENT_DAY_LIMIT = 15;

  function normalizeConsignment(value) {
    const c = value && typeof value === 'object' ? value : {};
    const nowIso = new Date().toISOString();
    const createdAt = c.createdAt || nowIso;
    const priceNum = c.price == null || c.price === '' ? null : Number(c.price);
    return {
      id: c.id || uid('cs'),
      sellerName: String(c.sellerName || '').trim(),
      sellerPhone: String(c.sellerPhone || '').trim(),
      itemName: String(c.itemName || '').trim(),
      condition: String(c.condition || '').trim(),
      price: priceNum != null && Number.isFinite(priceNum) ? priceNum : null,
      notes: String(c.notes || '').trim(),
      status: c.status || 'available',
      source: c.source === 'website' ? 'website' : 'admin',
      createdAt,
      lastConfirmedAt: c.lastConfirmedAt || createdAt
    };
  }

  /** حساب عمر التأكيد: عدد الأيام منذ آخر تأكيد (أو تاريخ الإضافة) وهل عدّى 15 يوم */
  function consignmentStatus(item, now) {
    const c = item || {};
    const baseIso = c.lastConfirmedAt || c.createdAt || null;
    const baseMs = baseIso ? new Date(baseIso).getTime() : NaN;
    const nowMs = now == null ? Date.now() : Number(now);
    const days = Number.isFinite(baseMs) ? Math.max(0, Math.floor((nowMs - baseMs) / DAY_MS)) : 0;
    const overdue = days >= CONSIGNMENT_DAY_LIMIT;
    return { baseIso, days, overdue, daysLeft: Math.max(0, CONSIGNMENT_DAY_LIMIT - days) };
  }

  function consignmentStatusLabel(status) {
    return status && status.overdue
      ? `⚠️ عدى ${CONSIGNMENT_DAY_LIMIT} يوم - محتاج تأكيد`
      : `متأكد (منذ ${status ? status.days : 0} يوم)`;
  }

  Horus.consignment = {
    DAY_LIMIT: CONSIGNMENT_DAY_LIMIT,
    normalize: normalizeConsignment,
    status: consignmentStatus,
    statusLabel: consignmentStatusLabel
  };

  Horus.utils = {
    toEnglishDigits,
    toArabicDigits,
    formatEGP,
    formatNumber,
    formatDate,
    formatDateTime,
    discountPercent,
    clamp,
    escapeHtml,
    normalizeArabic,
    normalizePhone,
    isValidEgyptPhone,
    whatsappUrl,
    safeImageUrl,
    debounce,
    uid,
    sha256,
    stripHtml,
    serializeForm
  };
})();
