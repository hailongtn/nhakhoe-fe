const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);

export async function POST(request: Request) {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) return Response.json({ code: "NO_API_KEY", error: "Chưa cấu hình dịch vụ phân tích ảnh." }, { status: 503 });

  let body: { image?: unknown; note?: unknown };
  try { body = await request.json(); } catch { return Response.json({ error: "Dữ liệu gửi lên không hợp lệ." }, { status: 400 }); }
  if (typeof body.image !== "string" || typeof body.note !== "string") return Response.json({ error: "Cần gửi ảnh hợp lệ để phân tích." }, { status: 400 });

  const match = body.image.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!match || !allowedTypes.has(match[1])) return Response.json({ error: "Ảnh phải là JPEG, PNG hoặc WebP." }, { status: 400 });
  const bytes = Buffer.from(match[2], "base64");
  if (bytes.byteLength > MAX_IMAGE_BYTES) return Response.json({ error: "Ảnh vượt quá giới hạn 5 MB." }, { status: 413 });

  try {
    const result = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "HTTP-Referer": process.env.APP_URL || "http://localhost:3000", "X-Title": "Nha Khoe" },
      body: JSON.stringify({
        model: process.env.OPENROUTER_VISION_MODEL || "google/gemini-2.0-flash-exp:free",
        messages: [{ role: "user", content: [
          { type: "text", text: `Phân tích ảnh nhà ở bằng tiếng Việt. Trả lời JSON với đúng các khóa description (mô tả những gì thấy được), issues (mảng dấu hiệu hư hỏng có thể nhìn thấy; nếu không thấy rõ thì ghi không xác định), limitations (nêu ảnh không đủ để kết luận an toàn kết cấu và cần kỹ sư kiểm tra trực tiếp). Không chẩn đoán chắc chắn. Ghi chú người gửi: ${body.note.slice(0, 1200)}` },
          { type: "image_url", image_url: { url: body.image, detail: "auto" } },
        ] }],
        response_format: { type: "json_object" },
        max_tokens: 700,
      }),
    });
    const payload = await result.json();
    if (!result.ok) return Response.json({ error: payload.error?.message || "Dịch vụ AI chưa phân tích được ảnh. Vui lòng thử lại sau." }, { status: 502 });
    const outputText = payload.choices?.[0]?.message?.content;
    if (!outputText) return Response.json({ error: "AI không trả về kết quả phân tích." }, { status: 502 });
    const analysis = JSON.parse(outputText);
    if (typeof analysis.description !== "string" || !Array.isArray(analysis.issues) || typeof analysis.limitations !== "string") throw new Error("Invalid analysis format");
    return Response.json({ description: analysis.description, issues: analysis.issues.filter((issue: unknown): issue is string => typeof issue === "string").slice(0, 8), limitations: analysis.limitations });
  } catch {
    return Response.json({ error: "Có lỗi khi kết nối dịch vụ phân tích ảnh. Vui lòng thử lại sau." }, { status: 502 });
  }
}
