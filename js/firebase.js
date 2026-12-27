import { initializeApp } from "https://www.gstatic.com/firebasejs/12.2.0/firebase-app.js";
import { getAuth, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/12.2.0/firebase-auth.js";
import { getFirestore, doc, getDocFromServer } from "https://www.gstatic.com/firebasejs/12.2.0/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

export const currentUser = () => new Promise((resolve) => {
  const stop = onAuthStateChanged(auth, (u) => { stop(); resolve(u); });
});

/* يعيد {role, ...} إن كان الحساب مصرحًا ومفعّلًا، وإلا null. القراءة من الخادم دائمًا. */
export async function getAccess(user) {
  try {
    const snap = await getDocFromServer(doc(db, "allowedUsers", user.email.toLowerCase()));
    const d = snap.exists() ? snap.data() : null;
    return d && d.active === true && ["admin", "student"].includes(d.role) ? d : null;
  } catch (e) {
    if (e.code === "permission-denied") return null;
    throw e;
  }
}

export async function logout(reason) {
  await signOut(auth);
  location.replace("login.html" + (reason ? `?reason=${reason}` : ""));
}
