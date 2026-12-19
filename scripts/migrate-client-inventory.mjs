export async function migrateClientInventory(db) {
  for (const [table,column] of [
    ["co_provider_oauth","inventory_requested"],
    ["co_provider_connections","inventory_enabled"],
  ]) {
    const info=await db.execute("pragma table_info("+table+")");
    if (!info.rows.length) throw Error("Missing provider schema.");
    if (!info.rows.some(row=>row.name===column)) {
      await db.execute("alter table "+table+" add column "+column+" integer not null default 0 check("+column+" in (0,1))");
    }
  }
}
