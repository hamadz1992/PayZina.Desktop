const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const validTime = value => {
  const time = value ? new Date(value).getTime() : NaN;
  return Number.isFinite(time) ? time : null;
};
const recent = (value, since) => {
  const time = validTime(value);
  return time !== null && time >= since;
};
const latest = values => values.map(validTime).filter(Number.isFinite).sort((a, b) => b - a)[0] || null;
const iso = value => value === null ? null : new Date(value).toISOString();

export function evaluateSecuritySignals({ loginAttempts = [], rekeyAttempts = [], auditLogs = [], now = Date.now() } = {}) {
  const since72h = now - 72 * HOUR;
  const since24h = now - DAY;
  const freshLogins = loginAttempts.filter(row => recent(row.updated_at, since72h));
  const freshRekeys = rekeyAttempts.filter(row => recent(row.updated_at, since72h));
  const freshAudit = auditLogs.filter(row => recent(row.created_at, since72h));
  const activeBlocks = loginAttempts.filter(row => {
    const until = validTime(row.blocked_until);
    return until !== null && until > now;
  }).length;
  const repeatedLoginFailures = freshLogins.filter(row => recent(row.updated_at, since24h) && Number(row.failed_count) >= 5).length;
  const repeatedRekeyAttempts = freshRekeys.filter(row => recent(row.updated_at, since24h) && Number(row.attempt_count) >= 3).length;
  const reasons = [];
  if (activeBlocks) reasons.push(`يوجد ${activeBlocks} حظر دخول ما زال سارياً.`);
  if (repeatedLoginFailures) reasons.push(`رُصدت ${repeatedLoginFailures} حالة بلغت 5 إخفاقات دخول أو أكثر خلال 24 ساعة.`);
  if (repeatedRekeyAttempts) reasons.push(`رُصدت ${repeatedRekeyAttempts} حالة بلغت 3 محاولات اعتماد أو أكثر خلال 24 ساعة.`);
  const hasFreshEvidence = freshLogins.length > 0 || freshRekeys.length > 0 || freshAudit.length > 0;
  const status = reasons.length ? "needs_intervention" : hasFreshEvidence ? "healthy" : "no_data";
  const lastLogin = latest(loginAttempts.map(row => row.updated_at));
  const lastRekey = latest(rekeyAttempts.map(row => row.updated_at));
  const lastAudit = latest(auditLogs.map(row => row.created_at));
  const evidence = [
    `محاولات الدخول المسجلة خلال 72 ساعة: ${freshLogins.length}`,
    `محاولات إعادة اعتماد التثبيت خلال 72 ساعة: ${freshRekeys.length}`,
    `سجلات التدقيق خلال 72 ساعة: ${freshAudit.length}`,
    `آخر تحديث لمحاولات الدخول: ${iso(lastLogin) || "غير مسجل"}`,
    `آخر تحديث لإعادة الاعتماد: ${iso(lastRekey) || "غير مسجل"}`,
    `آخر سجل تدقيق: ${iso(lastAudit) || "غير مسجل"}`
  ];
  return {
    status,
    summary: reasons.join(" ") || (hasFreshEvidence
      ? "توجد إشارات أمنية حديثة ضمن المصادر المتاحة، ولم تتجاوز قواعد التنبيه المحددة."
      : "لا توجد سجلات أمنية حديثة خلال آخر 72 ساعة؛ لا يمكن تأكيد سلامة الأجهزة أو الملفات أو الأكواد."),
    reasons,
    evidence,
    coverage: "محاولات دخول السحابة، محاولات إعادة اعتماد التثبيت، وسجل التدقيق فقط؛ لا يوجد فحص ملفات أو عمليات Windows أو Android.",
    checkedAt: new Date(now).toISOString()
  };
}

export function evaluateDiagnosticSignals({
  devices = [], stores = [], syncStates = [], syncEvents = [], passwordResets = [], backupRequests = [], now = Date.now()
} = {}) {
  const since72h = now - 72 * HOUR;
  const pendingLimit = now - HOUR;
  const activeStoreIds = new Set(stores.filter(row => row.status === "active").map(row => String(row.store_id)));
  const freshDevices = devices.filter(row =>
    ["approved", "active"].includes(row.status) &&
    activeStoreIds.has(String(row.store_id)) &&
    recent(row.last_seen_at, since72h)
  );
  const staleDevices = devices.filter(row => {
    if (!["approved", "active"].includes(row.status) || !activeStoreIds.has(String(row.store_id))) return false;
    const seen = validTime(row.last_seen_at);
    return seen === null || seen < since72h;
  });
  const freshEvents = syncEvents.filter(row =>
    activeStoreIds.has(String(row.store_id)) && recent(row.received_at, since72h)
  );
  const appliedByStore = new Map(syncStates.map(row => [String(row.store_id), Number(row.last_applied_sequence || 0)]));
  const pendingEvents = syncEvents.filter(row =>
    activeStoreIds.has(String(row.store_id)) &&
    appliedByStore.has(String(row.store_id)) &&
    Number(row.sequence) > appliedByStore.get(String(row.store_id))
  );
  const stuckEvents = pendingEvents.filter(row => {
    const received = validTime(row.received_at);
    return received !== null && received < pendingLimit;
  });
  const recentRequests = [...passwordResets, ...backupRequests].filter(row => recent(row.created_at, since72h));
  const failedRequests = recentRequests.filter(row => row.status === "failed");
  const stuckRequests = recentRequests.filter(row =>
    ["pending", "processing"].includes(row.status) &&
    (validTime(row.created_at) ?? now) < pendingLimit
  );
  const reasons = [];
  if (staleDevices.length) reasons.push(`يوجد ${staleDevices.length} جهاز معتمد لم يرسل Heartbeat خلال 72 ساعة.`);
  if (stuckEvents.length) reasons.push(`يوجد ${stuckEvents.length} حدث مزامنة لم يُطبّق منذ أكثر من ساعة.`);
  if (failedRequests.length) reasons.push(`يوجد ${failedRequests.length} طلب استعادة أو نسخ احتياطي فاشل خلال 72 ساعة.`);
  if (stuckRequests.length) reasons.push(`يوجد ${stuckRequests.length} طلب استعادة أو نسخ احتياطي عالق لأكثر من ساعة.`);
  const hasFreshEvidence = freshDevices.length > 0 || freshEvents.length > 0 || recentRequests.length > 0;
  const status = reasons.length ? "needs_intervention" : hasFreshEvidence ? "healthy" : "no_data";
  const latestDevice = latest(freshDevices.map(row => row.last_seen_at));
  const latestEvent = latest(freshEvents.map(row => row.received_at));
  const evidence = [
    `الأجهزة النشطة ذات Heartbeat حديث: ${freshDevices.length} من ${devices.length}`,
    `أحداث المزامنة خلال 72 ساعة: ${freshEvents.length}`,
    `أحداث المتاجر النشطة التي لم يؤكد Windows تطبيقها لأكثر من ساعة: ${stuckEvents.length}`,
    `طلبات الاستعادة/النسخ الاحتياطي الحديثة: ${recentRequests.length}`,
    `الطلبات الفاشلة أو العالقة: ${failedRequests.length + stuckRequests.length}`,
    `آخر Heartbeat: ${iso(latestDevice) || "غير مسجل"}`,
    `آخر حدث مزامنة: ${iso(latestEvent) || "غير مسجل"}`,
    "فحص واجهة PayZina Admin نفسها نجح في جلب هذه المؤشرات."
  ];
  return {
    status,
    summary: reasons.join(" ") || (hasFreshEvidence
      ? "المؤشرات التشغيلية الحديثة المتاحة لا تعرض طلبات فاشلة أو أحداثاً عالقة."
      : "لا توجد Heartbeat أو أحداث أو طلبات حديثة تكفي لتقييم الأعطال."),
    reasons,
    evidence,
    coverage: "مؤشرات Cloud Relay والأجهزة والمزامنة وطلبات الاستعادة/النسخ الاحتياطي فقط؛ لا توجد سجلات انهيار التطبيقات أو أخطاء التثبيت أو سجلات Windows/Android.",
    checkedAt: new Date(now).toISOString()
  };
}
