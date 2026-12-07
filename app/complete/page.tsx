"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type Booking = { name: string; phone: string; address: string; package: string; houseType: string; date: string; time: string; note: string };
type Analysis = { description: string; issues: string[]; limitations: string };

export default function CompletePage() {
  const [booking, setBooking] = useState<Booking | null>(null);
  const [photo, setPhoto] = useState("");
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "error" | "no-key">("idle");
  const [error, setError] = useState("");

  useEffect(() => {
    const raw = sessionStorage.getItem("nhakhoe-booking");
    if (raw) { try { setBooking(JSON.parse(raw) as Booking); } catch { sessionStorage.removeItem("nhakhoe-booking"); } }
    setPhoto(sessionStorage.getItem("nhakhoe-photo") ?? "");
  }, []);

  useEffect(() => {
    if (!photo) return;
    let cancelled = false;
    async function analyze() {
      setStatus("loading");
      try {
        const response = await fetch("/api/analyze-house", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ image: photo, note: booking?.note ?? "" }) });
        const contentType = response.headers.get("content-type") ?? "";
        if (!contentType.includes("application/json")) {
          const responseText = await response.text();
          throw new Error(response.status === 404
            ? "API phân tích ảnh chưa được máy chủ nhận diện. Hãy khởi động lại máy chủ Next.js rồi thử lại."
            : `Máy chủ trả về phản hồi không phải JSON (HTTP ${response.status}). ${responseText.slice(0, 120).replace(/<[^>]*>/g, " ").trim()}`);
        }
        const data = await response.json();
        if (!response.ok) throw Object.assign(new Error(data.error || "Chưa phân tích được ảnh."), { code: data.code });
        if (!cancelled) { setAnalysis(data as Analysis); setStatus("idle"); }
      } catch (cause) {
        if (cancelled) return;
        const issue = cause as Error & { code?: string };
        if (issue.code === "NO_API_KEY") setStatus("no-key");
        else { setError(issue.message); setStatus("error"); }
      }
    }
    void analyze();
    return () => { cancelled = true; };
  }, [photo, booking?.note]);

  return (
    <main className="complete-page">
      <section className="complete-card" aria-labelledby="complete-title">
        <a className="brand complete-brand" href="/" aria-label="Nhà Khỏe - Trang chủ"><span className="brand-dots"><i /><i /><i /></span><span>Nhà Khỏe</span></a>
        <div className="success-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="m6 12.5 4 4 8-9" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg></div>
        <span className="complete-kicker">YÊU CẦU ĐÃ ĐƯỢC GHI NHẬN</span>
        <h1 id="complete-title">Cảm ơn bạn<br />đã đặt lịch!</h1>
        <p className="complete-copy">Đội ngũ Nhà Khỏe sẽ liên hệ xác nhận lịch hẹn với bạn trong vòng <strong>2 giờ làm việc.</strong></p>
        {booking && <section className="booking-summary"><h2>Thông tin lịch hẹn</h2><p><strong>Địa chỉ:</strong> {booking.address}</p><p><strong>Loại nhà:</strong> {booking.houseType} · <strong>Ngày:</strong> {booking.date} · <strong>Giờ:</strong> {booking.time}</p>{booking.note && <p><strong>Mô tả:</strong> {booking.note}</p>}</section>}
        {photo && <section className="analysis-card"><h2>Phân tích ảnh ngôi nhà</h2><img className="house-preview" src={photo} alt="Ảnh ngôi nhà bạn đã đính kèm" />
          {status === "loading" && <p className="analysis-message" role="status">AI đang xem ảnh, vui lòng chờ một chút…</p>}
          {status === "no-key" && <p className="analysis-message">Ảnh đã được đính kèm. Để bật phân tích AI, cần cấu hình <code>OPENROUTER_API_KEY</code> trong môi trường triển khai Vercel.</p>}
          {status === "error" && <div className="analysis-message"><p>{error}</p><button className="retry-button" onClick={() => { setError(""); setStatus("idle"); setPhoto(""); requestAnimationFrame(() => setPhoto(sessionStorage.getItem("nhakhoe-photo") ?? "")); }}>Thử phân tích lại</button></div>}
          {analysis && <><h3>Mô tả ảnh</h3><p>{analysis.description}</p><h3>Dấu hiệu cần lưu ý</h3><ul>{analysis.issues.map((issue, index) => <li key={index}>{issue}</li>)}</ul><p className="analysis-limits">{analysis.limitations}</p></>}
        </section>}
        <div className="next-step"><span className="next-icon">◷</span><div><strong>Tiếp theo sẽ như thế nào?</strong><p>Kỹ sư của chúng tôi sẽ gọi để trao đổi thêm về tình trạng ngôi nhà và xác nhận thời gian phù hợp.</p></div></div>
        <Link href="/" className="back-button">Về trang chủ <span aria-hidden="true">→</span></Link>
        <a className="help-link" href="tel:0900000000">Cần hỗ trợ ngay? <strong>0900 000 000</strong></a>
      </section>
      <p className="complete-footer">© 2026 Nhà Khỏe <span>·</span> Chăm nhà đúng cách, bắt đầu bằng việc hiểu ngôi nhà.</p>
    </main>
  );
}
