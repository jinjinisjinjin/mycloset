import {readFileSync,writeFileSync} from 'node:fs';
const path='node_modules/@capacitor/android/capacitor/src/main/java/com/getcapacitor/plugin/SystemBars.java';
let source=readFileSync(path,'utf8');
if(!source.includes('closetWaitForDocument')){
 const start=source.indexOf('                    try {\n                      document.documentElement.style');
 const end=source.indexOf("                    } catch(e) { console.error('Error injecting safe area CSS:', e); }",start);
 if(start<0||end<0)throw new Error('Capacitor SystemBars changed; review safe-area patch before building');
 const statements=source.slice(start+'                    try {\n'.length,end);
 const replacement=`                    (function closetWaitForDocument() {
                      function applyInsets() {
                        if (!document.documentElement) return;
${statements}                      }
                      if (document.documentElement) applyInsets();
                      else document.addEventListener('DOMContentLoaded', applyInsets, { once: true });
                    })();`;
 source=source.slice(0,start)+replacement+source.slice(end+"                    } catch(e) { console.error('Error injecting safe area CSS:', e); }".length);
 writeFileSync(path,source);
}
