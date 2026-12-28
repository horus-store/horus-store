/**
 * إعدادات الاتصال بقاعدة البيانات
 * ---------------------------------
 * الوضع الافتراضي "local" يحفظ كل البيانات في LocalStorage ويعمل فوراً بدون أي إعداد.
 * للربط مع Supabase: ضع القيم أدناه وغيّر backend إلى "supabase" ثم نفّذ ملف supabase/schema.sql.
 * للربط مع Firebase: ضع valori أدناه وغيّر backend إلى "firebase"
 */
window.HORUS_CONFIG = {
  backend: 'firebase', // 'local' | 'supabase' | 'firebase'
  storagePrefix: 'horus_store_v1',
  firebase: {
    apiKey: "AIzaSyDva3oIloKcrqPfwl8HPof_62oktDGnOFO",
    authDomain: "horus-store-3935e.firebaseapp.com",
    projectId: "horus-store-3935e",
    storageBucket: "horus-store-3935e.firebasestorage.app",
    messagingSenderId: "325488759186",
    appId: "1:325488759186:web:8459bc21719a4284cbe438",
    measurementId: "G-KY84X3W6L0"
  },
  supabase: {
    url: '',      // مثال: https://xxxxx.supabase.co
    anonKey: ''   // مفتاح anon/public من إعدادات المشروع
  }
};
