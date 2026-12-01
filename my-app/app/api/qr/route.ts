import QRCode from "qrcode";
import { getWorkspaceId } from "@/lib/auth";

export async function GET(request: Request) {
  if (!(await getWorkspaceId())) return new Response(null, { status: 401 });
  const text = new URL(request.url).searchParams.get("text") ?? "";
  if (!/^https?:\/\/.{3,500}$/.test(text)) return new Response(null, { status: 400 });
  const png = await QRCode.toBuffer(text, { width: 1200, margin: 2, errorCorrectionLevel: "M" });
  return new Response(new Uint8Array(png), { headers: { "content-type": "image/png", "content-disposition": 'attachment; filename="qr-code.png"' } });
}
