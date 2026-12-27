import { collection, doc, getDocs, getDocFromServer, setDoc, updateDoc, deleteDoc, writeBatch, query, orderBy, limit, serverTimestamp }
  from "https://www.gstatic.com/firebasejs/12.2.0/firebase-firestore.js";
import { db, currentUser, getAccess } from "./firebase.js";

const $ = (id) => document.getElementById(id);
const say = (t) => { $("msg").textContent = t; };
const run = (fn) => async () => { try { await fn(); } catch (e) { say(`فشلت العملية: ${e.code || e.message}`); } };

function row(cells, actions = []) {
  const tr = document.createElement("tr");
  cells.forEach((c) => { tr.insertCell().textContent = c; });
  actions.forEach(([label, fn]) => {
    const b = document.createElement("button");
    b.className = "btn btn-ghost btn-sm"; b.type = "button"; b.textContent = label; b.onclick = run(fn);
    tr.insertCell().appendChild(b);
  });
  return tr;
}

async function showUsers(me) {
  const snap = await getDocs(collection(db, "allowedUsers"));
  $("users").replaceChildren(...snap.docs.map((d) => {
    const u = d.data();
    const actions = d.id === me ? [] : [
      [u.active ? "إيقاف" : "تفعيل", async () => { await updateDoc(d.ref, { active: !u.active }); await showUsers(me); }],
      ["حذف", async () => { if (confirm(`حذف ${d.id}؟`)) { await deleteDoc(d.ref); await showUsers(me); } }]
    ];
    return row([d.id, u.name || "", u.role === "admin" ? "مشرف" : "طالب", u.active ? "مفعّل" : "موقوف",
      u.lastSeen?.toDate ? u.lastSeen.toDate().toLocaleString("ar-EG") : "لم يدخل بعد"], actions);
  }));
}

async function uploadContent() {
  const file = $("file").files[0];
  if (!file) return say("اختر ملف data.js أولًا.");
  /* يُنفَّذ الملف الذي اختاره المشرف من جهازه لقراءة platformData */
  const data = new Function(`${await file.text()}\n;return platformData;`)();
  const docs = {
    _meta: { order: data.sections.map((s) => s.id) },
    languages: data.languages,
    ...Object.fromEntries(data.sections.map((s) => [`section_${s.id}`, s]))
  };
  if (Object.keys(docs).length !== data.sections.length + 2) throw new Error("توجد أقسام بمعرّف id مكرر");
  const lectures = data.sections.reduce((n, s) => n + s.lectures.length, 0);
  if (!confirm(`سيُرفع ${data.sections.length} أقسام و${lectures} محاضرة، ويحل محل المحتوى الموجود في Firestore. متابعة؟`)) return;
  say("جارٍ الرفع...");
  const batch = writeBatch(db);
  Object.entries(docs).forEach(([id, v]) => batch.set(doc(db, "content", id), { json: JSON.stringify(v), updatedAt: serverTimestamp() }));
  await batch.commit();
  for (const [id, v] of Object.entries(docs)) {
    const snap = await getDocFromServer(doc(db, "content", id));
    if (snap.data()?.json !== JSON.stringify(v)) throw new Error(`عدم تطابق في ${id}`);
  }
  say(`تم الرفع والمطابقة: ${data.sections.length} أقسام، ${lectures} محاضرة، ${data.languages.lectures.length} لغات.`);
}

async function start() {
  const user = await currentUser();
  if (!user) return location.replace("login.html?next=admin.html");
  if ((await getAccess(user))?.role !== "admin") return location.replace("index.html");
  document.documentElement.classList.remove("auth-pending");
  const me = user.email.toLowerCase();

  $("add").onclick = run(async () => {
    const email = $("email").value.trim().toLowerCase();
    if (!/^[^\s/@]+@[^\s/@]+\.[^\s/@]+$/.test(email)) return say("اكتب بريدًا صحيحًا.");
    if (email === me) return say("لا يمكنك تعديل حسابك من هنا.");
    await setDoc(doc(db, "allowedUsers", email), { role: $("role").value, active: true, name: $("name").value.trim() });
    say(`أُضيف ${email}`);
    await showUsers(me);
  });
  $("upload").onclick = run(uploadContent);

  await showUsers(me);
  const res = await getDocs(query(collection(db, "results"), orderBy("finishedAt", "desc"), limit(50)));
  $("results").replaceChildren(...res.docs.map((d) => {
    const r = d.data();
    return row([r.email, r.title, `${r.pct}%`, new Date(r.finishedAt).toLocaleString("ar-EG")]);
  }));
}

start().catch((e) => { say(`تعذر التحميل: ${e.code || e.message}`); document.documentElement.classList.remove("auth-pending"); });
