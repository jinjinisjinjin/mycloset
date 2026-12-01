import { readFile, writeFile } from "node:fs/promises";

const source = new URL("../src/content/privacy-policy.txt", import.meta.url);
const target = new URL("../public/privacy.html", import.meta.url);
const content = await readFile(source, "utf8");
const escaped = content.replace(/[&<>"]/g, (character) => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
})[character]);
const html = await readFile(target, "utf8");
if (!html.includes("<pre>") || !html.includes("</pre>")) {
  throw new Error("Privacy HTML is missing its policy content container");
}
await writeFile(target, html.replace(/<pre>[\s\S]*?<\/pre>/, () => `<pre>${escaped}</pre>`));
