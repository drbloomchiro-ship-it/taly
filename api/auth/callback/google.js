export default function handler(req, res) {
  const query = req.url && req.url.includes("?") ? req.url.slice(req.url.indexOf("?")) : "";
  const destination = `https://www.talyvote.com/auth/callback${query}`;

  res.writeHead(302, {
    Location: destination,
    "Cache-Control": "no-store",
  });
  res.end();
}
