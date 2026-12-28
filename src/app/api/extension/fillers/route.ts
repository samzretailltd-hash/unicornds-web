import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebase-admin";

// Public, read-only list of "Shipping Saver" filler products for the
// extension. Managed in Firestore, collection: filler_products
// Doc fields:
//   region    "UK" | "US" | ...   (required)
//   productId "1005001234567890"  (required — AliExpress product id)
//   title     "Any short name"    (optional — shown to the user)
//   min       150                 (optional — target basket value, default 150)
//   qty       0                   (optional — fixed quantity; 0/absent = auto)
//   active    true                (required — only active ones are served)
export async function GET(req: NextRequest) {
  try {
    const region = /^[A-Z]{2}$/.test(req.nextUrl.searchParams.get("region") || "")
      ? (req.nextUrl.searchParams.get("region") as string)
      : "UK";
    const snap = await adminDb
      .collection("filler_products")
      .where("active", "==", true)
      .where("region", "==", region)
      .limit(10)
      .get();
    const items = snap.docs
      .map((d) => {
        const x = d.data() as any;
        return {
          productId: String(x.productId || ""),
          title: String(x.title || "").slice(0, 120),
          min: Number(x.min) > 0 ? Number(x.min) : 150,
          qty: Number(x.qty) > 0 ? Math.round(Number(x.qty)) : 0,
        };
      })
      .filter((x) => /^\d{6,22}$/.test(x.productId));
    return NextResponse.json(
      { ok: true, items },
      { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" } }
    );
  } catch (e: any) {
    return NextResponse.json({ ok: false, items: [], error: e?.message || "failed" }, { status: 500 });
  }
}
