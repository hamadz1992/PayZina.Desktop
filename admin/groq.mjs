// Runs one board task through Groq. The model only receives the task text and the employee name: no tools, files or database.
const URL_ = "https://api.groq.com/openai/v1/chat/completions";
export const GROQ_MODEL = "openai/gpt-oss-120b";

export async function runBoardTask({ taskText, agentName } = {}, { apiKey = process.env.GROQ_API_KEY, fetchImpl = fetch } = {}) {
  const text = typeof taskText === "string" ? taskText.trim() : "";
  const name = typeof agentName === "string" ? agentName.trim().slice(0, 60) : "";
  if (!text || text.length > 2000) return { status: 400, body: { error: "نص المهمة فارغ أو أطول من 2000 حرف." } };
  if (!apiKey) return { status: 503, body: { error: "لم يُضف GROQ_API_KEY في Railway بعد." } };
  let response;
  try {
    response = await fetchImpl(URL_, {
      method: "POST",
      headers: { authorization: "Bearer " + apiKey, "content-type": "application/json" },
      body: JSON.stringify({
        model: GROQ_MODEL,
        max_completion_tokens: 2048,
        reasoning_effort: "low",
        messages: [
          { role: "system", content: "أنت موظف في مكتب PayZina" + (name ? " باسم " + name : "") + ". أجب بالعربية باختصار ووضوح. لا تملك وصولاً إلى ملفات أو قواعد بيانات أو أجهزة، ولا تنفذ أي تغيير. لا تدّعِ أنك فحصت شيئاً لم يُرسل إليك، واطلب ما ينقصك." },
          { role: "user", content: text }
        ]
      }),
      signal: AbortSignal.timeout(45000)
    });
  } catch {
    return { status: 502, body: { error: "تعذر الاتصال بـ Groq، حاول لاحقاً." } };
  }
  if (response.status === 429) return { status: 429, body: { error: "بلغت حد الخطة المجانية، حاول لاحقاً." } };
  if (!response.ok) return { status: 502, body: { error: "رفض Groq الطلب (" + response.status + "). تحقق من المفتاح." } };
  const payload = await response.json().catch(() => null);
  const reply = String(payload?.choices?.[0]?.message?.content || "").trim();
  if (!reply) return { status: 502, body: { error: "لم يصل رد من النموذج." } };
  return { status: 200, body: { reply: reply.slice(0, 12000) } };
}
