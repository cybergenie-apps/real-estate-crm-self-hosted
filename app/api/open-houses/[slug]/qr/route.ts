import QRCode from "qrcode";
import { currentMember } from "@/lib/auth";
import { appOrigin } from "@/lib/config";
import { id } from "@/lib/domain";
import { publicProperty } from "@/lib/properties";

export async function GET(_request: Request, { params }: RouteContext<"/api/open-houses/[slug]/qr">) {
  if (!await currentMember()) return new Response("Sign in to download this QR code.",{status:401});
  const slug = id.safeParse((await params).slug);
  if (!slug.success) return new Response("Open house not found.",{status:404});
  const property = await publicProperty(slug.data,new Date());
  if (!property?.open_house_id) return new Response("Open house not available.",{status:404});
  const qr = await QRCode.toBuffer(appOrigin() + "/inquiry/" + property.slug,{width:720,margin:4,errorCorrectionLevel:"M"});
  return new Response(new Uint8Array(qr),{headers:{
    "Content-Type":"image/png","Cache-Control":"private, no-store",
    "Content-Disposition":'attachment; filename="open-house-qr.png"',
  }});
}
