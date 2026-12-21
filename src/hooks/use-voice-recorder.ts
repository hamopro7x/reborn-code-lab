import { useEffect, useRef, useState } from "react";
import { CHAT_MAX_BYTES } from "@/lib/chat-rules";
import { micErrorMessage } from "@/lib/mic-error";

/** Microphone recording for a chat input: start, pause, cancel, or stop and hand the file to `onDone`. */
export function useVoiceRecorder(onDone: (file: File) => void, onError: (message: string) => void) {
  const [recording, setRecording] = useState(false);
  const [paused, setPaused] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const discard = useRef(false);
  const active = useRef(true);
  const done = useRef(onDone); done.current = onDone;
  useEffect(() => { active.current = true; return () => {
    active.current = false;
    if (recorder.current) recorder.current.onstop = null;
    if (recorder.current && recorder.current.state !== "inactive") recorder.current.stop();
    stream.current?.getTracks().forEach((track) => track.stop());
  }; }, []);
  useEffect(() => {
    if (!recording || paused) return;
    const timer = window.setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [recording, paused]);
  const start = async () => {
    let acquired: MediaStream | null = null;
    try {
      if (!navigator.mediaDevices || typeof MediaRecorder === "undefined") throw new Error("التسجيل غير متاح في المتصفح؛ تقدر ترفع ملف صوتي");
      const mic = await navigator.mediaDevices.getUserMedia({ audio: true }); acquired = mic;
      // The window may have closed while the browser was asking for the microphone.
      if (!active.current) { mic.getTracks().forEach((track) => track.stop()); return; }
      stream.current = mic;
      const type = ["audio/webm", "audio/mp4", "audio/ogg"].find((mime) => MediaRecorder.isTypeSupported(mime));
      const rec = new MediaRecorder(mic, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 32000 }); recorder.current = rec;
      const chunks: Blob[] = []; let total = 0;
      rec.ondataavailable = (event) => { chunks.push(event.data); total += event.data.size; if (total > CHAT_MAX_BYTES && rec.state !== "inactive") rec.stop(); };
      rec.onstop = () => {
        mic.getTracks().forEach((track) => track.stop()); setRecording(false); setPaused(false);
        const mime = rec.mimeType.split(";")[0] || "audio/webm";
        const extension = mime === "audio/mp4" ? "m4a" : mime === "audio/ogg" ? "ogg" : "webm";
        if (active.current && !discard.current) done.current(new File(chunks, `تسجيل-${Date.now()}.${extension}`, { type: mime }));
      };
      discard.current = false; setSeconds(0); setPaused(false); rec.start(1000); setRecording(true);
    } catch (error) { acquired?.getTracks().forEach((track) => track.stop()); onError(micErrorMessage(error)); }
  };
  const stop = (keep: boolean) => { discard.current = !keep; const rec = recorder.current; if (rec && rec.state !== "inactive") rec.stop(); else { setRecording(false); setPaused(false); } };
  const togglePause = () => { const rec = recorder.current; if (!rec) return; if (rec.state === "recording") { rec.pause(); setPaused(true); } else if (rec.state === "paused") { rec.resume(); setPaused(false); } };
  return { recording, paused, seconds, getStream: () => stream.current, start, send: () => stop(true), cancel: () => stop(false), togglePause };
}
