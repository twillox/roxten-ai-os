import { resetDB } from "@/lib/store";
import { ok } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function POST() {
  resetDB();
  return ok({ ok: true });
}
