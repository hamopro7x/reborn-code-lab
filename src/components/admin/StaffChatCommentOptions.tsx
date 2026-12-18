import { AtSign, CheckCheck, Settings2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { allChatEmployeeIds, type ChatState } from "@/lib/chat-rules";
import type { CommentTargets } from "@/lib/chat-comment-rules";

type Props = { state: ChatState; value: CommentTargets; onChange: (value: CommentTargets) => void; disabled?: boolean };
export function StaffChatCommentOptions({ state, value, onChange, disabled = false }: Props) {
  const ids = allChatEmployeeIds(state.members);
  const employees = ids.map((id) => state.members.find((member) => member.id === id)!).filter(Boolean);
  const unavailable = disabled || !state.commentTargeting;
  const [mentionsOpen, setMentionsOpen] = useState(false);
  const [mandatoryOpen, setMandatoryOpen] = useState(false);
  const toggle = (values: string[], id: string, checked: boolean) => checked ? [...new Set([...values, id])] : values.filter((item) => item !== id);
  return <>
    <DropdownMenuSeparator />
    <>
      <DropdownMenuItem className="staff-chat-attachment-item" disabled={unavailable} onSelect={(e) => { e.preventDefault(); setMentionsOpen(!mentionsOpen); setMandatoryOpen(false); }}><AtSign className="staff-chat-media-icon" /><span>منشن / تحديد الموظفين {value.everyone ? "الجميع" : value.mentions.length || ""}</span></DropdownMenuItem>
      {mentionsOpen && <>
        {state.role === "admin" && <DropdownMenuCheckboxItem className="min-h-10" checked={value.everyone} onSelect={(e) => e.preventDefault()} onCheckedChange={(checked) => { setMentionsOpen(true); onChange({ ...value, everyone: checked }); }}>الجميع</DropdownMenuCheckboxItem>}
        {employees.map((member) => <DropdownMenuCheckboxItem key={member.id} className="min-h-10" checked={value.mentions.includes(member.id)} disabled={value.everyone} onSelect={(e) => e.preventDefault()} onCheckedChange={(checked) => { setMentionsOpen(true); onChange({ ...value, mentions: toggle(value.mentions, member.id, checked) }); }}>@{member.name}</DropdownMenuCheckboxItem>)}
        <DropdownMenuSeparator /><DropdownMenuItem className="justify-center">تم</DropdownMenuItem>
      </>}
    </>
    {state.role === "admin" && <>
      <DropdownMenuItem className="staff-chat-attachment-item" disabled={unavailable} onSelect={(e) => { e.preventDefault(); setMandatoryOpen(!mandatoryOpen); setMentionsOpen(false); }}><CheckCheck className="staff-chat-media-icon" /><span>قراءة إجبارية {value.mandatory ? value.mandatoryMentions.length : ""}</span></DropdownMenuItem>
      {mandatoryOpen && <>
        <DropdownMenuCheckboxItem className="min-h-10" checked={value.mandatory} onSelect={(e) => e.preventDefault()} onCheckedChange={(checked) => { setMandatoryOpen(true); onChange({ ...value, mandatory: checked, mandatoryMentions: checked ? value.mandatoryMentions : [] }); }}>تفعيل القراءة الإجبارية</DropdownMenuCheckboxItem>
        <DropdownMenuSeparator />
        <DropdownMenuCheckboxItem className="min-h-10" checked={ids.length > 0 && ids.every((id) => value.mandatoryMentions.includes(id))} disabled={!value.mandatory} onSelect={(e) => e.preventDefault()} onCheckedChange={(checked) => onChange({ ...value, mandatoryMentions: checked ? ids : [] })}>الكل</DropdownMenuCheckboxItem>
        {employees.map((member) => <DropdownMenuCheckboxItem key={member.id} className="min-h-10" checked={value.mandatoryMentions.includes(member.id)} disabled={!value.mandatory} onSelect={(e) => e.preventDefault()} onCheckedChange={(checked) => onChange({ ...value, mandatoryMentions: toggle(value.mandatoryMentions, member.id, checked) })}>@{member.name}</DropdownMenuCheckboxItem>)}
        <DropdownMenuSeparator /><DropdownMenuItem className="justify-center">تم</DropdownMenuItem>
      </>}
    </>}
  </>;
}

export function StaffChatCommentOptionsMenu({ compact = false, ...props }: Props & { compact?: boolean }) {
  return <DropdownMenu dir="rtl">
    <DropdownMenuTrigger asChild><Button type="button" variant="outline" size={compact ? "icon" : "default"} className="shrink-0" disabled={props.disabled} aria-label="إعدادات التعليق"><Settings2 className="size-4" />{!compact && "إعدادات التعليق"}</Button></DropdownMenuTrigger>
    <DropdownMenuContent side="top" align="end" collisionPadding={12} className="staff-chat-attachment-menu w-56 max-w-[calc(100vw-24px)] p-1.5" aria-label="إعدادات التعليق"><StaffChatCommentOptions {...props} /></DropdownMenuContent>
  </DropdownMenu>;
}