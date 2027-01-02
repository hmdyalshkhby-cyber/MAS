import { collection, doc, getDocs, getDocFromServer, setDoc, updateDoc, deleteDoc, writeBatch, query, orderBy, limit, where, serverTimestamp }
  from "https://www.gstatic.com/firebasejs/12.2.0/firebase-firestore.js";
import { db, currentUser, getAccess } from "./firebase.js";

const $ = (id) => document.getElementById(id);
const say = (t) => { $("msg").textContent = t; };
const run = (fn) => async () => { try { await fn(); } catch (e) { say(`فشلت العملية: ${e.code || e.message}`); } };

/* كل خلية تحمل عنوان عمودها لتظهر كبطاقات على الهاتف */
const LABELS = {
  users: ["البريد", "الاسم", "الدور", "الحالة", "آخر دخول"],
  messages: ["المستلم", "الرسالة", "تاريخ الإرسال"],
  results: ["البريد", "الاختبار", "النتيجة", "المدة", "التاريخ"],
  drafts: ["البريد", "الاختبار", "تمت الإجابة", "المدة", "آخر نشاط"]
};
const when = (t, none) => (t?.toDate ? t.toDate().toLocaleString("ar-EG") : none);

function row(table, cells, actions = []) {
  const tr = document.createElement("tr");
  cells.forEach((c, i) => {
    const td = tr.insertCell();
    td.dataset.label = LABELS[table][i];
    const span = document.createElement("span");
    span.dir = "auto";
    span.textContent = c;
    if (table === "users" && (i === 2 || i === 3)) span.className = `adm-pill ${c === "موقوف" ? "off" : c === "مفعّل" ? "on" : ""}`;
    td.appendChild(span);
  });
  const box = tr.insertCell();
  box.className = "adm-actions";
  actions.forEach(([label, fn]) => {
    const b = document.createElement("button");
    b.className = "btn btn-ghost btn-sm"; b.type = "button"; b.textContent = label; b.onclick = run(fn);
    if (label === "حذف") b.classList.add("danger");
    box.appendChild(b);
  });
  return tr;
}

function emptyRow(text, cols) {
  const tr = document.createElement("tr");
  const td = tr.insertCell();
  td.colSpan = cols; td.className = "adm-empty"; td.textContent = text;
  return tr;
}

function openTab(name) {
  document.querySelectorAll("[data-tab]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === name)));
  document.querySelectorAll("[data-panel]").forEach((p) => { p.hidden = p.dataset.panel !== name; });
}

/* ---------- النتائج وسجل كل مستخدم ---------- */
const stamp = (ms) => new Date(ms).toLocaleString("ar-EG");
const STATUS = { correct: "صحيحة", wrong: "خاطئة", skipped: "متخطاة", unanswered: "غير مجابة" };

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) { e.textContent = text; e.dir = "auto"; }
  return e;
}

/* المحاولة محفوظة كاملة في الحقل json كما رآها الطالب */
/* المدة محفوظة بالثواني داخل json؛ المحاولات القديمة لا تحتوي عليها */
function durationOf(r) {
  try {
    const s = JSON.parse(r.json).duration;
    return typeof s === "number" && s >= 0 ? s : null;
  } catch (e) { return null; }
}

/* المدة بالدقائق فقط، مقربة لأقرب دقيقة */
function formatDuration(s) {
  if (s === null) return "غير مسجلة";
  if (s < 60) return "أقل من دقيقة";
  const m = Math.round(s / 60);
  if (m === 1) return "دقيقة واحدة";
  if (m === 2) return "دقيقتان";
  return `${m} ${m % 100 >= 3 && m % 100 <= 10 ? "دقائق" : "دقيقة"}`;
}

/* علامة للمدة التي لم تُحسب من بداية المحاولة */
function durationLabel(r) {
  const text = formatDuration(durationOf(r));
  try { return JSON.parse(r.json).durationPartial ? `${text} (جزئية)` : text; } catch (e) { return text; }
}

function showAttempt(r) {
  let record;
  try { record = JSON.parse(r.json); } catch (e) { return say("لا توجد تفاصيل لهذه المحاولة."); }
  const c = record.counts || {};
  $("attTitle").textContent = r.title;
  $("attMeta").textContent = r.updatedAt
    ? `${r.email} • لم يُسلَّم • آخر نشاط ${stamp(r.updatedAt)} • أجاب ${c.answered} من ${c.total} (الصحيح ${c.correct}) • المدة: ${durationLabel(r)}`
    : `${r.email} • ${stamp(r.finishedAt)} • ${r.pct}% (${c.correct ?? "؟"} من ${c.total ?? "؟"}) • المدة: ${durationLabel(r)}`;
  $("attBody").replaceChildren(...(record.questions || []).map((q, i) => {
    const card = el("article", "adm-q");
    card.dataset.status = q.status;
    const top = el("div", "adm-q-top");
    top.append(el("span", "", `السؤال ${i + 1}`), el("span", `adm-pill ${q.status === "correct" ? "on" : q.status === "wrong" ? "off" : ""}`, STATUS[q.status] || ""));
    const list = el("ul");
    const right = [].concat(q.correct), chosen = [].concat(q.answer || []);
    q.options.forEach((option, j) => {
      const item = el("li", right.includes(j) ? "right" : chosen.includes(j) ? "bad" : "");
      item.append(el("span", "", String(option)));
      if (chosen.includes(j)) item.append(el("b", "", "إجابته"));
      if (right.includes(j)) item.append(el("b", "", "الصحيحة"));
      list.appendChild(item);
    });
    card.append(top, el("h3", "", q.question), list);
    return card;
  }));
  const cards = [...$("attBody").children];
  const empty = el("p", "adm-empty", "لا توجد أسئلة ضمن هذا التصنيف");
  $("attBody").appendChild(empty);
  const kinds = [["all", "الكل"], ["correct", "الصحيحة"], ["wrong", "الخاطئة"], ["skipped", "المتخطاة"], ["unanswered", "غير المجابة"]];
  const count = (k) => cards.filter((card) => k === "all" || card.dataset.status === k).length;
  const pick = (kind) => {
    cards.forEach((card) => { card.hidden = kind !== "all" && card.dataset.status !== kind; });
    empty.hidden = count(kind) > 0;
    [...$("attFilters").children].forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.kind === kind)));
    $("attempt").scrollTop = 0;
  };
  /* "غير المجابة" يظهر فقط إن وُجدت */
  $("attFilters").replaceChildren(...kinds.filter(([k]) => k !== "unanswered" || count(k)).map(([k, label]) => {
    const b = el("button", `adm-filter ${k}`, `${label} (${count(k)})`);
    b.type = "button"; b.dir = "rtl"; b.dataset.kind = k; b.onclick = () => pick(k);
    return b;
  }));
  $("attempt").showModal();
  pick("all");
}

function answeredOf(r) {
  try { const c = JSON.parse(r.json).counts; return `${c.answered} من ${c.total}`; } catch (e) { return "—"; }
}

let latestDraftRequest = 0;
async function showDrafts() {
  const email = $("resUser").value;
  const request = ++latestDraftRequest;
  let docs;
  try {
    const drafts = collection(db, "drafts");
    docs = (await getDocs(email ? query(drafts, where("email", "==", email)) : query(drafts, orderBy("updatedAt", "desc"), limit(50)))).docs;
  } catch (e) {
    $("drafts").replaceChildren(emptyRow("تعذر قراءة المحاولات. انشر قواعد Firestore الجديدة أولًا.", 6));
    return;
  }
  if (request !== latestDraftRequest) return;
  docs = [...docs].sort((a, b) => b.data().updatedAt - a.data().updatedAt);
  $("drafts").replaceChildren(...docs.map((d) => {
    const r = d.data();
    return row("drafts", [r.email, r.title, answeredOf(r), durationLabel(r), stamp(r.updatedAt)], [
      ["التفاصيل", () => showAttempt(r)],
      ["حذف", async () => { if (confirm(`حذف هذه المحاولة غير المسلّمة لـ ${r.email}؟`)) { await deleteDoc(d.ref); await showDrafts(); } }]
    ]);
  }));
  if (!docs.length) $("drafts").replaceChildren(emptyRow("لا توجد محاولات غير مسلّمة", 6));
}

let latestRequest = 0;
async function showResults() {
  const email = $("resUser").value;
  const request = ++latestRequest;
  $("resTitle").textContent = email ? "سجل اختبارات المستخدم" : "أحدث 50 نتيجة";
  $("resSummary").textContent = "";
  $("results").replaceChildren(emptyRow("جارٍ التحميل...", 6));
  const results = collection(db, "results");
  /* سجل مستخدم واحد: كل محاولاته، ونرتبها هنا لتفادي الحاجة إلى فهرس مركّب */
  const snap = await getDocs(email ? query(results, where("email", "==", email)) : query(results, orderBy("finishedAt", "desc"), limit(50)));
  if (request !== latestRequest) return;
  const list = snap.docs.map((d) => d.data()).sort((a, b) => b.finishedAt - a.finishedAt);
  if (!email) $("stResults").textContent = list.length;
  else if (list.length) {
    const average = Math.round(list.reduce((n, r) => n + r.pct, 0) / list.length);
    $("resSummary").textContent = `عدد الاختبارات: ${list.length} • المتوسط: ${average}% • أعلى نتيجة: ${Math.max(...list.map((r) => r.pct))}%`;
    const times = list.filter((r) => !durationLabel(r).endsWith("(جزئية)")).map(durationOf).filter((s) => s !== null);
    if (times.length) $("resSummary").textContent += ` • متوسط المدة: ${formatDuration(Math.round(times.reduce((n, s) => n + s, 0) / times.length))}`;
  }
  $("results").replaceChildren(...list.map((r) =>
    row("results", [r.email, r.title, `${r.pct}%`, durationLabel(r), stamp(r.finishedAt)], [["التفاصيل", () => showAttempt(r)]])));
  if (!list.length) $("results").replaceChildren(emptyRow(email ? "لم يحل هذا المستخدم أي اختبار بعد" : "لا توجد نتائج بعد", 6));
}

let users = [];
let messages = [];

function drawUsers(me) {
  const q = $("search").value.trim().toLowerCase();
  const shown = users.filter((d) => `${d.id} ${d.data().name || ""}`.toLowerCase().includes(q));
  $("users").replaceChildren(...shown.map((d) => {
    const u = d.data();
    const actions = [
      ["السجل", async () => { $("resUser").value = d.id; openTab("results"); await Promise.all([showResults(), showDrafts()]); }],
      ["رسالة", () => { $("to").value = d.id; openTab("messages"); $("text").focus(); }]
    ];
    if (d.id !== me) actions.push(
      [u.active ? "إيقاف" : "تفعيل", async () => { await updateDoc(d.ref, { active: !u.active }); await showUsers(me); }],
      ["حذف", async () => {
        if (!confirm(`حذف ${d.id}؟`)) return;
        if (messages.some((m) => m.id === d.id)) await deleteDoc(doc(db, "messages", d.id));
        await deleteDoc(d.ref);
        await showUsers(me);
        await showMessages();
      }]
    );
    return row("users", [d.id, u.name || "", u.role === "admin" ? "مشرف" : "طالب", u.active ? "مفعّل" : "موقوف",
      when(u.lastSeen, "لم يدخل بعد")], actions);
  }));
  if (!shown.length) $("users").replaceChildren(emptyRow("لا توجد حسابات مطابقة", 6));
}

async function showUsers(me) {
  const snap = await getDocs(collection(db, "allowedUsers"));
  users = snap.docs;
  $("stUsers").textContent = users.length;
  $("stActive").textContent = users.filter((d) => d.data().active).length;
  const picked = $("to").value;
  $("to").replaceChildren(new Option("اختر المستخدم...", ""), ...users.map((d) => {
    const name = d.data().name;
    return new Option(name ? `${name} — ${d.id}` : d.id, d.id);
  }));
  $("to").value = users.some((d) => d.id === picked) ? picked : "";
  const viewed = $("resUser").value;
  $("resUser").replaceChildren(new Option("كل المستخدمين", ""), ...[...$("to").options].slice(1).map((o) => new Option(o.text, o.value)));
  $("resUser").value = users.some((d) => d.id === viewed) ? viewed : "";
  drawUsers(me);
}

/* فشل قراءة الرسائل (القواعد لم تُنشر بعد) لا يعطّل بقية اللوحة */
async function showMessages() {
  try {
    messages = (await getDocs(collection(db, "messages"))).docs;
  } catch (e) {
    $("messages").replaceChildren(emptyRow("تعذر قراءة الرسائل. انشر قواعد Firestore الجديدة أولًا.", 4));
    $("stMsgs").textContent = "—";
    return;
  }
  $("stMsgs").textContent = messages.length;
  $("messages").replaceChildren(...messages.map((d) => {
    const m = d.data();
    return row("messages", [d.id, m.text, when(m.sentAt, "")], [
      ["حذف", async () => { if (confirm(`حذف رسالة ${d.id}؟`)) { await deleteDoc(d.ref); await showMessages(); } }]
    ]);
  }));
  if (!messages.length) $("messages").replaceChildren(emptyRow("لا توجد رسائل", 4));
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

  document.querySelectorAll("[data-tab]").forEach((b) => { b.onclick = () => openTab(b.dataset.tab); });
  $("search").oninput = () => drawUsers(me);
  $("resUser").onchange = run(async () => { await Promise.all([showResults(), showDrafts()]); });
  $("attClose").onclick = () => $("attempt").close();
  $("text").oninput = () => { $("count").textContent = $("text").value.length; };
  $("send").onclick = run(async () => {
    const to = $("to").value;
    const text = $("text").value.trim();
    if (!to) return say("اختر المستخدم أولًا.");
    if (!text) return say("اكتب نص الرسالة.");
    $("send").disabled = true;
    try {
      await setDoc(doc(db, "messages", to), { text, sentAt: serverTimestamp() });
      $("text").value = ""; $("count").textContent = "0";
      say(`أُرسلت الرسالة إلى ${to}`);
      await showMessages();
    } finally { $("send").disabled = false; }
  });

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
  await showMessages();
  await showResults();
  await showDrafts();
}

start().catch((e) => { say(`تعذر التحميل: ${e.code || e.message}`); document.documentElement.classList.remove("auth-pending"); });
