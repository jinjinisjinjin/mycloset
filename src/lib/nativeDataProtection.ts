import { registerPlugin } from "@capacitor/core";
export const NativeDataProtection = registerPlugin<{
  getSession(options:{key:string}):Promise<{value:string|null}>;
  setSession(options:{key:string;value:string}):Promise<void>;
  removeSession(options:{key:string}):Promise<void>;
  clearSessions():Promise<void>;
  saveBackup(options:{path:string;name:string}):Promise<{cancelled:boolean}>;
}>("DataProtection");
