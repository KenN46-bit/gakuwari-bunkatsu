// 運賃計算エンジン（Farert, WebAssembly）を動かす Worker。
import create from './engine/farert.js';
const ready = create({ locateFile: p => new URL('./engine/' + p, import.meta.url).href, print() {}, printErr() {} })
  .then(m => { m.openDatabase(); return m; });

function calc(M, route) {
  const f = new M.Farert();
  try {
    const rc = JSON.parse(f.buildRoute(route)).rc;
    if (rc < 0) return null;
    const r = JSON.parse(f.getFareInfoObjectJson().replaceAll('\u0000', ''));
    if (r.fareResultCode !== 0 || !(r.fare > 0)) return null;
    return r;
  } finally { f.delete(); }
}

onmessage = async ({ data: { id, scripts, detail } }) => {
  try {
    const M = await ready;
    postMessage({ id, result: scripts.map(s => {
      const r = calc(M, s);
      if (!r) return null;
      const stu = r.isAcademicFare && r.academicFare < r.fare ? r.academicFare : 0;
      return detail ? {
        fare: r.fare, student: stu, km: r.totalSalesKm, days: r.ticketAvailDays,
        begin: r.beginStation, end: r.endStation, special: r.isSpecificFare, messages: r.messages,
      } : [r.fare, stu];
    }) });
  } catch (e) { postMessage({ id, error: String(e?.message || e) }); }
};
