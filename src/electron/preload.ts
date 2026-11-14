import { contextBridge, ipcRenderer } from "electron";
import type { API } from "../shared/contracts";
const api: API = {
  async call(command, input) {
    const r = await ipcRenderer.invoke("erp:call", { command, input });
    if (!r.ok) throw Error(r.error);
    return r.data;
  },
};
contextBridge.exposeInMainWorld("erp", api);
