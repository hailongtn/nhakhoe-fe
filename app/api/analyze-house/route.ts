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
        model: process.env.OPENROUTER_VISION_MODEL || "openrouter/free",
        messages: [{ role: "user", content: [
          { type: "text", text: `Phân tích ảnh nhà ở bằng tiếng Việt. Trả lời JSON với đúng các khóa description (mô tả những gì thấy được), issues (mảng dấu hiệu hư hỏng có thể nhìn thấy; nếu không thấy rõ thì ghi không xác định), limitations (nêu ảnh không đủ để kết luận an toàn kết cấu và cần kỹ sư kiểm tra trực tiếp). Không chẩn đoán chắc chắn. Ghi chú người gửi: ${body.note.slice(0, 1200)}` },
          { type: "image_url", image_url: { url: body.image, detail: "auto" } },
        ] }],
        response_format: { type: "json_object" },
        max_tokens: 700,
      }),
      signal: AbortSignal.timeout(55_000),
    });
    const responseText = await result.text();
    let payload: { error?: { message?: string }; choices?: { message?: { content?: string | { type?: string; text?: string }[] } }[] };
    try { payload = JSON.parse(responseText); }
    catch {
      console.error("OpenRouter returned a non-JSON response", result.status, responseText.slice(0, 300));
      return Response.json({ error: `OpenRouter trả phản hồi không hợp lệ (HTTP ${result.status}). Kiểm tra deployment và thử lại.` }, { status: 502 });
    }
    if (!result.ok) {
      const providerMessage = payload.error?.message;
      console.error("OpenRouter request failed", result.status, providerMessage);
      return Response.json({ error: providerMessage || `OpenRouter từ chối yêu cầu (HTTP ${result.status}). Kiểm tra key, hạn mức và model.` }, { status: 502 });
    }
    const content = payload.choices?.[0]?.message?.content;
    const outputText = typeof content === "string" ? content : content?.map((part) => part.text ?? "").join("");
    if (!outputText) return Response.json({ error: "Model không trả về nội dung. Hãy thử lại hoặc chọn model vision khác." }, { status: 502 });
    const jsonText = outputText.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
    const analysis = JSON.parse(jsonText);
    if (typeof analysis.description !== "string" || !Array.isArray(analysis.issues) || typeof analysis.limitations !== "string") throw new Error("Invalid analysis format");
    return Response.json({ description: analysis.description, issues: analysis.issues.filter((issue: unknown): issue is string => typeof issue === "string").slice(0, 8), limitations: analysis.limitations });
  } catch (cause) {
    console.error("Image analysis failed", cause);
    const error = cause instanceof Error && cause.name === "TimeoutError"
      ? "OpenRouter mất quá nhiều thời gian phản hồi. Vui lòng thử lại."
      : cause instanceof SyntaxError
        ? "Model trả về kết quả sai định dạng. Vui lòng thử lại hoặc chọn model vision khác."
        : "Không kết nối được OpenRouter. Kiểm tra kết nối máy chủ và thử lại.";
    return Response.json({ error }, { status: 502 });
  }
}
