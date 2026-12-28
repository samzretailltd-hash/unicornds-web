import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebase-admin";

// Extensions report a filler product that no longer works (sold out, gone,
// not enough stock). Sends ONE Telegram alert per product per 6 hours and
// counts reports on the Firestore doc. No auth (public), so everything is
// validated and throttled server-side.
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const productId = String(body.productId || "");
    const region = /^[A-Z]{2}$/.test(String(body.region || "")) ? body.region : "UK";
    const why = String(body.why || "").slice(0, 120);
    if (!/^\d{6,22}$/.test(productId)) {
      return NextResponse.json({ ok: false }, { status: 400 });
    }

    // Only care about products that are actually in our list
    const snap = await adminDb
      .collection("filler_products")
      .where("productId", "==", productId)
      .where("region", "==", region)
      .limit(1)
      .get();
    if (snap.empty) return NextResponse.json({ ok: true }); // unknown id -> ignore quietly

    const doc = snap.docs[0];
    const d = doc.data() as any;
    const now = Date.now();
    const lastAlert = Number(d.last_alert_at) || 0;

    await doc.ref.update({
      reports: (Number(d.reports) || 0) + 1,
      last_report_at: now,
      last_report_why: why,
    });

    if (now - lastAlert > 6 * 3600e3) {
      await doc.ref.update({ last_alert_at: now });
      const token = process.env.TELEGRAM_BOT_TOKEN;
      const chat = process.env.TELEGRAM_CHAT_ID;
      if (token && chat) {
        const text =
          `⚠️ Shipping Saver filler problem (${region})\n` +
          `Product: ${productId}${d.title ? " — " + String(d.title).slice(0, 60) : ""}\n` +
          `Why: ${why || "unknown"}\n` +
          `Reports so far: ${(Number(d.reports) || 0) + 1}\n` +
          `Replace it in Firestore → filler_products\n` +
          `https://www.aliexpress.com/item/${productId}.html`;
        await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ chat_id: chat, text }),
          signal: AbortSignal.timeout(10000),
        }).catch(() => {});
      }
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
