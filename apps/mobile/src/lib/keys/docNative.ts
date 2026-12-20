// React Native bindings for docGlue: real docStore plus expo-file-system. Not imported by tests.
import { File, Paths } from "expo-file-system";
import * as store from "./docStore";
import type { CacheFiles, GlueStore } from "./docGlue";

export const v2Store: GlueStore = { saveDocument: store.saveDocument, listDocuments: store.listDocuments, loadDocument: store.loadDocument, renameDocument: store.renameDocument };
export const readFileBytes = async (uri: string): Promise<Uint8Array> => new File(uri).bytes();
export const cacheFiles: CacheFiles = {
  write(name, bytes) { const f = new File(Paths.cache, name); f.create({ overwrite: true }); f.write(bytes); return f.uri; },
  remove(uri) { const f = new File(uri); if (f.exists) f.delete(); },
};
export { flushPendingDocRows } from "./docStore";
