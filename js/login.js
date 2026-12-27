import { GoogleAuthProvider, signInWithPopup } from "https://www.gstatic.com/firebasejs/12.2.0/firebase-auth.js";
import { auth, currentUser, getAccess, logout } from "./firebase.js";

const params = new URLSearchParams(location.search);
const msg = document.getElementById("msg");
const button = document.getElementById("google");
const DENIED = "هذا الحساب غير مصرح له بالدخول. تواصل مع المشرف أو استخدم حسابًا آخر.";
/* نقبل صفحات المنصة فقط، منعًا لإعادة التوجيه إلى موقع خارجي */
const asked = params.get("next") || "";
const next = /^(index|sections|languages|lecture|quiz|history|about|admin)\.html(\?[\w=&%.-]*)?$/.test(asked) ? asked : "index.html";

async function enter(user) {
  if (await getAccess(user)) return location.replace(next);
  await logout("denied");
}

if (params.get("reason") === "denied") msg.textContent = DENIED;
currentUser().then((u) => u && enter(u)).catch(() => { msg.textContent = "تعذر التحقق من الصلاحية. تأكد من الاتصال وإعداد Firestore."; });

button.addEventListener("click", async () => {
  msg.textContent = "";
  button.disabled = true;
  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    await enter((await signInWithPopup(auth, provider)).user);
  } catch (e) {
    const known = {
      "auth/popup-closed-by-user": "أُغلقت نافذة Google قبل إتمام الدخول.",
      "auth/popup-blocked": "المتصفح منع النافذة المنبثقة. اسمح بها ثم أعد المحاولة.",
      "auth/unauthorized-domain": "هذا النطاق غير مضاف في Authorized domains داخل Firebase.",
      "auth/operation-not-allowed": "تسجيل الدخول عبر Google غير مفعّل في Firebase."
    };
    msg.textContent = known[e.code] || `تعذر تسجيل الدخول (${e.code || e.message}).`;
  } finally {
    button.disabled = false;
  }
});
