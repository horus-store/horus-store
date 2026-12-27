/* ============================================================
   حورس ستور – البيانات الافتراضية (الأقسام، المحافظات، المنتجات، الإعدادات)
   ============================================================ */
(function () {
  'use strict';

  const Horus = (window.Horus = window.Horus || {});
  const utils = Horus.utils;

  const CATEGORIES = [
    { id: 'cpu', name: 'معالجات', icon: 'cpu', desc: 'AMD و Intel' },
    { id: 'gpu', name: 'كروت شاشة', icon: 'gpu', desc: 'NVIDIA و AMD' },
    { id: 'motherboard', name: 'لوحات أم', icon: 'motherboard', desc: 'AM5 و LGA1700' },
    { id: 'ram', name: 'رامات', icon: 'ram', desc: 'DDR4 و DDR5' },
    { id: 'storage', name: 'وحدات تخزين', icon: 'ssd', desc: 'SSD و HDD' },
    { id: 'psu', name: 'باور سبلاي', icon: 'psu', desc: 'قدرات موثوقة' },
    { id: 'case', name: 'كيسات', icon: 'case', desc: 'تهوية وتصميم' },
    { id: 'prebuilt', name: 'تجميعات', icon: 'pc', desc: 'جاهزة للعب' },
    { id: 'accessories', name: 'ملحقات الكمبيوتر واللابتوب', icon: 'headset', desc: 'ملحقات إضافية' }
  ];

  const CONDITIONS = {
    new: { id: 'new', label: 'جديد' },
    used: { id: 'used', label: 'مستعمل' }
  };

  const AVAILABILITY = {
    available: { id: 'available', label: 'متاح للبيع' },
    reserved: { id: 'reserved', label: 'محجوز' },
    sold_out: { id: 'sold_out', label: 'نفذت الكمية' }
  };

  const ORDER_STATUSES = {
    pending: { id: 'pending', label: 'قيد المراجعة' },
    delivered: { id: 'delivered', label: 'تم التسليم' },
    cancelled: { id: 'cancelled', label: 'ملغي' }
  };

  /** أنواع تكلفة الشحن: متغيرة (افتراضي) أو سعر ثابت */
  const SHIPPING_TYPES = {
    variable: { id: 'variable', label: 'متغيرة' },
    fixed: { id: 'fixed', label: 'سعر ثابت' }
  };

  /** حالات القطع في خدمة «بيع بالوسيط» */
  const CONSIGNMENT_CONDITIONS = [
    'جديد متبرشم',
    'مستعمل بحالة الزيرو',
    'مستعمل بحالة جيدة'
  ];

  const GOVERNORATES = [
    'القاهرة', 'الجيزة', 'الإسكندرية', 'القليوبية', 'الدقهلية', 'الشرقية', 'الغربية', 'المنوفية',
    'البحيرة', 'كفر الشيخ', 'دمياط', 'بورسعيد', 'الإسماعيلية', 'السويس', 'شمال سيناء', 'جنوب سيناء',
    'الفيوم', 'بني سويف', 'المنيا', 'أسيوط', 'سوهاج', 'قنا', 'الأقصر', 'أسوان', 'البحر الأحمر',
    'الوادي الجديد', 'مطروح'
  ];

  const WARRANTY_PRESETS = [
    'ضمان الوكيل 3 سنوات',
    'ضمان الوكيل 5 سنوات',
    'ضمان الوكيل سنتان',
    'ضمان الوكيل سنة',
    'ضمان تجميع سنة',
    'ضمان تست أسبوعين',
    'ضمان تست شهر'
  ];

  const DEFAULT_ADMIN_PASSWORD = 'horus2026';

  /** إنشاء نسخة جديدة من البيانات الافتراضية (تُستخدم عند أول تشغيل أو إعادة التعيين) */
  function createSeedData() {
    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;
    const ago = (days) => new Date(now - days * day).toISOString();

    const products = [
      {
        id: 'p-ryzen-7800x3d',
        name: 'معالج AMD Ryzen 7 7800X3D – 8 أنوية / 16 خيط',
        category: 'cpu',
        condition: 'new',
        stock: 7,
        availability: 'available',
        warranty: 'ضمان الوكيل 3 سنوات',
        price: 17900,
        oldPrice: 21000,
        shippingType: 'variable',
        shippingCost: 0,
        image: 'assets/images/products/cpu-amd.webp',
        imageFit: 'cover',
        specs: [
          '8 أنوية و16 خيط بمعمارية Zen 4',
          'تردد يصل إلى 5.0GHz مع 96MB 3D V-Cache',
          'مقبس AM5 – الخيار الأقوى للألعاب',
          'TDP 120 واط – بدون مبرد مرفق'
        ],
        createdAt: ago(12)
      },
      {
        id: 'p-asus-rtx-4070s',
        name: 'كارت شاشة ASUS Dual GeForce RTX 4070 SUPER OC 12GB',
        category: 'gpu',
        condition: 'new',
        stock: 3,
        availability: 'available',
        warranty: 'ضمان الوكيل 3 سنوات',
        price: 34500,
        oldPrice: 39500,
        shippingType: 'variable',
        shippingCost: 0,
        image: 'assets/images/products/gpu-asus.webp',
        imageFit: 'contain',
        specs: [
          'ذاكرة 12GB GDDR6X – ناقل 192-bit',
          'تردد Boost يصل إلى 2550MHz في وضع OC',
          'تبريد ثنائي المراوح Axial-tech بتقنية 0dB',
          'DLSS 3 و Ray Tracing – HDMI 2.1 و3×DisplayPort 1.4',
          'تحتاج باور سبلاي موصى به 750W'
        ],
        createdAt: ago(9)
      },
      {
        id: 'p-asus-tuf-b650',
        name: 'لوحة أم ASUS TUF Gaming B650-PLUS WIFI – مقبس AM5',
        category: 'motherboard',
        condition: 'used',
        stock: 2,
        availability: 'available',
        warranty: 'ضمان تست أسبوعين',
        price: 8200,
        oldPrice: 9900,
        shippingType: 'variable',
        shippingCost: 0,
        image: 'assets/images/products/mb-asus.webp',
        imageFit: 'contain',
        specs: [
          'مقبس AM5 وشرائح AMD B650',
          '4 فتحات DDR5 حتى 128GB',
          'Wi-Fi 6 و LAN 2.5Gb ومنفذ USB 3.2 Gen 2x2 Type-C',
          'حالة ممتازة – استخدام شخصي خفيف مع الملحقات',
          '3 فتحات M.2 تدعم PCIe 5.0'
        ],
        createdAt: ago(7)
      },
      {
        id: 'p-corsair-ddr5-32g',
        name: 'رامات Corsair Vengeance DDR5 32GB (2×16GB) 6000MHz CL30',
        category: 'ram',
        condition: 'new',
        stock: 12,
        availability: 'available',
        warranty: 'ضمان الوكيل 5 سنوات',
        price: 5650,
        oldPrice: 6600,
        shippingType: 'variable',
        shippingCost: 0,
        image: 'assets/images/products/ram-corsair.webp',
        imageFit: 'contain',
        specs: [
          'سعة 32GB على شكل شريحتين 2×16GB',
          'سرعة 6000MT/s مع توقيت CL30',
          'دعم AMD EXPO و Intel XMP 3.0',
          'مشتت حراري ألومنيوم بتصميم منخفض'
        ],
        createdAt: ago(5)
      },
      {
        id: 'p-samsung-990pro-2tb',
        name: 'هارد SSD Samsung 990 PRO 2TB NVMe PCIe 4.0 M.2',
        category: 'storage',
        condition: 'used',
        stock: 4,
        availability: 'available',
        warranty: 'ضمان تست أسبوعين',
        price: 6400,
        oldPrice: 7900,
        shippingType: 'variable',
        shippingCost: 0,
        image: 'assets/images/products/ssd-samsung.webp',
        imageFit: 'contain',
        specs: [
          'سعة 2TB بسرعة قراءة تصل إلى 7450MB/s',
          'واجهة PCIe 4.0 x4 – NVMe 2.0 – مقاس 2280',
          'صحة القرص 100% ووقت تشغيل شبه معدوم',
          'استعمال خفيف – بدون علبة'
        ],
        createdAt: ago(3)
      },
      {
        id: 'p-horus-titan',
        name: 'تجميعة حورس Titan Gaming – Core i5-13400F + RTX 4060 8GB',
        category: 'prebuilt',
        condition: 'new',
        stock: 2,
        availability: 'available',
        warranty: 'ضمان تجميع سنة',
        price: 38900,
        oldPrice: 45000,
        shippingType: 'fixed',
        shippingCost: 150,
        image: 'assets/images/products/pc-corsair.webp',
        imageFit: 'contain',
        specs: [
          'معالج Intel Core i5-13400F – 10 أنوية / 16 خيط',
          'كارت شاشة RTX 4060 8GB + رام 16GB DDR4 3200',
          'SSD NVMe 1TB + باور سبلاي 650W 80+ Bronze',
          'كيس مضيء بـ 4 مراوح RGB – تجميع وتست كامل قبل التسليم'
        ],
        createdAt: ago(1)
      }
    ];

    const settings = {
      whatsappNumber: '201028172762',
      shippingEnabled: true,
      pickupAddress: 'فرع حورس ستور – 15 شارع عباس العقاد، مدينة نصر، القاهرة',
      storeHours: 'يومياً من 11 صباحاً حتى 10 مساءً',
      adminPasswordHash: utils.sha256(DEFAULT_ADMIN_PASSWORD)
    };

    // قطع وسيط تجريبية لتوضيح نظام المتابعة (قطعة متأخرة وقطعة متأكد منها)
    const consignments = [
      {
        id: 'cs-seed-1',
        sellerName: 'محمود عبد الرحمن',
        sellerPhone: '01012345678',
        itemName: 'كارت شاشة MSI GeForce RTX 3060 Ti Ventus 2X 8GB',
        condition: 'مستعمل بحالة الزيرو',
        price: 12500,
        notes: 'بالعلبة والضمان — الجيزة',
        status: 'available',
        source: 'admin',
        createdAt: ago(20),
        lastConfirmedAt: ago(18)
      },
      {
        id: 'cs-seed-2',
        sellerName: 'سارة إبراهيم',
        sellerPhone: '01122334455',
        itemName: 'رامات Kingston Fury Beast DDR4 16GB (2×8GB) 3200MHz',
        condition: 'جديد متبرشم',
        price: 2100,
        notes: 'متبرشرة — القاهرة',
        status: 'available',
        source: 'admin',
        createdAt: ago(6),
        lastConfirmedAt: ago(3)
      }
    ];

    return { products, orders: [], consignments, settings, seededAt: new Date().toISOString() };
  }

  Horus.CATEGORIES = CATEGORIES;
  Horus.CONDITIONS = CONDITIONS;
  Horus.AVAILABILITY = AVAILABILITY;
  Horus.ORDER_STATUSES = ORDER_STATUSES;
  Horus.SHIPPING_TYPES = SHIPPING_TYPES;
  Horus.CONSIGNMENT_CONDITIONS = CONSIGNMENT_CONDITIONS;
  Horus.GOVERNORATES = GOVERNORATES;
  Horus.WARRANTY_PRESETS = WARRANTY_PRESETS;
  Horus.DEFAULT_ADMIN_PASSWORD = DEFAULT_ADMIN_PASSWORD;
  Horus.createSeedData = createSeedData;
})();
