import fs from "node:fs";
import path from "node:path";

const plistPath = path.resolve("ios/App/App/Info.plist");
if (!fs.existsSync(plistPath)) {
  console.error(`Info.plist not found at ${plistPath}. Run 'npx cap add ios' first.`);
  process.exit(1);
}

let xml = fs.readFileSync(plistPath, "utf8");

function ensureStringKey(key, value) {
  if (xml.includes(`<key>${key}</key>`)) return;
  const snippet = `\t<key>${key}</key>\n\t<string>${value}</string>\n`;
  xml = xml.replace("</dict>\n</plist>", `${snippet}</dict>\n</plist>`);
}

function ensureBoolKey(key, value) {
  if (xml.includes(`<key>${key}</key>`)) return;
  const snippet = `\t<key>${key}</key>\n\t<${value ? "true" : "false"}/>\n`;
  xml = xml.replace("</dict>\n</plist>", `${snippet}</dict>\n</plist>`);
}

function ensureArrayKey(key, items) {
  if (xml.includes(`<key>${key}</key>`)) return;
  const body = items.map((it) => `\t\t<string>${it}</string>`).join("\n");
  const snippet = `\t<key>${key}</key>\n\t<array>\n${body}\n\t</array>\n`;
  xml = xml.replace("</dict>\n</plist>", `${snippet}</dict>\n</plist>`);
}

ensureStringKey(
  "NSMicrophoneUsageDescription",
  "Usado para enviar perguntas por voz ao Copiloto durante sua sessão de jogo."
);
ensureStringKey(
  "NSLocalNetworkUsageDescription",
  "Usado para conectar ao seu servidor SaveSlot na rede local ou VPN privada."
);
ensureArrayKey("UIBackgroundModes", ["audio"]);
ensureBoolKey("ITSAppUsesNonExemptEncryption", false);

fs.writeFileSync(plistPath, xml, "utf8");
console.log("Patched iOS Info.plist with microphone, local network, and audio permissions.");
