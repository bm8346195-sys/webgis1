import { getStore } from "@netlify/blobs";
import { createHmac, timingSafeEqual, randomUUID } from "node:crypto";

export const config = { path: "/api/*" };
const TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
const sign = (s) => createHmac("sha256", process.env.ADMIN_PASSWORD).update(s).digest("hex");
const same = (a, b) => timingSafeEqual(Buffer.from(sign(a)), Buffer.from(sign(b)));
const json = (d, status = 200) => Response.json(d, { status });

export default async (req) => {
  if (!process.env.ADMIN_PASSWORD) return json({ error: "ADMIN_PASSWORD belum diatur" }, 500);
  const store = getStore({ name: "webgis", consistency: "strong" });
  const [route, key] = new URL(req.url).pathname.split("/").slice(2);

  if (req.method === "GET" && route === "data")
    return json((await store.get("data", { type: "json" })) || { type: "FeatureCollection", features: [] });
  if (req.method === "GET" && route === "file") {
    const f = await store.getWithMetadata("file-" + key, { type: "arrayBuffer" });
    return f ? new Response(f.data, { headers: { "content-type": f.metadata.type, "x-content-type-options": "nosniff" } })
             : json({ error: "Tidak ditemukan" }, 404);
  }
  if (req.method === "POST" && route === "login") {
    const { password = "" } = await req.json();
    if (!same(password, process.env.ADMIN_PASSWORD)) {
      await new Promise((r) => setTimeout(r, 1500));
      return json({ error: "Kata sandi salah" }, 401);
    }
    const exp = String(Date.now() + 8 * 3600e3);
    return json({ token: exp + "." + sign(exp) });
  }
  const [exp, mac = ""] = (req.headers.get("authorization") || "").split(".");
  if (!(Number(exp) > Date.now() && same(mac, sign(exp)))) return json({ error: "Silakan login ulang" }, 401);

  if (req.method === "PUT" && route === "data") {
    await store.setJSON("data", await req.json());
    return json({ ok: true });
  }
  if (req.method === "POST" && route === "file") {
    const type = req.headers.get("content-type");
    if (!TYPES.includes(type)) return json({ error: "Hanya JPG, PNG, WEBP, atau PDF" }, 415);
    const id = randomUUID();
    await store.set("file-" + id, await req.arrayBuffer(), { metadata: { type } });
    return json({ url: "/api/file/" + id });
  }
  return json({ error: "Tidak ditemukan" }, 404);
};
