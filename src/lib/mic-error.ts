/** Plain Arabic reason for a failed microphone start, so the user knows what to fix. */
export function micErrorMessage(error: unknown): string {
  const name = error instanceof Error ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "الميكروفون مقفول للموقع؛ اسمح باستخدامه من علامة القفل جنب عنوان الموقع وجرّب تاني";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "مفيش ميكروفون متوصل بالجهاز";
  if (name === "NotReadableError" || name === "AbortError") return "الميكروفون مستخدم من برنامج تاني أو مقفول من إعدادات الجهاز";
  if (name === "NotSupportedError") return "التسجيل غير متاح في المتصفح؛ تقدر ترفع ملف صوتي";
  return error instanceof Error && error.message ? error.message : "تعذر تشغيل الميكروفون";
}
