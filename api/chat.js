export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "Thiếu GEMINI_API_KEY trên server" });
  }

  try {
    const { model = "gemini-3.6-flash", ...geminiBody } = req.body;
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse&key=${apiKey}`;

    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(geminiBody),
    });

    const text = await response.text();
    res.status(response.status);
    res.setHeader(
      "Content-Type",
      response.headers.get("content-type") || "text/plain; charset=utf-8"
    );
    return res.send(text);
  } catch (err) {
    return res.status(500).json({ error: "Lỗi kết nối tới Gemini API" });
  }
}
