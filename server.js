// Giriş noktası: `npm start` ile hem siteyi hem API'yi (SQLite) başlatır.
const { exec } = require("node:child_process");
const { createApp } = require("./backend/app");

const PORT = Number(process.env.PORT) || 3000;
// Yerelde yalnızca bu bilgisayardan erişilir. Canlı sunucuda HOST=0.0.0.0 verin.
const HOST = process.env.HOST || "127.0.0.1";

const app = createApp();

app.server.on("error", (err) => {
  if (err.code === "EADDRINUSE") console.error(`Hata: ${PORT} portu kullanımda. Başka bir port deneyin: PORT=3001 npm start`);
  else console.error(err);
  process.exit(1);
});

app.server.listen(PORT, HOST, () => {
  const url = `http://localhost:${PORT}`;
  console.log(`Site        : ${url}`);
  console.log(`API belgeleri: ${url}/api/docs`);
  console.log("Demo hesaplar: admin@pazaryeri.test / Admin123!   musteri@pazaryeri.test / Musteri123!");
  console.log("Durdurmak için Ctrl+C");
  if (process.env.NO_OPEN) return;
  const cmd = process.platform === "win32" ? `start "" ${url}` : process.platform === "darwin" ? `open ${url}` : `xdg-open ${url}`;
  exec(cmd, () => {});
});

const shutdown = () => app.close().then(() => process.exit(0));
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
