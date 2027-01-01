/* إشعار "جديد على المنصة": يقارن المحتوى الحالي بآخر نسخة شافها المستخدم على هذا الجهاز */
const hash = (s) => { let h = 5381; for (const c of String(s)) h = ((h * 33) ^ c.codePointAt(0)) >>> 0; return h.toString(36); };

export function snapshot(data) {
  const snap = {};
  const add = (key, title, item) => {
    snap[key] = { title, q: (item.quiz || []).map((q) => hash(q.question)), v: (item.vocabulary || []).map((v) => hash(JSON.stringify(v))) };
  };
  (data.sections || []).forEach((s) => (s.lectures || []).forEach((l) => add(`s${s.id}-${l.id}`, `${s.title} - ${l.title}`, l)));
  (data.languages || []).forEach((g) => add(`g${g.id}`, g.name || g.title || g.id, g));
  return snap;
}

export function diff(old, now) {
  const news = [];
  for (const [key, item] of Object.entries(now)) {
    const prev = old[key];
    const q = item.q.filter((h) => !prev?.q.includes(h)).length;
    const v = item.v.filter((h) => !prev?.v.includes(h)).length;
    const parts = [];
    if (q) parts.push(`${q} أسئلة جديدة`);
    if (v) parts.push(`${v} كلمات جديدة`);
    if (!prev) news.push(`محاضرة جديدة: ${item.title}${parts.length ? ` (${parts.join("، ")})` : ""}`);
    else if (parts.length) news.push(`${item.title}: ${parts.join("، ")}`);
  }
  return news;
}

export function showUpdates(user) {
  try {
    const data = typeof platformData !== "undefined" ? platformData : window.platformData;
    const key = `masar_content_seen:${user.email.toLowerCase()}`;
    const now = snapshot(data);
    const save = () => localStorage.setItem(key, JSON.stringify(now));
    const old = JSON.parse(localStorage.getItem(key));
    if (!old) return save(); /* أول زيارة: نحفظ فقط */
    const news = diff(old, now);
    if (!news.length) return save();

    const box = document.createElement("dialog");
    box.className = "user-msg";
    box.innerHTML = `<span class="user-msg-icon"><i class="fa-solid fa-bell" aria-hidden="true"></i></span>
      <h2>جديد على المنصة</h2><ul style="list-style:none;padding:0;text-align:start;margin-bottom:18px"></ul>
      <button type="button" class="btn btn-primary">حسناً</button>`;
    news.forEach((text) => {
      const li = document.createElement("li");
      li.textContent = text;
      li.style.cssText = "padding:8px 0;border-bottom:1px solid var(--color-border)";
      box.querySelector("ul").appendChild(li);
    });
    box.querySelector("button").onclick = () => { save(); box.close(); };
    box.addEventListener("cancel", save);
    box.addEventListener("close", () => box.remove());
    document.body.appendChild(box);
    box.showModal();
  } catch (e) { console.warn("تعذر عرض الإشعار", e.message); }
}
