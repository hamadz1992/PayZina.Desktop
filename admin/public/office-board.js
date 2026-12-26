// Personal task board per office employee. Stored only in this browser; nothing is executed or sent.
(() => {
  "use strict";
  const KEY = "payzina-office-board-v1";
  const STATUS = { new: "جديدة", doing: "جارية", stuck: "متعثرة", done: "منجزة" };
  const TOOLS = { "": "بدون فتح", "https://claude.ai/new": "Claude", "https://chatgpt.com/": "ChatGPT", "https://gemini.google.com/app": "Gemini" };
  const root = document.getElementById("task-board");
  if (!root) return;
  const $ = id => document.getElementById(id);
  const el = (tag, text) => { const node = document.createElement(tag); if (text) node.textContent = text; return node; };
  const clean = data => (Array.isArray(data?.tasks) ? data.tasks : [])
    .filter(t => t && typeof t.agent === "string" && typeof t.text === "string" && t.text.trim())
    .slice(0, 500)
    .map((t, i) => ({ id: Date.now() + "-" + i, agent: t.agent.slice(0, 60), text: t.text.slice(0, 2000), status: Object.hasOwn(STATUS, t.status) ? t.status : "new", tool: Object.hasOwn(TOOLS, t.tool) ? t.tool : "" }));
  let tasks = [], agent = null;
  try { tasks = clean(JSON.parse(localStorage.getItem(KEY))); } catch { tasks = []; }
  const say = text => { $("board-message").textContent = text; };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ tasks })); } catch { say("تعذر الحفظ في هذا المتصفح، صدّر نسخة."); } };
  for (const [url, label] of Object.entries(TOOLS)) { const option = el("option", label); option.value = url; $("board-tool").append(option); }

  function render() {
    const mine = tasks.filter(t => t.agent === agent);
    const count = status => tasks.filter(t => t.status === status).length;
    $("board-summary").textContent = "كل المكتب: " + count("doing") + " جارية • " + count("stuck") + " متعثرة • " + count("done") + " منجزة";
    $("board-list").replaceChildren(...mine.slice().reverse().map(task => {
      const item = el("li"), text = el("p", task.text), select = el("select"), copy = el("button", task.tool ? "انسخ وافتح " + TOOLS[task.tool] : "انسخ"), remove = el("button", "حذف");
      item.className = "board-item " + task.status;
      copy.type = remove.type = "button";
      select.setAttribute("aria-label", "حالة المهمة");
      for (const [value, label] of Object.entries(STATUS)) { const option = el("option", label); option.value = value; select.append(option); }
      select.value = task.status;
      select.addEventListener("change", () => { task.status = select.value; save(); render(); });
      copy.addEventListener("click", async () => {
        if (task.tool) window.open(task.tool, "_blank", "noopener");
        try {
          await navigator.clipboard.writeText(task.text);
          if (task.status === "new") { task.status = "doing"; save(); render(); }
          say("نُسخت المهمة، الصقها في الأداة.");
        } catch { say("تعذر النسخ، انسخ النص يدوياً."); }
      });
      remove.addEventListener("click", () => { if (confirm("حذف المهمة؟")) { tasks = tasks.filter(t => t !== task); save(); render(); } });
      item.append(text, select, copy, remove);
      return item;
    }));
  }

  $("board-form").addEventListener("submit", event => {
    event.preventDefault();
    const text = $("board-text").value.trim();
    if (!agent || !text) return;
    tasks.push(...clean({ tasks: [{ agent, text, tool: $("board-tool").value }] }));
    $("board-text").value = ""; say(""); save(); render();
  });
  $("board-export").addEventListener("click", () => {
    const link = el("a");
    link.href = URL.createObjectURL(new Blob([JSON.stringify({ tasks }, null, 1)], { type: "application/json" }));
    link.download = "payzina-office-tasks.json"; link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  });
  $("board-import").addEventListener("click", () => $("board-file").click());
  $("board-file").addEventListener("change", async () => {
    const file = $("board-file").files[0]; $("board-file").value = "";
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!Array.isArray(data?.tasks)) throw new Error("invalid");
      if (!confirm("سيُستبدل كل المهام بالنسخة. متابعة؟")) return;
      tasks = clean(data); save(); render(); say("تم الاستيراد.");
    } catch { say("ملف النسخة غير صالح."); }
  });

  window.PayZinaTaskBoard = { select(id, name) { agent = id; $("board-title").textContent = "مهامي مع " + name; root.hidden = false; say(""); render(); } };
})();
