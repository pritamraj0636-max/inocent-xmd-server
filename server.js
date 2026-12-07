// INOCENT XMD - pairing server (WhatsApp Web multi-device via Baileys)
const express = require("express");
const cors = require("cors");
const pino = require("pino");
const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
} = require("@whiskeysockets/baileys");

const app = express();
app.use(cors());
const PORT = process.env.PORT || 3000;
const socks = {}; // one socket per number

async function startSock(number) {
  const { state, saveCreds } = await useMultiFileAuthState("sessions/" + number);
  const { version } = await fetchLatestBaileysVersion();
  const sock = makeWASocket({
    version,
    auth: state,
    logger: pino({ level: "silent" }),
    browser: ["INOCENT XMD", "Chrome", "1.0"],
  });
  socks[number] = sock;
  sock.ev.on("creds.update", saveCreds);

  sock.ev.on("connection.update", ({ connection, lastDisconnect }) => {
    if (connection === "open") console.log("Connected:", number);
    if (connection === "close") {
      const code = lastDisconnect?.error?.output?.statusCode;
      if (code !== DisconnectReason.loggedOut) startSock(number); // reconnect
      else delete socks[number];
    }
  });

  // simple commands - add your own here
  sock.ev.on("messages.upsert", async ({ messages }) => {
    const m = messages[0];
    if (!m?.message || m.key.fromMe) return;
    const text = m.message.conversation || m.message.extendedTextMessage?.text || "";
    const jid = m.key.remoteJid;
    if (text === ".menu") {
      await sock.sendMessage(jid, { text: "INOCENT XMD MINI\nChoose a section:\n• Stickers\n• Downloaders\n• Group tools\n• Fun" });
    } else if (text === ".ping") {
      await sock.sendMessage(jid, { text: "Pong!" });
    }
  });
  return sock;
}

app.get("/", (_, res) => res.send("INOCENT XMD server is running"));

app.get("/pair", async (req, res) => {
  const number = String(req.query.number || "").replace(/\D/g, "");
  if (number.length < 8) return res.json({ error: "Invalid number" });
  try {
    const sock = await startSock(number);
    if (sock.authState.creds.registered) return res.json({ error: "This number is already linked." });
    await new Promise((r) => setTimeout(r, 3000)); // let the socket start
    const raw = await sock.requestPairingCode(number);
    res.json({ code: raw.match(/.{1,4}/g).join("-") });
  } catch (e) {
    console.error(e);
    res.json({ error: "Could not create a code. Try again." });
  }
});

app.listen(PORT, () => console.log("Server on port " + PORT));
