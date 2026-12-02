import { describe, it, expect } from "vitest";
import * as db from "./db";
import { createQuotationVersion } from "./quotation-versioning";

// Una versión nueva (V2) debe copiar TODO lo que tenía la anterior: si no, el ítem llega sin su configuración y se pierde lo cobrado.
describe("Crear una versión nueva copia todo de la anterior", () => {
  it("copia el mueble de baño, el closet, la puerta y el IVA a la V2", async () => {
    const userId = await db.createUserExtended({ dataOrigin: "system", name: "Admin Versiones", email: `ver-${Date.now()}@test.com`, role: "admin" } as any);
    const clientId = await db.createClient({ dataOrigin: "system", userId: null, name: "Cliente Versiones", email: "v@test.com", whatsappPhone: "3000000001" } as any);
    const v1 = await db.createQuotation({ dataOrigin: "system", clientId, vendorName: "Martha", status: "sent", subtotal: "5000000", total: "5950000", fixedCosts: "0", includeIva: 1, createdBy: userId } as any);
    const bano = { furnitureType: "flotante", width: 255, depth: 52, height: 55, hasExcavado: true, excavadoMaterial: "cuarzo", pocetas: 2, cajones: 4, subtotal: 5787500 };
    const closet = { type: "estandar", width: 3, height: 2.4, reglaIncluido: true, extrasCant: { cajon: 2 } };
    const puerta = { doors: [{ id: "a", tallDoorSurcharge: 120000, quantity: 1 }], subtotal: 1010000 };
    await db.createQuotationItem({ quotationId: v1, itemNumber: 1, itemType: "baño", description: "Mueble de baño", quantity: "1", totalPrice: 5787500, bathroomConfig: bano } as any);
    await db.createQuotationItem({ quotationId: v1, itemNumber: 2, itemType: "closet", description: "Closet", quantity: "1", totalPrice: 1000000, closetConfig: closet } as any);
    await db.createQuotationItem({ quotationId: v1, itemNumber: 3, itemType: "puerta", description: "Puerta", quantity: "1", totalPrice: 1010000, doorConfig: puerta } as any);
    let v2: number | undefined;
    try {
      v2 = await createQuotationVersion(v1, userId);
      const items = await db.getQuotationItems(v2);
      const parse = (x: any) => (typeof x === "string" ? JSON.parse(x) : x);
      expect(items).toHaveLength(3);
      expect(parse(items.find((i: any) => i.itemType === "baño")!.bathroomConfig)).toMatchObject({ pocetas: 2, cajones: 4, subtotal: 5787500 });
      expect(parse(items.find((i: any) => i.itemType === "closet")!.closetConfig)).toMatchObject({ reglaIncluido: true, extrasCant: { cajon: 2 } });
      expect(parse(items.find((i: any) => i.itemType === "puerta")!.doorConfig).doors[0]).toMatchObject({ tallDoorSurcharge: 120000 });
      const q2: any = await db.getQuotationById(v2);
      expect(q2.includeIva).toBe(1);
      expect(q2.versionNumber).toBe(2);
    } finally {
      if (v2) await db.deleteQuotation(v2);
      await db.deleteQuotation(v1); await db.deleteClient(clientId); await db.deleteUser(userId);
    }
  });
});
