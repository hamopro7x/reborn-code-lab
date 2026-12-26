import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, expect, it } from "vitest";

let db: PGlite;
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE TABLE public.payment_methods(id uuid, name text, type text, icon text, country_code text, sort_order integer, active boolean, account_number text);
    ALTER TABLE public.payment_methods ENABLE ROW LEVEL SECURITY;
    GRANT SELECT ON public.payment_methods TO service_role;
    CREATE VIEW public.payment_methods_public WITH (security_invoker=true) AS
      SELECT id,name,type,icon,country_code,sort_order FROM public.payment_methods WHERE active=true;
    GRANT SELECT ON public.payment_methods_public TO anon,authenticated,service_role;
    INSERT INTO public.payment_methods VALUES
      ('00000000-0000-4000-8000-000000000001','Egypt','cash','💵','EG',2,true,'secret1'),
      ('00000000-0000-4000-8000-000000000002','Global','bank',null,null,1,true,'secret2'),
      ('00000000-0000-4000-8000-000000000003','Other','bank',null,'US',3,true,'secret3'),
      ('00000000-0000-4000-8000-000000000004','Disabled','bank',null,null,0,false,'secret4');`);
  for (const file of [
    "supabase/migrations/20261226224012_1468a5cc-d68b-4896-a928-a2bf542cd859.sql",
    "supabase/migrations/20261226224031_6301b1a4-47e2-431a-a4f2-bae1ee4cf535.sql",
  ]) await db.exec(readFileSync(file, "utf8"));
}, 20000);
afterAll(async () => { await db?.close(); });

it("returns only active display fields without account numbers through the site service", async () => {
  await db.exec("SET ROLE service_role");
  const { rows } = await db.query("SELECT * FROM public.list_payment_methods_public()");
  expect(rows).toEqual([
    { id: "00000000-0000-4000-8000-000000000002", name: "Global", type: "bank", icon: null, country_code: null, sort_order: 1 },
    { id: "00000000-0000-4000-8000-000000000001", name: "Egypt", type: "cash", icon: "💵", country_code: "EG", sort_order: 2 },
    { id: "00000000-0000-4000-8000-000000000003", name: "Other", type: "bank", icon: null, country_code: "US", sort_order: 3 },
  ]);
  await db.exec("RESET ROLE");
});
it("includes global methods along with the selected country", async () => {
  await db.exec("SET ROLE service_role");
  const { rows } = await db.query<{ name: string }>("SELECT name FROM public.list_payment_methods_public('EG')");
  expect(rows.map((row) => row.name)).toEqual(["Global", "Egypt"]);
  await db.exec("RESET ROLE");
});
it("denies visitor and signed-in direct access to the RPC and sensitive base table", async () => {
  for (const role of ["anon", "authenticated"]) {
    await db.exec(`SET ROLE ${role}`);
    await expect(db.query("SELECT * FROM public.list_payment_methods_public()")).rejects.toThrow("permission denied");
    await expect(db.query("SELECT account_number FROM public.payment_methods")).rejects.toThrow("permission denied");
    await db.exec("RESET ROLE");
  }
});