import { handle, ok, body, err } from "@/server/http";
import { autoRescheduleTarget, cancelTarget, publishTargetNow, rescheduleTarget, retryTarget, setTargetCaption } from "@/server/services/posts";

type Ctx = { params: Promise<{ id: string }> };
type Action =
  | { action: "reschedule"; at: number }
  | { action: "auto" }
  | { action: "cancel" }
  | { action: "retry" }
  | { action: "publish-now" }
  | { action: "caption"; caption: string };

export async function PATCH(req: Request, { params }: Ctx) {
  return handle(async () => {
    const id = (await params).id;
    const b = await body<Action>(req);
    switch (b.action) {
      case "reschedule":
        if (typeof b.at !== "number") return err("at lipseste");
        return ok(await rescheduleTarget(id, b.at));
      case "auto":
        return ok({ at: (await autoRescheduleTarget(id)) });
      case "cancel":
        await cancelTarget(id);
        return ok({ ok: true });
      case "retry":
        await retryTarget(id);
        return ok({ ok: true });
      case "publish-now":
        await publishTargetNow(id);
        return ok({ ok: true });
      case "caption":
        await setTargetCaption(id, b.caption);
        return ok({ ok: true });
      default:
        return err("Actiune necunoscuta");
    }
  });
}
