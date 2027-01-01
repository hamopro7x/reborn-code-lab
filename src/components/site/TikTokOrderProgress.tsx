import { Check, Clock3, ReceiptText, ShieldCheck, PackageCheck } from "lucide-react";
import { tikTokOrderProgress } from "@/lib/tiktok/order-progress";

export function TikTokOrderProgress({ status }: { status: string }) {
  const progress = tikTokOrderProgress(status);
  const steps = [
    { label: "إنشاء الطلب", done: true, Icon: ReceiptText },
    { label: "استلام الإيصال", done: progress.receiptReceived, Icon: ReceiptText },
    { label: "مراجعة الموظف", done: progress.paymentReviewed, Icon: ShieldCheck },
    { label: "تنفيذ الموظف", done: progress.staffCompleted, Icon: PackageCheck },
  ];
  const currentStep = progress.stopped || progress.staffCompleted ? -1 : steps.findIndex((step) => !step.done);
  return <section className="card-surface rounded-2xl p-5 my-4" dir="rtl" aria-label="مراحل طلب TikTok">
    <h2 className="font-bold mb-5">متابعة طلب الشحن</h2>
    <ol className="grid grid-cols-2 sm:grid-cols-4 gap-4">
      {steps.map(({ label, done, Icon }, index) => <li key={label} aria-current={index === currentStep ? "step" : undefined} className="flex flex-col items-center gap-2 text-center">
        <span className={`size-10 rounded-full flex items-center justify-center border ${done ? "bg-primary/15 text-primary border-primary/40" : "bg-muted text-muted-foreground border-border"}`}>
          {done ? <Check className="size-5" /> : <Icon className="size-5" />}
        </span>
        <span className={`text-xs font-semibold ${done ? "text-foreground" : "text-muted-foreground"}`}>{label}</span>
        <span className="sr-only">{done ? "تم" : "لم يكتمل"}</span>
        {index === currentStep && <span className="rounded-full bg-primary/10 px-2 py-1 text-[10px] font-semibold text-primary">الخطوة الحالية</span>}
      </li>)}
    </ol>
    <p className="mt-5 text-sm text-muted-foreground flex items-start gap-2"><Clock3 className="size-4 shrink-0 mt-0.5" />
      {progress.stopped ? "الطلب متوقف؛ تواصل مع الموظف لمراجعة السبب قبل أي دفع جديد." : progress.staffCompleted ? "الموظف علّم الطلب مكتمل. الحالة دي مش قراءة لرصيد TikTok ولا إيصال صادر من TikTok." : progress.paymentReviewed ? "تم تأكيد الدفع؛ التنفيذ يدوي بواسطة الموظف بعد مراجعة الحساب والباقة." : "رفع الإيصال مش تأكيد لوصول التحويل. الموظف بيراجع الدفع قبل تنفيذ الشحن."}
    </p>
  </section>;
}