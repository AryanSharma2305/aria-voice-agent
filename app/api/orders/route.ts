// GET lists the orders for the test helper. POST restores the original six.
import { guarded } from "@/lib/server/http";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";

export const GET = () => guarded(async () => Response.json(await getStore().listOrders()));

export const POST = () =>
  guarded(async () => {
    await getStore().resetOrders();
    return Response.json(await getStore().listOrders());
  });
