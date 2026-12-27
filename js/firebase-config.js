/* إعدادات الويب العامة لمشروع Firebase (ليست سرية؛ الحماية في firestore.rules).
   لا تضع هنا أي مفتاح Service Account أبدًا. */
export const firebaseConfig = {
  apiKey: "AIzaSyAUOiyGcoiPLl7nk_RLXSTNJqGlsiRKNsc",
  authDomain: "masar-f32e6.firebaseapp.com",
  projectId: "masar-f32e6",
  storageBucket: "masar-f32e6.firebasestorage.app",
  messagingSenderId: "201295313735",
  appId: "1:201295313735:web:7f629bba15dc24c3fc6a62",
  measurementId: "G-TFMQ704M21"
};

/* "local"     : المحتوى من js/data.js (المرحلة 1، المحتوى غير محمي فعليًا)
   "firestore" : المحتوى من Firestore (المرحلة 2، بعد الرفع والتحقق من admin.html) */
export const DATA_SOURCE = "local";
