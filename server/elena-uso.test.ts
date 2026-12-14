import { describe, it, expect, afterAll } from "vitest";
import { sql } from "drizzle-orm";
import { getDb } from "./db";
import { runMigrations } from "./migrations";
import { contarUsoElena } from "./web-prices-routes";

/** Freno de gasto de Elena: el contador diario corta al llegar al tope. Usa un día lejano para no tocar datos reales. */
const DIA_PRUEBA = new Date("2031-03-05T15:00:00Z"); // en Colombia sigue siendo 2031-03-05

describe("Freno de gasto de Elena (contador diario)", () => {
  afterAll(async () => {
    const d = await getDb();
    if (d) await d.execute(sql`DELETE FROM "elenaUso" WHERE "dia" = '2031-03-05'`);
  });

  it("deja pasar hasta el tope y corta la siguiente llamada", async () => {
    const d = await getDb();
    if (!d) return; // sin base local no hay nada que probar
    await runMigrations();
    await d.execute(sql`DELETE FROM "elenaUso" WHERE "dia" = '2031-03-05'`);
    const a = await contarUsoElena(DIA_PRUEBA, 2);
    const b = await contarUsoElena(DIA_PRUEBA, 2);
    const c = await contarUsoElena(DIA_PRUEBA, 2);
    expect([a.permitido, b.permitido, c.permitido]).toEqual([true, true, false]);
    expect(c.n).toBe(3);
  });
});
