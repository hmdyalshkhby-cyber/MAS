/* بوابة الصفحات: دخول ← تحقق من الصلاحية ← تحميل المحتوى ← تشغيل سكربتات المنصة كما هي */
import { auth, db, currentUser, getAccess, logout } from "./firebase.js";
import { collection, doc, getDocFromServer, setDoc, deleteDoc } from "https://www.gstatic.com/firebasejs/12.2.0/firebase-firestore.js";
import { DATA_SOURCE } from "./firebase-config.js";
import { showUpdates } from "./updates.js";

const scripts = document.querySelector("script[data-scripts]").dataset.scripts.split(" ");
const page = location.pathname.split("/").pop() || "index.html";

const loadScript = (name) => new Promise((ok, fail) => {
  const s = document.createElement("script");
  s.src = `js/${name}.js`;
  s.onload = ok;
  s.onerror = () => fail(new Error(`تعذر تحميل ${name}.js`));
  document.body.appendChild(s);
});

async function readContent(id) {
  const snap = await getDocFromServer(doc(db, "content", id));
  if (!snap.exists()) throw new Error("المحتوى لم يُرفع إلى Firestore بعد (من admin.html).");
  return JSON.parse(snap.data().json);
}

async function loadData() {
  if (DATA_SOURCE !== "firestore") return loadScript("data");
  const { order } = await readContent("_meta");
  const [languages, ...sections] = await Promise.all(["languages", ...order.map((id) => `section_${id}`)].map(readContent));
  window.platformData = { sections, languages };
}

/* مزامنة نتيجة المحاولة مع Firestore (تبقى النسخة المحلية كما هي) */
function upload(user, record) {
  const flag = `masar_synced:${record.id}`;
  if (localStorage.getItem(flag)) return;
  setDoc(doc(collection(db, "results"), `${user.uid}_${record.id}`), {
    uid: user.uid, email: user.email, title: String(record.title), pct: record.pct,
    finishedAt: record.finishedAt, json: JSON.stringify(record)
  }).then(() => localStorage.setItem(flag, "1")).catch((e) => console.warn("لم تُزامن النتيجة", e.code));
}

function syncHistory(user) {
  if (!window.eval("typeof QuizHistory !== 'undefined'")) return;
  const history = window.eval("QuizHistory");
  const save = history.save;
  history.save = (record) => {
    const owned = { ...record, ownerUid: user.uid };
    const ok = save(owned);
    upload(user, owned);
    return ok;
  };
  history.list().filter((r) => r.ownerUid === user.uid).forEach((r) => upload(user, r));
}

/* المحاولات غير المسلّمة: تُرفع إلى drafts أثناء الحل وتُحذف عند التسليم.
   أي فشل هنا لا يؤثر على الاختبار نفسه */
function syncDrafts(user) {
  const timers = new Map(), pending = new Map();
  const ref = (id) => doc(db, "drafts", `${user.uid}_${id}`);
  const warn = (e) => console.warn("لم تُحفظ المسودة", e.code || e.message);
  const send = (id) => {
    const data = pending.get(id);
    pending.delete(id);
    clearTimeout(timers.get(id));
    timers.delete(id);
    if (data) setDoc(ref(id), data).catch(warn);
  };

  document.addEventListener("masar:attempt", ({ detail: quiz }) => {
    try {
      const id = quiz.attemptId;
      const flag = `masar_draft:${id}`;
      const owner = localStorage.getItem(flag);
      if (owner && owner !== user.uid) return; // جهاز مشترك
      if (quiz.finished) {
        pending.delete(id);
        clearTimeout(timers.get(id));
        timers.delete(id);
        /* نزيل العلامة بعد نجاح الحذف فقط، لنعيد المحاولة لاحقًا إن فشل */
        if (owner) deleteDoc(ref(id)).then(() => localStorage.removeItem(flag)).catch(warn);
        return;
      }
      if (!quiz.answers.some((a) => a.length)) return; // فتح الاختبار فقط لا يُسجَّل
      localStorage.setItem(flag, user.uid);
      const record = quiz.snapshot(Date.now());
      pending.set(id, { uid: user.uid, email: user.email, title: String(record.title), updatedAt: record.finishedAt, json: JSON.stringify(record) });
      if (!timers.has(id)) timers.set(id, setTimeout(() => send(id), 4000));
    } catch (e) { warn(e); }
  });

  /* عند مغادرة الصفحة نرسل آخر حالة فورًا */
  const flush = () => [...pending.keys()].forEach(send);
  document.addEventListener("visibilitychange", () => { if (document.hidden) flush(); });
  addEventListener("pagehide", flush);
}

function addAccountButtons(role) {
  const make = (tag, cls, html, label) => {
    const el = document.createElement(tag);
    el.className = cls; el.innerHTML = html; el.setAttribute("aria-label", label); el.title = label;
    return el;
  };
  [[".header-actions", "btn-icon", ""], [".mobile-nav-drawer", "drawer-btn", " تسجيل الخروج"]].forEach(([sel, cls, text]) => {
    const box = document.querySelector(sel);
    if (!box) return;
    if (role === "admin") {
      const a = make("a", cls, `<i class="fa-solid fa-user-shield"></i>${text && " لوحة المشرف"}`, "لوحة المشرف");
      a.href = "admin.html";
      box.prepend(a);
    }
    const out = make("button", cls, `<i class="fa-solid fa-right-from-bracket"></i>${text}`, "تسجيل الخروج");
    out.type = "button";
    out.onclick = () => logout();
    box.prepend(out);
  });
}

/* رسالة المشرف الخاصة: تظهر حتى يضغط المستخدم "حسناً"؛ فشل قراءتها لا يؤثر على المنصة */
async function showMessage(user) {
  try {
    const email = user.email.toLowerCase();
    const snap = await getDocFromServer(doc(db, "messages", email));
    if (!snap.exists()) return;
    const { text, sentAt } = snap.data();
    const stamp = String(sentAt?.toMillis?.() ?? text);
    const key = `masar_msg_seen:${email}`;
    if (localStorage.getItem(key) === stamp) return;

    const box = document.createElement("dialog");
    box.className = "user-msg";
    box.setAttribute("aria-labelledby", "userMsgTitle");
    box.innerHTML = `<span class="user-msg-icon"><i class="fa-solid fa-envelope-open-text" aria-hidden="true"></i></span>
      <h2 id="userMsgTitle">رسالة لك</h2><p dir="auto"></p>
      <button type="button" class="btn btn-primary">حسناً</button>`;
    box.querySelector("p").textContent = text;
    /* نحفظ القراءة لحظة الضغط: حدث close يتأخر وقد يضيع إن انتقل المستخدم فورًا */
    const seen = () => localStorage.setItem(key, stamp);
    box.querySelector("button").onclick = () => { seen(); box.close(); };
    box.addEventListener("cancel", seen);
    box.addEventListener("close", () => { seen(); box.remove(); });
    document.body.appendChild(box);
    box.showModal();
  } catch (e) { console.warn("تعذر عرض الرسالة", e.code || e.message); }
}

async function start() {
  const user = await currentUser();
  if (!user) return location.replace(`login.html?next=${encodeURIComponent(page + location.search)}`);
  const access = await getAccess(user);
  if (!access) return logout("denied");

  if (document.readyState !== "complete") await new Promise((r) => addEventListener("load", r, { once: true }));
  await loadData();
  for (const name of scripts) await loadScript(name);
  syncHistory(user);
  syncDrafts(user);
  addAccountButtons(access.role);
  /* سكربتات المنصة تنتظر DOMContentLoaded، وقد مضى: نعيد إطلاقه لها */
  document.dispatchEvent(new Event("DOMContentLoaded"));
  document.documentElement.classList.remove("auth-pending");
  showMessage(user);
  showUpdates(user);
  /* خروج من تبويب آخر */
  auth.onAuthStateChanged((u) => { if (!u) location.replace("login.html"); });
}

start().catch((e) => {
  console.error(e);
  document.body.innerHTML = `<div class="auth-box"><h1>تعذر فتح الصفحة</h1><p></p><button class="btn btn-primary" onclick="location.reload()">إعادة المحاولة</button></div>`;
  document.querySelector(".auth-box p").textContent = e.message;
  document.documentElement.classList.remove("auth-pending");
});
