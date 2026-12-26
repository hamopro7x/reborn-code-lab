import { Coins } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogTrigger, AlertDialogContent, AlertDialogHeader,
  AlertDialogTitle, AlertDialogDescription, AlertDialogFooter,
  AlertDialogCancel, AlertDialogAction,
} from "@/components/ui/alert-dialog";

export function TikTokRechargeButton({ accountName }: { accountName: string }) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button size="sm" variant="outline"><Coins className="ml-1 size-4" />فتح صفحة شحن TikTok</Button>
      </AlertDialogTrigger>
      <AlertDialogContent dir="rtl" className="max-w-[calc(100%-2rem)] sm:max-w-lg">
        <AlertDialogHeader className="text-right sm:text-right">
          <AlertDialogTitle>قبل فتح صفحة شحن TikTok</AlertDialogTitle>
          <AlertDialogDescription className="leading-7">
            الحساب اللي اخترته هنا هو «{accountName}»، لكن الزر مش بيختاره تلقائيًا في TikTok.
            هتنتقل لصفحة الشحن الرسمية في نفس التبويب، خارج موقعنا. ربط الحساب هنا مش بيسجّلك دخوله على صفحة الدفع؛
            اتأكد إن الحساب الظاهر هناك هو «{accountName}» قبل الدفع، وبدّل الحساب لو مختلف.
            مفيش أي مبلغ هيتخصم بمجرد فتح الصفحة.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="gap-2">
          <AlertDialogCancel>إلغاء</AlertDialogCancel>
          <AlertDialogAction asChild>
            <a href="https://www.tiktok.com/coin" target="_self" rel="noreferrer">فتح صفحة الشحن</a>
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}