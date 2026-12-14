// مصنع — masnaa-api (Supabase Edge Function)
// محرك التسعير: يقرا الصورة بموديل رؤية، يختار المسار، ويحسب النطاق من جدول التكلفة.
// لا ياخد أي فلوس ولا يبعت أي حاجة باسم حد.

import { createClient } from "npm:@supabase/supabase-js@2";

const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const OPENROUTER_KEY = Deno.env.get("OPENROUTER_API_KEY") ?? "";
const EASYKASH_KEY = Deno.env.get("EASYKASH_API_KEY") ?? "";
const EASYKASH_ENABLED = (Deno.env.get("EASYKASH_ENABLED") ?? "false") === "true";
const OWNER_EMAIL = Deno.env.get("MASNAA_OWNER_EMAIL") ?? "bahgat.aipowered@gmail.com";
const MODEL = Deno.env.get("MASNAA_MODEL") ?? "google/gemini-3.1-flash-lite";
const FALLBACK_MODEL = "anthropic/claude-haiku-5.5";
const DAILY_LIMIT = 15;

const sb = createClient(SB_URL, SERVICE, { auth: { persistSession: false } });

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
  "access-control-allow-methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "content-type": "application/json; charset=utf-8" } });

const ROUTE_LABEL: Record<string, string> = {
  print: "طباعة ثلاثية الأبعاد",
  workshop: "ورشة تصنيع",
  factory: "مصنع (إنتاج كميات)",
};

function money(n: number) {
  const r = Math.round(n / 5) * 5;
  return r < 5 ? 5 : r;
}

// ---------- حساب الأسعار من جدول التكلفة ----------
type Cost = Record<string, { value: number; unit: string; label_ar: string; source: string; source_kind: string }>;

function costOf(rows: any[], route: string): Cost {
  const out: Cost = {};
  for (const r of rows.filter((x) => x.route === route)) {
    out[r.key] = { value: Number(r.value), unit: r.unit, label_ar: r.label_ar, source: r.source, source_kind: r.source_kind };
  }
  return out;
}

function computeTiers(route: string, ai: any, costs: Cost) {
  const mass = Math.max(0, Number(ai?.mass_g) || 0);
  const vol = Math.max(0, Number(ai?.volume_cm3) || 0);
  const dims = ai?.dims_cm ?? {};
  const l = Math.max(0, Number(dims.l) || 0), w = Math.max(0, Number(dims.w) || 0), h = Math.max(0, Number(dims.h) || 0);
  const cx = Math.min(3, Math.max(1, Number(ai?.complexity) || 2));
  const qty = Math.max(1, Math.min(100000, Number(ai?.quantity) || 1));
  const lines: any[] = [];
  let tiers: any[] = [];
  let qtyBasis = "قطعة واحدة";

  if (route === "print") {
    const g = costs.material_per_g?.value ?? 3;
    const gp = costs.material_premium_per_g?.value ?? 4;
    const min = costs.min_order?.value ?? 50;
    const sanding = costs.finishing_sanding?.value ?? 40;
    const paint = costs.finishing_paint?.value ?? 120;
    const grams = mass > 0 ? mass : Math.max(5, vol * 1.24);
    const t = (mult: number, extra: number) => {
      let base = grams * mult + extra;
      if (qty >= 5) base = base * (1 - (costs.qty5_discount?.value ?? 0.1));
      base = Math.max(base, min);
      return base;
    };
    const e = t(g, 0), s = t(g, sanding), p = t(gp, sanding + paint);
    lines.push(
      { label_ar: `وزن تقديري ${Math.round(grams)} جرام × ${g} ج.م/جرام`, value: Math.round(grams * g), source: "Baseet 3D (سعر منشور)" },
      { label_ar: `تشطيب: صنفرة ${sanding} ج.م`, value: sanding, source: "Creo 3D (سعر منشور)" },
      { label_ar: `دهان ${paint} ج.م`, value: paint, source: "Creo 3D (سعر منشور)" },
      { label_ar: `حد أدنى للطلب ${min} ج.م`, value: min, source: "Baseet 3D (سعر منشور)" },
    );
    tiers = [
      { id: "economy", name_ar: "اقتصادي", what_ar: "خامة PLA، طبقات أعرض، بدون تشطيب", min: money(e * 0.9), max: money(e * 1.1), note_ar: "الأنسب للقطعة اللي بتتجرب أو مش باينة" },
      { id: "standard", name_ar: "قياسي", what_ar: "PLA/PETG، طبقات عادية، صنفرة", min: money(s * 0.9), max: money(s * 1.12), note_ar: "الاختيار الغالب" },
      { id: "premium", name_ar: "ممتاز", what_ar: "PETG، طبقات ناعمة، صنفرة ودهان", min: money(p * 0.92), max: money(p * 1.15), note_ar: "شكل نهائي وتفاصيل أدق" },
    ];
  } else if (route === "workshop") {
    const hour = costs.hour_rate?.value ?? 250;
    const setup = costs.setup_fee?.value ?? 150;
    const sheet = costs.sheet_m2?.value ?? 900;
    const paint = costs.finishing_paint?.value ?? 200;
    const area = Math.max(0.02, (l * w) / 10000);
    const hours = Math.max(0.5, 0.4 * cx + area * 3 + (h > 60 ? 1 : 0));
    const material = area * sheet * 1.15;
    const base = setup + material + hours * hour;
    lines.push(
      { label_ar: `خامة ${area.toFixed(2)} م² × ${sheet} ج.م`, value: Math.round(material), source: "تقدير داخلي (محتاج عرض ورشة)" },
      { label_ar: `${hours.toFixed(1)} ساعة تشغيل × ${hour} ج.م`, value: Math.round(hours * hour), source: "تقدير داخلي (محتاج عرض ورشة)" },
      { label_ar: `تجهيز وتشغيل الماكينة ${setup} ج.م`, value: setup, source: "تقدير داخلي" },
    );
    tiers = [
      { id: "economy", name_ar: "اقتصادي", what_ar: "خامة عادية، تشطيب بسيط", min: money(base * 0.95), max: money(base * 1.2), note_ar: "" },
      { id: "standard", name_ar: "قياسي", what_ar: "خامة أفضل، حواف نظيفة", min: money(base * 1.25), max: money(base * 1.55), note_ar: "" },
      { id: "premium", name_ar: "ممتاز", what_ar: "دهان/تشطيب نهائي ودقة أعلى", min: money(base * 1.6 + paint), max: money(base * 2.0 + paint), note_ar: "" },
    ];
  } else {
    const mold = costs.mold_cost?.value ?? 65000;
    const unit = costs.unit_cost?.value ?? 11;
    const moq = costs.moq?.value ?? 3000;
    qtyBasis = `${moq} قطعة (أقل كمية اقتصادية)`;
    const perUnit = (q: number) => mold / q + unit;
    lines.push(
      { label_ar: `اسطمبة تقديرية ${mold} ج.م`, value: mold, source: "تقدير داخلي (محتاج عرض مصنع)" },
      { label_ar: `سعر القطعة خام ${unit} ج.م`, value: unit, source: "تقدير داخلي" },
      { label_ar: `أقل كمية ${moq} قطعة`, value: moq, source: "تقدير داخلي" },
    );
    tiers = [
      { id: "economy", name_ar: "اقتصادي", what_ar: `اسطمبة بسيطة، ${moq} قطعة`, min: money(perUnit(moq) * 0.95), max: money(perUnit(moq) * 1.15), note_ar: `السعر للقطعة على كمية ${moq}` },
      { id: "standard", name_ar: "قياسي", what_ar: `اسطمبة أفضل، ${moq} قطعة`, min: money(perUnit(moq) * 1.15), max: money(perUnit(moq) * 1.35), note_ar: "" },
      { id: "premium", name_ar: "ممتاز", what_ar: `اسطمبة متعددة، ${moq} قطعة`, min: money(perUnit(moq) * 1.35), max: money(perUnit(moq) * 1.7), note_ar: "" },
    ];
  }
  return { tiers, lines, qty_basis: qtyBasis };
}

// ---------- قراءة الصورة ----------
const SYS = `انت مهندس تصنيع مصري في شركة وسيطة اسمها "مصنع". بتقرا صورة منتج أو رسم/سكتش أو صفحة من ملف تصميم، وبتحدد إزاي يتنفذ في مصر.
قواعد:
- متخترعش ماركة ولا خامة مش باينة. أي حاجة مش واضحة اكتبها في assumptions_ar.
- الأبعاد والوزن تقديرات هندسية من الصورة، مش قياسات مؤكدة.
- مفيش وعود بجودة مضمونة ولا مواعيد مؤكدة.
- الرد JSON بس، من غير أي نص بره الـJSON. النصوص العربية بالفصحى المبسطة.`;

const USER = `اقرا الصورة وطلّع تقييم تصنيع.
المسارات: print = طباعة ثلاثية الأبعاد (قطعة/كمية صغيرة/تفاصيل معقدة)، workshop = ورشة (نجارة/حدادة/أكريليك/CNC/ليزر، قطعة لكمية صغيرة-متوسطة)، factory = مصنع (حقن بلاستيك/كميات كبيرة/اسطمبة).
رجّع JSON بالشكل ده:
{"object_ar":"اسم الحاجة","summary_ar":"وصف قصير: إيه هي وخامتها المحتملة واستخدامها","route":"print|workshop|factory","route_why_ar":"ليه المسار ده، سطرين بالكتير","alt_routes":[{"route":"workshop","why_ar":"..."}],"confidence":0.0,"dims_cm":{"l":0,"w":0,"h":0},"volume_cm3":0,"mass_g":0,"material":"الخامة المقترحة","complexity":1,"finishing":"التشطيب المقترح","lead_days":{"min":0,"max":0},"assumptions_ar":["..."],"uncertain_ar":"أهم حاجة مش باينة في الصورة"}
complexity: 1 بسيط، 2 متوسط، 3 معقد. لو الصورة مش منتج/رسم واضح، خلي confidence أقل من 0.2 واكتب السبب.`;

async function vision(model: string, dataUrl: string, note: string) {
  const body = {
    model,
    messages: [
      { role: "system", content: SYS },
      { role: "user", content: [
        { type: "text", text: USER + (note ? `\nملاحظات العميل: ${note}` : "") },
        { type: "image_url", image_url: { url: dataUrl } },
      ] },
    ],
    response_format: { type: "json_object" },
    temperature: 0.2,
  };
  const r = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      authorization: `Bearer ${OPENROUTER_KEY}`,
      "content-type": "application/json",
      "HTTP-Referer": "https://masnaa.xn--hhbaf.vip",
      "X-Title": "Masnaa",
    },
    body: JSON.stringify(body),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j?.error?.message || `openrouter ${r.status}`);
  const txt = j?.choices?.[0]?.message?.content ?? "";
  return { parsed: JSON.parse(txt.replace(/^```json\s*|```$/g, "").trim()), usage: j?.usage ?? null };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const body = await req.json().catch(() => ({}));
    const action = body.action;

    // جدول التكلفة معلن للجميع
    if (action === "costs") {
      const { data, error } = await sb.from("masnaa_costs").select("*").order("route").order("key");
      if (error) return json({ error: error.message }, 500);
      return json({ costs: data });
    }

    const auth = req.headers.get("authorization") ?? "";
    const token = auth.replace(/^Bearer\s+/i, "");
    const { data: userRes } = await sb.auth.getUser(token);
    const user = userRes?.user;
    if (!user) return json({ error: "محتاج تسجيل دخول الأول" }, 401);
    const isOwner = (user.email ?? "").toLowerCase() === OWNER_EMAIL.toLowerCase();

    if (action === "me") {
      return json({ user: { email: user.email, id: user.id }, owner: isOwner, pay_enabled: EASYKASH_ENABLED });
    }

    if (action === "save_cost") {
      if (!isOwner) return json({ error: "التعديل لصاحب الحساب بس" }, 403);
      const { id, value, note_ar, source } = body;
      const { error } = await sb.from("masnaa_costs").update({ value, note_ar, source, updated_at: new Date().toISOString() }).eq("id", id);
      if (error) return json({ error: error.message }, 500);
      return json({ ok: true });
    }

    if (action === "estimate") {
      const dataUrl: string = String(body.image ?? "");
      if (!dataUrl.startsWith("data:image/")) return json({ error: "ارفع صورة أو تصميم الأول" }, 400);
      if (dataUrl.length > 6_500_000) return json({ error: "الصورة كبيرة. قلّلها وحاول تاني" }, 400);
      const since = new Date(Date.now() - 864e5).toISOString();
      const { count } = await sb.from("masnaa_estimates").select("id", { count: "exact", head: true }).eq("user_id", user.id).gte("created_at", since);
      if ((count ?? 0) >= DAILY_LIMIT) return json({ error: `وصلت لحد ${DAILY_LIMIT} قراءة في اليوم. جرب بكرة أو كلّمنا.` }, 429);

      const { data: costRows } = await sb.from("masnaa_costs").select("*");
      const note = String(body.note ?? "").slice(0, 500);
      let out;
      try {
        out = await vision(MODEL, dataUrl, note);
      } catch (e) {
        out = await vision(FALLBACK_MODEL, dataUrl, note);
      }
      const ai = out.parsed;
      ai.quantity = Number(body.quantity) || 1;
      const route = ["print", "workshop", "factory"].includes(ai.route) ? ai.route : "workshop";
      const costs = costOf(costRows ?? [], route);
      const calc = computeTiers(route, ai, costs);

      const payload = {
        object_ar: ai.object_ar, summary_ar: ai.summary_ar, route, route_label_ar: ROUTE_LABEL[route],
        route_why_ar: ai.route_why_ar, alt_routes: ai.alt_routes ?? [], confidence: ai.confidence,
        dims_cm: ai.dims_cm, volume_cm3: ai.volume_cm3, mass_g: ai.mass_g, material: ai.material,
        complexity: ai.complexity, finishing: ai.finishing, lead_days: ai.lead_days,
        assumptions_ar: ai.assumptions_ar ?? [], uncertain_ar: ai.uncertain_ar,
        tiers: calc.tiers, cost_lines: calc.lines, qty_basis: calc.qty_basis,
        model: MODEL, checked_at: new Date().toISOString(),
      };
      const { data: row, error } = await sb.from("masnaa_estimates").insert({
        user_id: user.id, object_ar: payload.object_ar, route, payload,
        image_b64: dataUrl, file_name: String(body.file_name ?? "").slice(0, 200),
        model: MODEL,
      }).select("id").single();
      if (error) return json({ error: error.message }, 500);
      return json({ estimate_id: row.id, ...payload });
    }

    if (action === "order") {
      const { data: est } = await sb.from("masnaa_estimates").select("*").eq("id", body.estimate_id).single();
      if (!est) return json({ error: "التقدير مش موجود" }, 404);
      if (est.user_id !== user.id) return json({ error: "التقدير ده مش بتاعك" }, 403);
      const tier = (est.payload?.tiers ?? []).find((t: any) => t.id === body.tier);
      if (!tier) return json({ error: "اختار مستوى الأول" }, 400);
      const name = String(body.name ?? "").trim().slice(0, 120);
      const phone = String(body.phone ?? "").trim().slice(0, 40);
      if (name.length < 2) return json({ error: "اكتب اسمك" }, 400);
      if (!/^[0-9+\s-]{8,20}$/.test(phone)) return json({ error: "رقم الموبايل مش صحيح" }, 400);
      const { data: ord, error } = await sb.from("masnaa_orders").insert({
        user_id: user.id, estimate_id: est.id, customer_name: name, phone,
        email: user.email, notes: String(body.notes ?? "").slice(0, 1000),
        quantity: Math.max(1, Number(body.quantity) || 1),
        tier: tier.id, tier_name: tier.name_ar, route: est.route,
        price_min: tier.min, price_max: tier.max,
        status: "pending_workshop",
        payload: { object_ar: est.payload?.object_ar, lead_days: est.payload?.lead_days },
      }).select("id, created_at").single();
      if (error) return json({ error: error.message }, 500);
      return json({ order_id: ord.id, created_at: ord.created_at, status: "pending_workshop", price_min: tier.min, price_max: tier.max });
    }

    if (action === "orders") {
      let q = sb.from("masnaa_orders").select("id,created_at,customer_name,phone,email,notes,quantity,tier,tier_name,route,price_min,price_max,status,payload").order("created_at", { ascending: false }).limit(200);
      if (!isOwner) q = q.eq("user_id", user.id);
      const { data, error } = await q;
      if (error) return json({ error: error.message }, 500);
      return json({ orders: data, owner: isOwner });
    }

    if (action === "pay") {
      if (!EASYKASH_ENABLED || !EASYKASH_KEY) {
        return json({ enabled: false, message: "الدفع مش مفعّل بعد. الطلب بيتسجل والسعر بتأكده الورشة قبل أي دفع." });
      }
      const { data: ord } = await sb.from("masnaa_orders").select("*").eq("id", body.order_id).single();
      if (!ord || ord.user_id !== user.id) return json({ error: "الطلب مش موجود" }, 404);
      const r = await fetch("https://back.easykash.net/api/directpayv1/pay", {
        method: "POST",
        headers: { authorization: EASYKASH_KEY, "content-type": "application/json" },
        body: JSON.stringify({
          amount: Math.round((Number(ord.price_min) + Number(ord.price_max)) / 2),
          currency: "EGP",
          paymentOptions: [2, 4, 5, 6],
          name: ord.customer_name, email: ord.email, mobile: ord.phone,
          redirectUrl: "https://masnaa.xn--hhbaf.vip/orders.html",
          customerReference: ord.id,
        }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) return json({ error: j?.message || "EasyKash رفض الطلب" }, 502);
      return json({ enabled: true, redirect_url: j.redirectUrl });
    }

    return json({ error: "action غير معروف" }, 400);
  } catch (e) {
    return json({ error: String((e as Error)?.message ?? e) }, 500);
  }
});
