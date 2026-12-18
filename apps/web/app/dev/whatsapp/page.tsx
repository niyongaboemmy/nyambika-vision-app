"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";

interface Message { id: string; from: "me" | "nyambika"; body: string; at: string }

/** Links in replies point at the public web address; here they open on this app, wherever it runs. */
const here = (url: string) => {
  try {
    const u = new URL(url);
    return `${u.pathname}${u.search}${u.hash}`;
  } catch {
    return url;
  }
};

/**
 * Development stand-in for Nyambika's WhatsApp number (Try-on on WhatsApp). It posts to the same webhook Meta calls,
 * as the signed-in shopper's phone, with the photo inline (accepted only outside production), and shows the replies
 * from the messaging outbox: the look on the twin, then links to buy one like it or ask a tailor.
 */
export default function WhatsAppStandIn() {
  const { me } = useSession();
  const [thread, setThread] = useState<Message[]>([]);
  const [phone, setPhone] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  const load = useCallback(() => api<{ phone: string; messages: Message[] }>("/whatsapp/dev/thread").then((r) => { setPhone(r.phone); setThread(r.messages); }, () => undefined), []);
  useEffect(() => {
    if (!me) return;
    void load();
    const id = setInterval(load, 2500);
    return () => clearInterval(id);
  }, [me, load]);
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth" }); }, [thread.length]);

  async function post(message: object) {
    if (!phone) return;
    setSending(true);
    try {
      await api("/whatsapp/webhook", { method: "POST", json: { entry: [{ changes: [{ value: { messages: [{ from: phone.replace(/\D/g, ""), id: `dev-${Date.now()}`, ...message }] } }] }] } });
      setTimeout(load, 400);
    } finally {
      setSending(false);
    }
  }
  async function photo(file: File) {
    const b64 = await new Promise<string>((ok) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1]); r.readAsDataURL(file); });
    await post({ type: "image", image: { data_b64: b64 } });
  }

  if (!me) return <p className="p-6">Sign in first: the stand-in writes as your phone number.</p>;
  return (
    <div className="mx-auto flex h-dvh max-w-md flex-col bg-[#efe7de]">
      <header className="flex items-center gap-3 bg-[#075e54] px-4 py-3 text-[#fff]">
        <span className="grid size-10 place-items-center rounded-full bg-[#fff]/15 font-bold">N</span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">Nyambika</p>
          <p className="text-xs opacity-80">Development stand-in · as {phone ?? "…"}</p>
        </div>
      </header>
      <div role="log" aria-label="Conversation" className="flex-1 space-y-2 overflow-y-auto px-3 py-4">
        {thread.map((m) => (
          <div key={m.id} className={`flex ${m.from === "me" ? "justify-end" : "justify-start"}`}>
            <div data-from={m.from} className={`max-w-[82%] whitespace-pre-wrap rounded-[14px] px-3 py-2 text-[15px] leading-snug shadow-sm ${m.from === "me" ? "rounded-tr-sm bg-[#d9fdd3] text-[#111b21]" : "rounded-tl-sm bg-[#fff] text-[#111b21]"}`}>
              {m.body.split("\n").map((line, i) => {
                const img = line.match(/^\[image\] (\S+)/);
                if (img) return <img key={i} src={here(img[1])} alt="You, wearing it. AI preview" className="my-1 w-full rounded-[10px]" />;
                const link = line.match(/^(.*?)(https?:\/\/\S+)$/);
                if (link) return <a key={i} href={here(link[2])} className="block font-semibold text-[#027eb5]">{link[1].replace(/:\s*$/, "") || here(link[2])}</a>;
                return line === "[photo]" ? <p key={i} className="flex items-center gap-1.5 text-[#54656f]"><Icon name="camera" className="size-4" /> Photo</p> : <p key={i}>{line}</p>;
              })}
            </div>
          </div>
        ))}
        <div ref={end} />
      </div>
      <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) void post({ type: "text", text: { body: text.trim() } }).then(() => setText("")); }} className="flex items-center gap-2 bg-[#f0f2f5] p-2">
        <label className="grid size-11 cursor-pointer place-items-center rounded-full text-[#54656f] hover:bg-[#fff]">
          <Icon name="camera" className="size-6" />
          <input type="file" accept="image/*" aria-label="Send a photo" className="sr-only" disabled={sending} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void photo(f); }} />
        </label>
        <input value={text} onChange={(e) => setText(e.target.value)} aria-label="Message" placeholder="Message" className="min-h-11 flex-1 rounded-full bg-[#fff] px-4 text-[15px] outline-none" />
        <button type="submit" aria-label="Send" disabled={sending} className="grid size-11 place-items-center rounded-full bg-[#00a884] text-[#fff]"><Icon name="send" className="size-5" /></button>
      </form>
    </div>
  );
}
