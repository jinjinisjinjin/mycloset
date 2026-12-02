import { Preferences } from '@capacitor/preferences';
import { Capacitor } from '@capacitor/core';
import { NativeDataProtection } from './nativeDataProtection';
/** Native credentials are AES-GCM encrypted with a non-exportable AndroidKeyStore
 * key. Read legacy Preferences/localStorage once, then remove plaintext copies. */
export async function getSessionItem(key:string):Promise<string|null>{
 if(!Capacitor.isNativePlatform())return localStorage.getItem(key);
 let value:string|null;
 try{value=(await NativeDataProtection.getSession({key})).value;}
 catch{
  await removeSessionItem(key);return null;
 }
 if(value!==null)return value;
 const legacy=(await Preferences.get({key})).value??localStorage.getItem(key);
 if(legacy!==null)await setSessionItem(key,legacy);
 return legacy;
}
export async function setSessionItem(key:string,value:string):Promise<void>{
 if(Capacitor.isNativePlatform()){
  await NativeDataProtection.setSession({key,value});
  await Preferences.remove({key});localStorage.removeItem(key);
 }else localStorage.setItem(key,value);
}
export async function removeSessionItem(key:string):Promise<void>{
 if(Capacitor.isNativePlatform()){
  await NativeDataProtection.removeSession({key});await Preferences.remove({key});
 }
 localStorage.removeItem(key);
}
