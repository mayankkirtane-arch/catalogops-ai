export type ClientProject = { id: string; name: string; nameKey: string; createdAt: number };
export const reportTypes = { audit: "Feed audit", revision: "Revision review" } as const;
export type ReportDraft = {
  kind: keyof typeof reportTypes;
  source: string;
  metrics: { label: string; value: number }[];
  csv: string;
};
export type SavedReport = Omit<ReportDraft, "csv"> & { id: string; clientId: string; savedAt: number };
const databaseName = "catalogops-workspace";

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore("clients", { keyPath: "id" }).createIndex("byName", "nameKey", { unique: true });
      db.createObjectStore("reports", { keyPath: "id" }).createIndex("byClient", "clientId");
      db.createObjectStore("exports");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function requestValue<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withTransaction<T>(
  stores: string[], mode: IDBTransactionMode, run: (tx: IDBTransaction) => Promise<T>,
): Promise<T> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(stores, mode);
    const complete = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error("The workspace change was cancelled."));
    });
    const [result] = await Promise.all([run(tx), complete]);
    return result;
  } finally {
    db.close();
  }
}

export function listClients() {
  return withTransaction(["clients"], "readonly", async (tx) => {
    const clients: ClientProject[] = await requestValue(tx.objectStore("clients").getAll());
    return clients.sort((a, b) => a.name.localeCompare(b.name));
  });
}

export async function createClient(value: string) {
  const name = value.trim();
  if (!name || name.length > 100) throw new Error("Enter a client name of 1–100 characters.");
  const client: ClientProject = { id: crypto.randomUUID(), name, nameKey: name.normalize("NFKC").toLowerCase(), createdAt: Date.now() };
  try {
    await withTransaction(["clients"], "readwrite", async (tx) => {
      await requestValue(tx.objectStore("clients").add(client));
    });
    return client;
  } catch (error) {
    if (error instanceof DOMException && error.name === "ConstraintError") throw new Error("A project with that name already exists.");
    throw error;
  }
}

export function listReports(clientId: string) {
  return withTransaction(["reports"], "readonly", async (tx) => {
    const reports: SavedReport[] = await requestValue(tx.objectStore("reports").index("byClient").getAll(clientId));
    return reports.sort((a, b) => b.savedAt - a.savedAt);
  });
}

export function saveReport(clientId: string, draft: ReportDraft) {
  return withTransaction(["clients", "reports", "exports"], "readwrite", (tx) => new Promise<SavedReport>((resolve, reject) => {
    const client = tx.objectStore("clients").get(clientId);
    client.onerror = () => reject(client.error);
    client.onsuccess = () => {
      if (!client.result) {
        reject(new Error("That client project is no longer available."));
        return;
      }
      const { csv, ...summary } = draft;
      const report: SavedReport = { ...summary, id: crypto.randomUUID(), clientId, savedAt: Date.now() };
      tx.objectStore("reports").add(report);
      tx.objectStore("exports").add(csv, report.id);
      resolve(report);
    };
  }));
}

export function getReportCsv(reportId: string): Promise<string | undefined> {
  return withTransaction(["exports"], "readonly", (tx) => requestValue(tx.objectStore("exports").get(reportId)));
}

export function deleteReport(reportId: string) {
  return withTransaction(["reports", "exports"], "readwrite", async (tx) => {
    await Promise.all([
      requestValue(tx.objectStore("reports").delete(reportId)),
      requestValue(tx.objectStore("exports").delete(reportId)),
    ]);
  });
}
