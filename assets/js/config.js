/**
 * إعدادات الاتصال بقاعدة البيانات
 * ---------------------------------
 * الوضع الافتراضي "local" يحفظ كل البيانات في LocalStorage ويعمل فوراً بدون أي إعداد.
 * للربط مع Supabase: ضع القيم أدناه وغيّر backend إلى "supabase" ثم نفّذ ملف supabase/schema.sql.
 */
window.HORUS_CONFIG = {
  backend: 'local', // 'local' | 'supabase'
  storagePrefix: 'horus_store_v1',
  supabase: {
    url: '',      // مثال: https://xxxxx.supabase.co
    anonKey: ''   // مفتاح anon/public من إعدادات المشروع
  }
};
