import { initializeApp } from "https://www.gstatic.com/firebasejs/12.2.0/firebase-app.js";
import { getAuth, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/12.2.0/firebase-auth.js";
import { getFirestore, doc, getDocFromServer, setDoc, updateDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/12.2.0/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

export const currentUser = () => new Promise((resolve) => {
  const stop = onAuthStateChanged(auth, (u) => { stop(); resolve(u); });
});

/* أي حساب Google جديد يُسجَّل طالبًا تلقائيًا. الحساب الموقوف يعيد null. */
export async function getAccess(user) {
  try {
    const ref = doc(db, "allowedUsers", user.email.toLowerCase());
    const snap = await getDocFromServer(ref);
    const name = (user.displayName || "").slice(0, 100);
    if (!snap.exists()) {
      const fresh = { role: "student", active: true, name, lastSeen: serverTimestamp() };
      await setDoc(ref, fresh);
      return fresh;
    }
    const d = snap.data();
    if (d.active !== true || !["admin", "student"].includes(d.role)) return null;
    /* تسجيل آخر دخول؛ فشله لا يمنع فتح المنصة */
    updateDoc(ref, { lastSeen: serverTimestamp(), name: d.name || name }).catch((e) => console.warn(e.code));
    return d;
  } catch (e) {
    if (e.code === "permission-denied") return null;
    throw e;
  }
}

export async function logout(reason) {
  await signOut(auth);
  location.replace("login.html" + (reason ? `?reason=${reason}` : ""));
}
