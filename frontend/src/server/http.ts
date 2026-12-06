/** Every error leaves the API as {"error": "message"}, with the same Arabic messages as before. */
export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export const bad = (m: string) => new HttpError(400, m);
export const unauthorized = (m: string) => new HttpError(401, m);
export const forbidden = (m: string) => new HttpError(403, m);
export const notFound = (m: string) => new HttpError(404, m);
export const conflict = (m: string) => new HttpError(409, m);

export const UNREADABLE = "بيانات غير صالحة، تأكد من الحقول وحاول مرة ثانية";
export const UNEXPECTED = "حدث خطأ غير متوقع. حاول مرة ثانية، وإذا تكرر أخبر المدير.";

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

export function errorBody(status: number, message: string): Response {
  return json({ error: message }, status);
}

/** The database refused the write. Only a unique-key clash is really a duplicate. */
export function fromDbError(e: any): Response | null {
  if (!e || typeof e !== "object" || !("sqlState" in e)) return null;
  const code: number = e.errno ?? 0;
  const state: string = String(e.sqlState ?? "");
  if (code === 1062) {
    return errorBody(409, "هذه القيمة موجودة مسبقاً (نفس اللون والمقاس لنفس الموديل، أو نفس الـ SKU)");
  }
  if (code === 1264) return errorBody(400, "الرقم أكبر من المسموح");
  if (code === 1406) return errorBody(400, "النص أطول من المسموح");
  if (code === 1213 || code === 1205) return null;   // deadlock / lock wait: unexpected, logged as such
  if (state.startsWith("23") || state.startsWith("22") || [1048, 1265, 1366, 1452, 1451, 3819, 4025].includes(code)) {
    return errorBody(400, "لا يمكن حفظ هذه القيم، تأكد من الحقول وحاول مرة ثانية");
  }
  return null;
}
