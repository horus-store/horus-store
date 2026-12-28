/* ============================================================
   حورس ستور – طبقة البيانات (Repository / Adapters)
   ------------------------------------------------------------
   الواجهة الموحدة:
     loadAll()               → { products, orders, consignments, settings } أو null عند أول تشغيل
     seed(data)              → حفظ البيانات الافتراضية
     reset(data)             → مسح كل البيانات وإعادة البذر
     saveProducts(list)      → حفظ قائمة المنتجات كاملة
     saveOrders(list)        → حفظ قائمة الطلبات كاملة
     saveConsignments(list)  → حفظ قائمة قطع «بيع بالوسيط» كاملة
     saveSettings(obj)       → حفظ إعدادات المتجر
   يمكن استبدال LocalAdapter بـ SupabaseAdapter (أو Firebase) دون تعديل باقي التطبيق.
   ============================================================ */
(function () {
  'use strict';

  const Horus = (window.Horus = window.Horus || {});
  const CFG = window.HORUS_CONFIG || {};

  /* ----------------------------- LocalStorage Adapter ----------------------------- */
  function createLocalAdapter(prefix) {
    const NS = prefix || 'horus_store_v1';
    const KEYS = {
      products: `${NS}_products`,
      orders: `${NS}_orders`,
      consignments: `${NS}_consignments`,
      settings: `${NS}_settings`
    };

    function read(key) {
      try {
        const raw = localStorage.getItem(key);
        if (raw == null) return null;
        return JSON.parse(raw);
      } catch (err) {
        console.warn('[Horus Store] تعذر قراءة البيانات المخزنة:', key, err);
        return null;
      }
    }

    function write(key, value) {
      try {
        localStorage.setItem(key, JSON.stringify(value));
      } catch (err) {
        const quota = err && (err.name === 'QuotaExceededError' || err.code === 22 || err.code === 1014);
        const error = new Error(quota
          ? 'مساحة التخزين المحلية ممتلئة. جرّب استخدام رابط صورة بدلاً من رفع صور كبيرة.'
          : 'تعذر حفظ البيانات على هذا المتصفح.');
        error.cause = err;
        throw error;
      }
    }

    return {
      type: 'local',

      async loadAll() {
        const products = read(KEYS.products);
        const orders = read(KEYS.orders);
        const consignments = read(KEYS.consignments);
        const settings = read(KEYS.settings);
        if (!Array.isArray(products) || !settings || typeof settings !== 'object') return null;
        return {
          products,
          orders: Array.isArray(orders) ? orders : [],
          consignments: Array.isArray(consignments) ? consignments : [],
          settings
        };
      },

      async seed(data) {
        write(KEYS.products, data.products || []);
        write(KEYS.orders, data.orders || []);
        write(KEYS.consignments, data.consignments || []);
        write(KEYS.settings, data.settings || {});
      },

      async reset(data) {
        write(KEYS.products, data.products || []);
        write(KEYS.orders, data.orders || []);
        write(KEYS.consignments, data.consignments || []);
        write(KEYS.settings, data.settings || {});
      },

      async saveProducts(list) {
        write(KEYS.products, list || []);
      },

      async saveOrders(list) {
        write(KEYS.orders, list || []);
      },

      async saveConsignments(list) {
        write(KEYS.consignments, list || []);
      },

      async saveSettings(settings) {
        write(KEYS.settings, settings || {});
      }
    };
  }

  /* ----------------------------- Supabase REST Adapter -----------------------------
     يتطلب إنشاء الجداول من الملف supabase/schema.sql ثم وضع url و anonKey في assets/js/config.js
     ملاحظة: عمليات حفظ المنتجات/الطلبات تتم كـ upsert للقائمة كاملة (مناسبة لمتجر صغير/متوسط).
  ---------------------------------------------------------------------------------- */
  function createSupabaseAdapter(url, anonKey) {
    const base = String(url || '').replace(/\/+$/, '') + '/rest/v1';
    const headers = {
      apikey: anonKey,
      Authorization: `Bearer ${anonKey}`,
      'Content-Type': 'application/json'
    };

    async function request(path, options) {
      const opts = Object.assign({ headers }, options || {});
      if (opts.body && typeof opts.body !== 'string') opts.body = JSON.stringify(opts.body);
      const res = await fetch(`${base}/${path}`, opts);
      if (!res.ok) {
        let detail = '';
        try { detail = await res.text(); } catch (err) { detail = ''; }
        throw new Error(`تعذر الاتصال بقاعدة البيانات (${res.status}). ${detail}`.trim());
      }
      if (res.status === 204) return null;
      const text = await res.text();
      if (!text) return null;
      try { return JSON.parse(text); } catch (err) { return null; }
    }

    function productToRow(p) {
      return {
        id: p.id,
        name: p.name,
        category: p.category,
        condition: p.condition,
        stock: Number(p.stock) || 0,
        availability: p.availability || 'available',
        warranty: p.warranty || '',
        price: Number(p.price) || 0,
        old_price: p.oldPrice == null || p.oldPrice === '' ? null : Number(p.oldPrice),
        shipping_type: p.shippingType === 'fixed' ? 'fixed' : 'variable',
        shipping_cost: Number(p.shippingCost) || 0,
        image: p.image || '',
        image_fit: p.imageFit || 'contain',
        specs: Array.isArray(p.specs) ? p.specs : [],
        created_at: p.createdAt || new Date().toISOString()
      };
    }

    function productFromRow(r) {
      return {
        id: r.id,
        name: r.name,
        category: r.category,
        condition: r.condition,
        stock: Number(r.stock) || 0,
        availability: r.availability || 'available',
        warranty: r.warranty || '',
        price: Number(r.price) || 0,
        oldPrice: r.old_price == null ? null : Number(r.old_price),
        shippingType: r.shipping_type === 'fixed' ? 'fixed' : 'variable',
        shippingCost: Number(r.shipping_cost) || 0,
        image: r.image || '',
        imageFit: r.image_fit || 'contain',
        specs: Array.isArray(r.specs) ? r.specs : [],
        createdAt: r.created_at
      };
    }

    function orderToRow(o) {
      return {
        id: o.id,
        customer: o.customer || {},
        items: o.items || [],
        subtotal: Number(o.subtotal) || 0,
        shipping_enabled: !!o.shippingEnabled,
        shipping_cost: Number(o.shippingCost) || 0,
        shipping_mode: o.shippingMode || (o.shippingEnabled ? 'fixed' : 'pickup'),
        shipping_variable: !!o.shippingVariable,
        total: Number(o.total) || 0,
        status: o.status || 'pending',
        stock_restored: !!o.stockRestored,
        created_at: o.createdAt || new Date().toISOString()
      };
    }

    function orderFromRow(r) {
      return {
        id: r.id,
        customer: r.customer || {},
        items: r.items || [],
        subtotal: Number(r.subtotal) || 0,
        shippingEnabled: !!r.shipping_enabled,
        shippingCost: Number(r.shipping_cost) || 0,
        shippingMode: r.shipping_mode || (r.shipping_enabled ? 'fixed' : 'pickup'),
        shippingVariable: !!r.shipping_variable,
        total: Number(r.total) || 0,
        status: r.status || 'pending',
        stockRestored: !!r.stock_restored,
        createdAt: r.created_at
      };
    }

    function consignmentToRow(c) {
      return {
        id: c.id,
        seller_name: c.sellerName || '',
        seller_phone: c.sellerPhone || '',
        item_name: c.itemName || '',
        condition: c.condition || '',
        price: c.price == null || c.price === '' ? null : Number(c.price),
        notes: c.notes || '',
        status: c.status || 'available',
        source: c.source || 'admin',
        created_at: c.createdAt || new Date().toISOString(),
        last_confirmed_at: c.lastConfirmedAt || c.createdAt || new Date().toISOString()
      };
    }

    function consignmentFromRow(r) {
      return {
        id: r.id,
        sellerName: r.seller_name || '',
        sellerPhone: r.seller_phone || '',
        itemName: r.item_name || '',
        condition: r.condition || '',
        price: r.price == null ? null : Number(r.price),
        notes: r.notes || '',
        status: r.status || 'available',
        source: r.source || 'admin',
        createdAt: r.created_at,
        lastConfirmedAt: r.last_confirmed_at || r.created_at
      };
    }

    async function upsert(table, rows) {
      if (!rows || !rows.length) return;
      await request(`${table}?on_conflict=id`, {
        method: 'POST',
        headers: Object.assign({}, headers, { Prefer: 'resolution=merge-duplicates,return=minimal' }),
        body: rows
      });
    }

    return {
      type: 'supabase',

      async loadAll() {
        const [productRows, orderRows, consignmentRows, settingRows] = await Promise.all([
          request('products?select=*&order=created_at.desc'),
          request('orders?select=*&order=created_at.desc'),
          request('consignments?select=*&order=created_at.desc'),
          request('settings?select=*&id=eq.1')
        ]);
        if (!settingRows || !settingRows.length) return null;
        const settings = settingRows[0].data || null;
        if (!settings) return null;
        return {
          products: (productRows || []).map(productFromRow),
          orders: (orderRows || []).map(orderFromRow),
          consignments: (consignmentRows || []).map(consignmentFromRow),
          settings
        };
      },

      async seed(data) {
        await upsert('products', (data.products || []).map(productToRow));
        await upsert('orders', (data.orders || []).map(orderToRow));
        await upsert('consignments', (data.consignments || []).map(consignmentToRow));
        await request('settings?on_conflict=id', {
          method: 'POST',
          headers: Object.assign({}, headers, { Prefer: 'resolution=merge-duplicates,return=minimal' }),
          body: [{ id: 1, data: data.settings || {} }]
        });
      },

      async reset(data) {
        await Promise.all([
          request('orders?id=not.is.null', { method: 'DELETE' }),
          request('products?id=not.is.null', { method: 'DELETE' }),
          request('consignments?id=not.is.null', { method: 'DELETE' }),
          request('settings?id=eq.1', { method: 'DELETE' })
        ]);
        await this.seed(data);
      },

      async saveProducts(list) {
        const rows = (list || []).map(productToRow);
        await upsert('products', rows);
        const existing = await request('products?select=id');
        const keep = new Set(rows.map((r) => r.id));
        const removed = (existing || []).map((r) => r.id).filter((id) => !keep.has(id));
        if (removed.length) {
          const filter = removed.map((id) => `"${String(id).replace(/"/g, '')}"`).join(',');
          await request(`products?id=in.(${encodeURIComponent(filter)})`, { method: 'DELETE' });
        }
      },

      async saveOrders(list) {
        await upsert('orders', (list || []).map(orderToRow));
      },

      async saveConsignments(list) {
        const rows = (list || []).map(consignmentToRow);
        await upsert('consignments', rows);
        const existing = await request('consignments?select=id');
        const keep = new Set(rows.map((r) => r.id));
        const removed = (existing || []).map((r) => r.id).filter((id) => !keep.has(id));
        if (removed.length) {
          const filter = removed.map((id) => `"${String(id).replace(/"/g, '')}"`).join(',');
          await request(`consignments?id=in.(${encodeURIComponent(filter)})`, { method: 'DELETE' });
        }
      },

      async saveSettings(settings) {
        await request('settings?on_conflict=id', {
          method: 'POST',
          headers: Object.assign({}, headers, { Prefer: 'resolution=merge-duplicates,return=minimal' }),
          body: [{ id: 1, data: settings || {} }]
        });
      }
    };
  }

  /* ----------------------------- اختيار الـ Adapter ----------------------------- */
  let adapter;
  if (CFG.backend === 'supabase') {
    if (CFG.supabase && CFG.supabase.url && CFG.supabase.anonKey) {
      adapter = createSupabaseAdapter(CFG.supabase.url, CFG.supabase.anonKey);
    } else {
      console.warn('[Horus Store] إعدادات Supabase غير مكتملة – سيتم استخدام LocalStorage مؤقتاً.');
      adapter = createLocalAdapter(CFG.storagePrefix);
    }
  } else if (CFG.backend === 'firebase') {
    // استخدام Firebase Firestore
    if (window.firebase && window.firebase.firestore) {
      adapter = {
        type: 'firebase',
        async loadAll() {
          const products = await (Horus.db || firebase.firestore()).collection('products').get();
          const orders = await (Horus.db || firebase.firestore()).collection('orders').get();
          const consignments = await (Horus.db || firebase.firestore()).collection('consignments').get();
          const settingsDoc = await (Horus.db || firebase.firestore()).collection('settings').doc('1').get();
          const rawSettings = settingsDoc && settingsDoc.exists ? settingsDoc.data() : {};
          // دعم الشكل القديم { settings: {...} } والشكل المباشر لحقول الإعدادات
          const settings = (rawSettings && rawSettings.settings && typeof rawSettings.settings === 'object' && !rawSettings.adminPasswordHash)
            ? rawSettings.settings
            : (rawSettings || {});
          return {
            products: products.docs.map(d => ({ id: d.id, ...d.data() })).filter(p => p.id),
            orders: orders.docs.map(d => ({ id: d.id, ...d.data() })).filter(o => o.id),
            consignments: consignments.docs.map(d => ({ id: d.id, ...d.data() })).filter(c => c.id),
            settings: settings || {}
          };
        },
        async seed(data) {
          if (data.products && data.products.length) {
            const productRef = (Horus.db || firebase.firestore()).collection('products');
            const productBatch = (Horus.db || firebase.firestore).batch()
            data.products.forEach(product => {
              const docRef = productRef.doc(product.id);
              productBatch.set(docRef, {
                id: product.id,
                name: product.name,
                category: product.category,
                condition: product.condition,
                stock: product.stock || 0,
                availability: product.availability || 'available',
                warranty: product.warranty || '',
                price: product.price || 0,
                oldPrice: product.oldPrice,
                specs: product.specs || [],
                image: product.image || '',
                imageFit: product.imageFit || 'contain',
                createdAt: product.createdAt
              });
            });
            await productBatch.commit();
          }
          if (data.orders && data.orders.length) {
            const orderRef = (Horus.db || firebase.firestore()).collection('orders');
            const orderBatch = orderRef.batch();
            data.orders.forEach(order => {
              const docRef = orderRef.doc(order.id);
              orderBatch.set(docRef, {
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
              });
            });
            await orderBatch.commit();
          }
          if (data.consignments && data.consignments.length) {
            const consignmentRef = (Horus.db || firebase.firestore()).collection('consignments');
            const consignmentBatch = consignmentRef.batch();
            data.consignments.forEach(item => {
              const docRef = consignmentRef.doc(item.id);
              consignmentBatch.set(docRef, {
                id: item.id,
                sellerName: item.sellerName,
                sellerPhone: item.sellerPhone,
                itemName: item.itemName,
                condition: item.condition,
                price: item.price,
                notes: item.notes,
                status: item.status,
                source: item.source,
                createdAt: item.createdAt,
                lastConfirmedAt: item.lastConfirmedAt
              });
            });
            await consignmentBatch.commit();
          }
          if (data.settings) {
            const settingsRef = (Horus.db || firebase.firestore()).collection('settings').doc('1');
            await settingsRef.set(data.settings);
          }
        },
        async saveProducts(list) {
          if (!list || !list.length) return;
          const productRef = (Horus.db || firebase.firestore()).collection('products');
          const productBatch = (Horus.db || firebase.firestore).batch()
          list.forEach(product => {
            const docRef = productRef.doc(product.id);
            productBatch.set(docRef, {
              id: product.id,
              name: product.name,
              category: product.category,
              condition: product.condition,
              stock: product.stock || 0,
              availability: product.availability || 'available',
              warranty: product.warranty || '',
              price: product.price || 0,
              oldPrice: product.oldPrice,
              specs: product.specs || [],
              image: product.image || '',
              imageFit: product.imageFit || 'contain',
              createdAt: product.createdAt
            });
          });
          await productBatch.commit();
        },
        async saveOrders(list) {
          if (!list || !list.length) return;
          const orderRef = (Horus.db || firebase.firestore()).collection('orders');
          const orderBatch = orderRef.batch();
          list.forEach(order => {
            const docRef = orderRef.doc(order.id);
            orderBatch.set(docRef, {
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
            });
          });
          await orderBatch.commit();
        },
        async saveConsignments(list) {
          if (!list || !list.length) return;
          const consignmentRef = (Horus.db || firebase.firestore()).collection('consignments');
          const consignmentBatch = consignmentRef.batch();
          list.forEach(item => {
            const docRef = consignmentRef.doc(item.id);
            consignmentBatch.set(docRef, {
              id: item.id,
              sellerName: item.sellerName,
              sellerPhone: item.sellerPhone,
              itemName: item.itemName,
              condition: item.condition,
              price: item.price,
              notes: item.notes,
              status: item.status,
              source: item.source,
              createdAt: item.createdAt,
              lastConfirmedAt: item.lastConfirmedAt
            });
          });
          await consignmentBatch.commit();
        },
        async saveSettings(settings) {
          if (!settings) return;
          const settingsRef = (Horus.db || firebase.firestore()).collection('settings').doc('1');
          await settingsRef.set(settings);
        },
        async reset(data) {
          // Clear all collections
          const db = Horus.db || firebase.firestore();
          await db.collection('products').get().then(snap => snap.docs.forEach(doc => doc.ref.delete()));
          await db.collection('orders').get().then(snap => snap.docs.forEach(doc => doc.ref.delete()));
          await db.collection('consignments').get().then(snap => snap.docs.forEach(doc => doc.ref.delete()));
          await db.collection('settings').doc('1').delete();
          if (data) await this.seed(data);
        }
      };
    } else {
      console.warn('[Horus Store] Firebase غيرinitialized – سيتم استخدام LocalStorage مؤقتاً.');
      adapter = createLocalAdapter(CFG.storagePrefix);
    }
  } else {
    adapter = createLocalAdapter(CFG.storagePrefix);
  }

  /**
   * مستودع البيانات الموحد + الحالة العامة للتطبيق
   */
  const state = {
    products: [],
    orders: [],
    consignments: [],
    settings: {},
    cart: [],
    filters: {
      search: '',
      condition: 'all',
      category: 'all',
      sort: 'featured'
    },
    ready: false
  };

  function cartKey() {
    return `${CFG.storagePrefix || 'horus_store_v1'}_cart`;
  }

  function loadCart() {
    try {
      const raw = localStorage.getItem(cartKey());
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (err) {
      return [];
    }
  }

  function saveCart(cart) {
    try {
      localStorage.setItem(cartKey(), JSON.stringify(cart || []));
    } catch (err) {
      console.warn('[Horus Store] تعذر حفظ السلة', err);
    }
  }

  const repo = {
    adapter,

    async init() {
      let data = await adapter.loadAll();
      let isFresh = false;
      if (!data) {
        data = Horus.createSeedData();
        await adapter.seed(data);
        isFresh = true;
      }
      // تطبيع بيانات الشحن (المنتجات القديمة بدون حقول شحن تبقى «متغيرة» تلقائياً)
      state.products = (data.products || []).map((p) => {
        const ship = Horus.shipping.normalizeProduct(p);
        return Object.assign({}, p, { shippingType: ship.type, shippingCost: ship.cost });
      });
      state.orders = data.orders || [];
      state.consignments = (Array.isArray(data.consignments) ? data.consignments : []).map((c) => Horus.consignment.normalize(c));
      const seedSettings = Horus.createSeedData().settings;
      state.settings = Object.assign({}, seedSettings, data.settings);
      // ترقية تلقائية: استبدال رقم واتساب المتجر التجريبي القديم بالرقم الفعلي للمتجر
      if (!isFresh && data.settings && data.settings.whatsappNumber === '201012345678' && seedSettings.whatsappNumber !== '201012345678') {
        state.settings.whatsappNumber = seedSettings.whatsappNumber;
        try { await adapter.saveSettings(state.settings); } catch (err) { console.warn('[Horus Store] تعذر حفظ ترقية رقم واتساب المتجر', err); }
      }
      state.cart = loadCart();
      state.ready = true;
      this.reconcileCart();
      return { fresh: isFresh };
    },

    async persistProducts() {
      await adapter.saveProducts(state.products);
    },

    async persistOrders() {
      await adapter.saveOrders(state.orders);
    },

    async persistConsignments() {
      await adapter.saveConsignments(state.consignments);
    },

    async persistSettings() {
      await adapter.saveSettings(state.settings);
    },

    async resetAll() {
      const seed = Horus.createSeedData();
      await adapter.reset(seed);
      state.products = seed.products;
      state.orders = seed.orders;
      state.consignments = seed.consignments || [];
      state.settings = seed.settings;
      state.cart = [];
      saveCart([]);
    },

    /** إزالة العناصر غير المتاحة من السلة والمواءمة مع المخزون الحالي */
    reconcileCart() {
      const next = [];
      (state.cart || []).forEach((item) => {
        const product = state.products.find((p) => p.id === item.productId);
        if (!product) return;
        const available = product.availability === 'available' ? Math.max(0, Number(product.stock) || 0) : 0;
        if (available <= 0) return;
        const qty = Math.min(Math.max(1, Number(item.qty) || 1), available);
        const existing = next.find((c) => c.productId === product.id);
        if (existing) existing.qty = Math.min(existing.qty + qty, available);
        else next.push({ productId: product.id, qty });
      });
      const changed = JSON.stringify(next) !== JSON.stringify(state.cart);
      state.cart = next;
      if (changed) saveCart(next);
      return changed;
    },

    saveCart() {
      saveCart(state.cart);
    },

    setCart(cart) {
      state.cart = cart || [];
      saveCart(state.cart);
    }
  };

  Horus.db = adapter;
  Horus.repo = repo;
  Horus.state = state;
  Horus.createLocalAdapter = createLocalAdapter;
  Horus.createSupabaseAdapter = createSupabaseAdapter;
})();
