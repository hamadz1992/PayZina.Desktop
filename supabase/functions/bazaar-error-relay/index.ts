
const BOT_TOKEN = String(Deno.env.get("TELEGRAM_BOT_TOKEN") || "");
const CHAT_ID = String(Deno.env.get("TELEGRAM_CHAT_ID") || "");
const WINDOW_MS = 60 * 1000;
const MAX_PER_IP = 20;
const DEDUPE_MS = 5 * 60 * 1000;
const inFlight = new Set<string>();
const ipHits = new Map<string, number[]>();
const fingerprints = new Map<string, { lastSent: number; lastSeen: number; firstSeen: string; count: number }>();
const allowedOrigins = new Set(["https://appassets.androidplatform.net", "null"]);

function json(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers }
  });
}
function clean(value: unknown, max: number) {
  return String(value ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ").slice(0, max).trim();
}
function redact(value: string) {
  return value
    .replace(/(password|passcode|authorization|access[_-]?token|refresh[_-]?token|api[_-]?key|secret|bot[_-]?token)\s*[:=]\s*[^\s,;]+/gi, "$1=[REDACTED]")
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [REDACTED]")
    .replace(/\b\d{8,}:[A-Za-z0-9_-]{20,}\b/g, "[REDACTED_BOT_TOKEN]")
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[REDACTED_EMAIL]")
    .replace(/\b\d{8,}\b/g, "[REDACTED_NUMBER]");
}
function takeRate(ip: string) {
  const now = Date.now();
  const recent = (ipHits.get(ip) || []).filter(t => now - t < WINDOW_MS);
  if (recent.length >= MAX_PER_IP) return false;
  recent.push(now);
  ipHits.set(ip, recent);
  if (ipHits.size > 2000) {
    for (const [key, times] of ipHits) if (!times.some(t => now - t < WINDOW_MS)) ipHits.delete(key);
  }
  return true;
}
function safeSource(value: unknown) {
  const source = String(value || "").toLowerCase();
  return source === "android" ? "ANDROID" : source === "desktop" ? "DESKTOP" : "";
}

function formatReportContext(body: any) {
  const context = body?.context && typeof body.context === "object" && !Array.isArray(body.context) ? body.context : {};
  const fields: string[] = [];
  const section = redact(clean(context.section, 80));
  const operation = redact(clean(context.operation, 40));
  const severity = clean(context.severity, 16).toUpperCase();
  const screen = redact(clean(context.screen, 60));
  const status = Number(context.status);
  if (section) fields.push("Section: " + section);
  if (operation) fields.push("Operation: " + operation);
  if (severity) fields.push("Severity: " + severity);
  if (Number.isFinite(status) && status > 0) fields.push("HTTP Status: " + Math.round(status));
  if (screen) fields.push("Screen: " + screen);
  const count = Number(body?.occurrenceCount);
  if (Number.isFinite(count) && count > 1) fields.push("Occurrences: " + Math.min(9999, Math.round(count)));
  const firstSeen = clean(body?.firstSeen, 40);
  const lastSeen = clean(body?.lastSeen, 40);
  if (firstSeen) fields.push("First Seen: " + firstSeen);
  if (lastSeen) fields.push("Last Seen: " + lastSeen);
  const crumbs = Array.isArray(body?.breadcrumbs) ? body.breadcrumbs.slice(-15) : [];
  const actions = crumbs.map((item: any) => {
    if (!item || typeof item !== "object") return "";
    const kind = redact(clean(item.kind, 24));
    const target = redact(clean(item.target, 60));
    const at = clean(item.at, 32);
    const crumbScreen = redact(clean(item.screen, 50));
    return [at, kind, target, crumbScreen].filter(Boolean).join(" | ");
  }).filter(Boolean);
  if (actions.length) fields.push("Recent Actions:\n" + actions.join("\n"));
  return fields.length ? "Diagnostic Context:\n" + fields.join("\n") : "";
}

function formatDeviceInfo(value: unknown, source: string) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return "";
  const d = value as Record<string, unknown>;
  const pick = (key: string, max = 100) => {
    const raw = d[key];
    if (raw === undefined || raw === null || raw === "") return "";
    return redact(clean(raw, max));
  };
  const number = (key: string) => {
    const raw = d[key];
    const n = typeof raw === "number" ? raw : Number(raw);
    return Number.isFinite(n) && n >= 0 ? String(Math.round(n)) : "";
  };
  const fields = source === "ANDROID"
    ? [
        ["Manufacturer", pick("manufacturer")],
        ["Model", pick("model")],
        ["Android", pick("androidVersion")],
        ["Build", number("buildCode")],
        ["Android SDK", number("androidSdk")],
        ["Architecture", pick("architecture")],
        ["Available RAM", number("availableRamMB") ? number("availableRamMB") + " MB" : ""],
        ["Free Storage", number("availableStorageMB") ? number("availableStorageMB") + " MB" : ""],
        ["Network", pick("network")],
        ["Online", typeof d.online === "boolean" ? (d.online ? "yes" : "no") : ""],
        ["Screen", pick("screen", 30)],
        ["CPU Cores", number("hardwareConcurrency")],
        ["Device Memory", number("deviceMemoryGB") ? number("deviceMemoryGB") + " GB" : ""]
      ]
    : [
        ["Manufacturer", pick("manufacturer")],
        ["Model", pick("model")],
        ["OS", pick("os")],
        ["OS Version", pick("osVersion")],
        ["OS Build", pick("osBuild")],
        ["Architecture", pick("architecture")],
        ["CPU", pick("cpuModel", 120)],
        ["CPU Cores", number("cpuCores")],
        ["Total RAM", number("totalRamMB") ? number("totalRamMB") + " MB" : ""],
        ["Available RAM", number("availableRamMB") ? number("availableRamMB") + " MB" : ""],
        ["Free Storage", number("availableStorageMB") ? number("availableStorageMB") + " MB" : ""],
        ["Network", pick("network")]
      ];
  const lines = fields.filter(([, v]) => Boolean(v)).map(([k, v]) => k + ": " + v);
  return lines.length ? "Device Information:\n" + lines.join("\n") : "";
}
async function sendTelegram(text: string) {
  if (!BOT_TOKEN || !CHAT_ID) throw new Error("Telegram relay is not configured");
  const response = await fetch("https://api.telegram.org/bot" + BOT_TOKEN + "/sendMessage", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: CHAT_ID, text, disable_web_page_preview: true }),
    signal: AbortSignal.timeout(8000)
  });
  if (!response.ok) throw new Error("Telegram delivery failed");
  const result = await response.json() as { ok?: boolean };
  if (!result.ok) throw new Error("Telegram delivery rejected");
}

Deno.serve(async req => {
    const url = new URL(req.url);
    url.pathname = url.pathname.replace(/^\/(?:functions\/v1\/)?bazaar-error-relay\//, "/");
    const origin = req.headers.get("origin");
    const cors: Record<string, string> = {};
    if (origin && allowedOrigins.has(origin)) {
      cors["access-control-allow-origin"] = origin;
      cors["vary"] = "Origin";
      cors["access-control-allow-methods"] = "POST, OPTIONS";
      cors["access-control-allow-headers"] = "content-type";
    } else if (origin) {
      return json({ ok: false }, 403);
    }
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (req.method === "GET" && url.pathname === "/health") {
      return json({ ok: true, service: "bazaar-error-relay", configured: Boolean(BOT_TOKEN && CHAT_ID) });
    }
    if (req.method !== "POST" || url.pathname !== "/api/report") return json({ ok: false }, 404, cors);
    if (Number(req.headers.get("content-length") || 0) > 12000) return json({ ok: false }, 413, cors);
    const ip = (req.headers.get("x-forwarded-for") || "unknown").split(",")[0].trim().slice(0, 64);
    if (!takeRate(ip)) return json({ ok: false, error: "rate_limited" }, 429, cors);
    let body: any;
    try { const raw = await req.text(); if (raw.length > 12000) return json({ok:false},413,cors); body = JSON.parse(raw); } catch { return json({ ok: false }, 400, cors); }
    if (!body || typeof body !== "object" || Array.isArray(body)) return json({ ok: false }, 400, cors);
    const source = safeSource(body.platform);
    const message = redact(clean(body.message, 1800));
    if (!source || !message) return json({ ok: false, error: "invalid_report" }, 400, cors);
    const appVersion = clean(body.appVersion, 40) || "unknown";
    const type = clean(body.type, 60) || "uncaught_error";
    const stack = redact(clean(body.stack, 2200));
    const deviceInfo = formatDeviceInfo(body.deviceInfo, source);
    const fingerprintInput = [source, type, message, stack.slice(0, 500), clean(body?.context?.section, 80), clean(body?.context?.operation, 40)].join("|");
    const fingerprint = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(fingerprintInput));
    const key = Array.from(new Uint8Array(fingerprint)).map(x => x.toString(16).padStart(2, "0")).join("");
    const now = Date.now();
    const incomingCount = Math.max(1, Math.min(9999, Math.round(Number(body?.occurrenceCount) || 1)));
    const endpoint = String(Deno.env.get("SUPABASE_URL") || "").replace(/\/$/, "");
    const secret = String(Deno.env.get("MONITORING_INGEST_SECRET") || "");
    if (!endpoint || !secret) return json({ok:false,error:"storage_not_configured"},503,cors);
    const reportIdentity = JSON.stringify([key,clean(body.id,100),clean(body.firstSeen,40),clean(body.lastSeen,40),incomingCount,clean(body.appVersion,40)]);
    const reportHash = await crypto.subtle.digest("SHA-256",new TextEncoder().encode(reportIdentity));
    const reportKey = Array.from(new Uint8Array(reportHash)).map(x=>x.toString(16).padStart(2,"0")).join("");
    const severity = clean(body?.context?.severity,16).toLowerCase();
    try {
      const stored = await fetch(endpoint+"/functions/v1/monitoring-ingest",{
        method:"POST",headers:{"content-type":"application/json","x-monitoring-secret":secret},
        body:JSON.stringify({p_source:source.toLowerCase(),p_section:redact(clean(body?.context?.section,80))||"unknown",p_fingerprint:key,p_severity:["info","warning","error","critical"].includes(severity)?severity:"error",p_message:message,p_report_key:reportKey,p_count:incomingCount,p_context:{type:redact(type),version:redact(appVersion),diagnostics:formatReportContext(body),device:deviceInfo,stack}}),
        signal:AbortSignal.timeout(10000)
      });
      if(!stored.ok || !(await stored.json()).ok) return json({ok:false,error:"storage_failed"},503,cors);
    } catch {return json({ok:false,error:"storage_failed"},503,cors);}
    if (!BOT_TOKEN || !CHAT_ID) return json({ok:true},202,cors);
    if (inFlight.has(key)) return json({ ok: false, error: "delivery_in_progress" }, 503, cors);
    const previous = fingerprints.get(key);
    if (previous && now - previous.lastSent < DEDUPE_MS) {
      previous.count = Math.min(9999, previous.count + incomingCount);
      previous.lastSeen = now;
      return json({ ok: true, deduplicated: true, aggregated: previous.count }, 202, cors);
    }
    const occurrenceCount = Math.min(9999, incomingCount + (previous?.count || 0));
    const firstSeen = previous?.firstSeen || clean(body?.firstSeen, 40) || new Date(now).toISOString();
    const lastSeen = new Date(now).toISOString();
    const diagnosticContext = formatReportContext({ ...body, occurrenceCount, firstSeen, lastSeen });
    inFlight.add(key);
    if (fingerprints.size > 3000) {
      for (const [k, value] of fingerprints) if (now - value.lastSeen > 60 * 60 * 1000) fingerprints.delete(k);
    }
    const text = [
      "🚨 BazaarKolchi error",
      "Source: " + source,
      "Type: " + type,
      "Version: " + appVersion,
      "Time: " + new Date().toISOString(),
      deviceInfo ? "\n" + deviceInfo : "",
      diagnosticContext ? "\n" + diagnosticContext : "",
      "",
      "Message:",
      message,
      stack ? "\nStack:\n" + stack : ""
    ].join("\n").slice(0, 3800);
    try {
      await sendTelegram(text);
      fingerprints.set(key, { lastSent: Date.now(), lastSeen: Date.now(), firstSeen, count: 0 });
      return json({ ok: true }, 202, cors);
    } catch {
      return json({ ok: false, error: "delivery_failed" }, 503, cors);
    } finally {
      inFlight.delete(key);
    }
  });
